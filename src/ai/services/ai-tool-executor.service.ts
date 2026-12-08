import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { AccountTypesService } from 'src/services/account-types/account-types.service';
import { AccountsService } from 'src/services/accounts/accounts.service';
import { AlertsService } from 'src/services/alerts/alerts.service';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import { BudgetsService } from 'src/services/budgets/budgets.service';
import { CalendarService } from 'src/services/calendar/calendar.service';
import { CategoriesService } from 'src/services/categories/categories.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { DebtsService } from 'src/services/debts/debts.service';
import { ExpenseNaturesService } from 'src/services/expense-natures/expense-natures.service';
import { ForecastService } from 'src/services/forecast/forecast.service';
import { HouseholdService } from 'src/services/household/household.service';
import { IncomeSourcesService } from 'src/services/income-sources/income-sources.service';
import { SavingsService } from 'src/services/savings/savings.service';
import { ScenariosService } from 'src/services/scenarios/scenarios.service';
import { SettlementsService } from 'src/services/settlements/settlements.service';
import { TemporaryBudgetsService } from 'src/services/temporary-budgets/temporary-budgets.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import { UserService } from 'src/services/user/user.service';
import { addUtcDays, formatUtcDate } from 'src/utils/common/payday-cycle.util';
import {
  buildNextStepsForDomain,
  resolveDomainForAction,
} from '../core/draft-builder';
import {
  AgentAction,
  AiConfirmedActionReceipt,
  getFloatParam,
  getIntParam,
  getStringParam,
} from '../core/types';
import { AiFetchedState } from '../mappers/ai-chat.mapper';

export interface AiCallerContext {
  id: string;
  email?: string;
}

export interface AiHouseholdMemberRef {
  id: string;
  display_name: string;
}

function asRecords(data: unknown): Record<string, unknown>[] {
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

function asRecord(data: unknown): Record<string, unknown> {
  return data && typeof data === 'object'
    ? (data as Record<string, unknown>)
    : {};
}

@Injectable()
export class AiToolExecutorService {
  constructor(
    @Optional()
    private readonly dashboardSummaryService?: DashboardSummaryService,
    @Optional() private readonly accountsService?: AccountsService,
    @Optional() private readonly accountTypesService?: AccountTypesService,
    @Optional() private readonly categoriesService?: CategoriesService,
    @Optional() private readonly expenseNaturesService?: ExpenseNaturesService,
    @Optional() private readonly transactionsService?: TransactionsService,
    @Optional() private readonly budgetsService?: BudgetsService,
    @Optional()
    private readonly temporaryBudgetsService?: TemporaryBudgetsService,
    @Optional() private readonly incomeSourcesService?: IncomeSourcesService,
    @Optional() private readonly calendarService?: CalendarService,
    @Optional() private readonly debtsService?: DebtsService,
    @Optional() private readonly savingsService?: SavingsService,
    @Optional() private readonly settlementsService?: SettlementsService,
    @Optional() private readonly householdService?: HouseholdService,
    @Optional() private readonly userService?: UserService,
    @Optional() private readonly forecastService?: ForecastService,
    @Optional() private readonly scenariosService?: ScenariosService,
    @Optional() private readonly analyticsService?: AnalyticsService,
    @Optional() private readonly alertsService?: AlertsService,
  ) {}

  /**
   * Preloads accounts, categories, user profile, and household members strictly
   * through real NestJS domain Services (zero direct Supabase calls).
   */
  async preloadCoreContext(
    fetchedState: AiFetchedState,
    user: AiCallerContext,
  ): Promise<AiHouseholdMemberRef[]> {
    const members: AiHouseholdMemberRef[] = [];

    const [profileRes, householdRes, accountsRes, categoriesRes] =
      await Promise.all([
        this.userService
          ? this.userService.getProfile(user.id).catch(() => null)
          : Promise.resolve(null),
        this.householdService
          ? this.householdService
              .getHouseholdStatus(user.id, user.email || '')
              .catch(() => null)
          : Promise.resolve(null),
        this.accountsService
          ? this.accountsService.getAll().catch(() => null)
          : Promise.resolve(null),
        this.categoriesService
          ? this.categoriesService.getAll(user.id).catch(() => null)
          : Promise.resolve(null),
      ]);

    const profileObj = profileRes ? asRecord(profileRes) : null;
    const rawSelfName =
      (typeof profileObj?.first_name === 'string' && profileObj.first_name) ||
      (user.email ? user.email.split('@')[0] : 'Me');
    const selfDisplayName =
      rawSelfName.charAt(0).toUpperCase() + rawSelfName.slice(1);
    members.push({ id: user.id, display_name: selfDisplayName });

    if (householdRes?.partner?.id) {
      members.push({
        id: householdRes.partner.id,
        display_name: householdRes.partner.displayName || 'Partner',
      });
    }

    if (profileObj || householdRes) {
      fetchedState.household = {
        loaded: true,
        data: {
          status: householdRes ? asRecord(householdRes) : null,
          profile: profileObj,
          jointTopUp: null,
        },
      };
    }

    if (accountsRes !== null) {
      fetchedState.accounts = {
        loaded: true,
        data: asRecords(accountsRes),
      };
    }

    if (categoriesRes !== null) {
      fetchedState.categories = {
        loaded: true,
        data: asRecords(categoriesRes),
      };
    }

    return members;
  }

  /**
   * Executes a single read or read-only deterministic simulation tool through
   * the corresponding real NestJS domain Service under the caller's RLS JWT.
   */
  async executeReadTool(
    action: AgentAction,
    fetchedState: AiFetchedState,
    user: AiCallerContext,
    now: Date = new Date(),
  ): Promise<boolean> {
    const { type, parameters = {} } = action;
    const recordError = (message: string) => {
      fetchedState.toolErrors = [
        ...(fetchedState.toolErrors || []),
        `${type}: ${message}`,
      ];
    };

    try {
      switch (type) {
        case 'get_accounts':
        case 'fetch_accounts': {
          if (!this.accountsService) return false;
          const res = await this.accountsService.getAll();
          fetchedState.accounts = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_account_types': {
          if (!this.accountTypesService) return false;
          const res = await this.accountTypesService.getAll();
          fetchedState.accountTypes = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_categories':
        case 'fetch_categories': {
          if (!this.categoriesService) return false;
          const res = await this.categoriesService.getAll(user.id);
          fetchedState.categories = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_expense_natures': {
          if (!this.expenseNaturesService) return false;
          const res = await this.expenseNaturesService.getAll();
          fetchedState.expenseNatures = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_dashboard_summary':
        case 'get_safe_to_spend_breakdown': {
          if (!this.dashboardSummaryService) return false;
          const viewRaw = getStringParam(
            parameters,
            ['view', 'view_mode'],
            'personal',
          );
          const view = viewRaw === 'household' ? 'household' : 'personal';
          const cycleRaw = getStringParam(parameters, ['cycle', 'cycle_mode']);
          const cycle =
            cycleRaw === 'payday' || cycleRaw === 'calendar'
              ? cycleRaw
              : undefined;
          const res: unknown =
            await this.dashboardSummaryService.getDashboardSummary(true, {
              view,
              cycle,
            });
          fetchedState.dashboardSummary = {
            loaded: true,
            data: asRecord(res),
          };
          return true;
        }

        case 'get_transactions':
        case 'fetch_transactions': {
          if (!this.transactionsService) return false;
          const limit = Math.max(
            1,
            Math.min(50, getIntParam(parameters, ['limit'], 15)),
          );
          const month = getStringParam(parameters, ['month']) || undefined;
          const year = getStringParam(parameters, ['year']) || undefined;
          const res = await this.transactionsService.getAll(month, year);
          fetchedState.recentTransactions = {
            loaded: true,
            data: asRecords(res).slice(0, limit),
          };
          return true;
        }

        case 'get_recurring_bills':
        case 'fetch_recurring_transactions':
        case 'fetch_recurring_bills': {
          if (!this.transactionsService) return false;
          const res = await this.transactionsService.getRecurring(user.id);
          fetchedState.recurringBills = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_budgets':
        case 'fetch_budgets': {
          if (!this.budgetsService) return false;
          const monthVal = getIntParam(parameters, ['month'], 0);
          const yearVal = getIntParam(parameters, ['year'], 0);
          const options =
            monthVal > 0 && yearVal > 0
              ? { month: monthVal, year: yearVal }
              : undefined;
          const res = await this.budgetsService.getAll(user.id, options);
          fetchedState.budgets = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_temporary_budgets':
        case 'get_holiday_affordability': {
          if (!this.temporaryBudgetsService) return false;
          const plans = asRecords(await this.temporaryBudgetsService.getAll());
          let targetPlanId = getStringParam(parameters, ['plan_id', 'id']);
          if (!targetPlanId && plans.length > 0) {
            const activePlan =
              plans.find((p) => p.status === 'active') || plans[0];
            targetPlanId =
              typeof activePlan.id === 'string' ? activePlan.id : '';
          }
          let affordability: Record<string, unknown> | null = null;
          if (targetPlanId) {
            const affRes = await this.temporaryBudgetsService.getAffordability(
              targetPlanId,
              user.id,
            );
            affordability = asRecord(affRes);
          }
          fetchedState.temporaryBudgets = {
            loaded: true,
            data: { plans, affordability },
          };
          return true;
        }

        case 'get_income_sources': {
          if (!this.incomeSourcesService) return false;
          const viewRaw = getStringParam(parameters, ['view'], 'personal');
          const includeHousehold = viewRaw === 'household';
          const [sources, cycleWindow] = await Promise.all([
            this.incomeSourcesService.getAll(user.id, includeHousehold),
            this.incomeSourcesService.getCycleWindow(user.id).catch(() => null),
          ]);
          fetchedState.incomeSources = {
            loaded: true,
            data: {
              sources: asRecords(sources),
              cycleWindow: cycleWindow ? asRecord(cycleWindow) : null,
            },
          };
          return true;
        }

        case 'get_calendar_events':
        case 'get_outstanding_bills': {
          if (!this.calendarService) return false;
          const today = formatUtcDate(now);
          const from = getStringParam(parameters, ['from'], today);
          const to = getStringParam(
            parameters,
            ['to'],
            formatUtcDate(addUtcDays(now, 30)),
          );
          const view = getStringParam(parameters, ['view'], 'personal');
          const status = getStringParam(parameters, ['status']) || undefined;
          const res = await this.calendarService.getEvents(
            user.id,
            { from, to, view, status, include_materialized: true },
            now,
          );
          fetchedState.calendarEvents = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_calendar_projection': {
          if (!this.calendarService) return false;
          const today = formatUtcDate(now);
          const from = getStringParam(parameters, ['from'], today);
          const to = getStringParam(
            parameters,
            ['to'],
            formatUtcDate(addUtcDays(now, 30)),
          );
          const view = getStringParam(parameters, ['view'], 'personal');
          const res = await this.calendarService.getProjection(
            user.id,
            { from, to, view },
            now,
          );
          fetchedState.calendarProjection = {
            loaded: true,
            data: asRecord(res),
          };
          return true;
        }

        case 'get_debts': {
          if (!this.debtsService) return false;
          const view = getStringParam(parameters, ['view'], 'personal');
          const status = getStringParam(parameters, ['status'], 'active');
          const res = await this.debtsService.getAll(
            user.id,
            { view, status },
            now,
          );
          fetchedState.debts = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_debt_summary':
        case 'get_debt_milestones': {
          if (!this.debtsService) return false;
          const view = getStringParam(parameters, ['view'], 'personal');
          const res = await this.debtsService.getSummary(user.id, view, now);
          fetchedState.debtSummary = { loaded: true, data: asRecord(res) };
          return true;
        }

        case 'simulate_balance_transfer': {
          if (!this.debtsService) return false;
          const res = await this.debtsService.simulateBalanceTransfer(
            parameters,
            user.id,
            now,
          );
          fetchedState.balanceTransferSimulation = {
            loaded: true,
            data: asRecord(res),
          };
          return true;
        }

        case 'get_saving_goals':
        case 'fetch_saving_goals': {
          if (!this.savingsService) return false;
          const res = await this.savingsService.getAll();
          fetchedState.savingGoals = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_savings_resilience': {
          if (!this.savingsService) return false;
          const view = getStringParam(parameters, ['view'], 'personal');
          const res = await this.savingsService.getResilience(
            user.id,
            view,
            now,
          );
          fetchedState.savingsResilience = {
            loaded: true,
            data: asRecord(res),
          };
          return true;
        }

        case 'get_settlements': {
          if (!this.settlementsService) return false;
          const res = await this.settlementsService.getAll();
          fetchedState.settlements = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'get_household': {
          const [status, profile, jointTopUp] = await Promise.all([
            this.householdService
              ? this.householdService
                  .getHouseholdStatus(user.id, user.email || '')
                  .catch(() => null)
              : Promise.resolve(null),
            this.userService
              ? this.userService.getProfile(user.id).catch(() => null)
              : Promise.resolve(null),
            this.householdService
              ? this.householdService
                  .getJointTopUp(user.id, user.email || '', {})
                  .catch(() => null)
              : Promise.resolve(null),
          ]);
          fetchedState.household = {
            loaded: true,
            data: {
              status: status ? asRecord(status) : null,
              profile: profile ? asRecord(profile) : null,
              jointTopUp: jointTopUp ? asRecord(jointTopUp) : null,
            },
          };
          return true;
        }

        case 'get_forecast':
        case 'get_forecast_summary': {
          if (!this.forecastService) return false;
          const months = getIntParam(parameters, ['months'], 24);
          const view = getStringParam(parameters, ['view'], 'personal');
          const mode = getStringParam(parameters, ['mode'], 'expected');
          const res = await this.forecastService.getForecast(
            user.id,
            { months, view, mode },
            now,
          );
          fetchedState.forecast = { loaded: true, data: asRecord(res) };
          return true;
        }

        case 'get_scenarios': {
          if (!this.scenariosService) return false;
          const view = getStringParam(parameters, ['view']) || undefined;
          const res = await this.scenariosService.getAll(user.id, view);
          fetchedState.scenarios = { loaded: true, data: asRecords(res) };
          return true;
        }

        case 'simulate_what_if': {
          if (!this.scenariosService) return false;
          const normalizedSimPayload =
            this.normalizeScenarioSimulationPayload(parameters);
          const res = await this.scenariosService.simulate(
            user.id,
            normalizedSimPayload,
            now,
          );
          fetchedState.whatIfSimulation = { loaded: true, data: asRecord(res) };
          return true;
        }

        case 'get_analytics':
        case 'get_spending_drivers': {
          if (!this.analyticsService) return false;
          const month = getStringParam(parameters, ['month']) || undefined;
          const year = getStringParam(parameters, ['year']) || undefined;
          const view = getStringParam(
            parameters,
            ['view', 'filter'],
            'personal',
          );
          const cycle = getStringParam(parameters, ['cycle'], 'payday');
          const res = await this.analyticsService.getAnalytics(
            month,
            year,
            view,
            cycle,
            now,
          );
          fetchedState.analytics = { loaded: true, data: asRecord(res) };
          return true;
        }

        case 'get_alerts': {
          if (!this.alertsService) return false;
          const view = getStringParam(parameters, ['view'], 'personal') as
            | 'personal'
            | 'household';
          const includeDismissed = getStringParam(
            parameters,
            ['include_dismissed'],
            'false',
          ) as 'true' | 'false';
          const res = await this.alertsService.getAlerts(
            user.id,
            { view, include_dismissed: includeDismissed, refresh: 'true' },
            now,
          );
          fetchedState.alerts = { loaded: true, data: asRecord(res) };
          return true;
        }

        case 'get_alert_preferences': {
          if (!this.alertsService) return false;
          const res = await this.alertsService.getPreferences(user.id);
          fetchedState.alertPreferences = { loaded: true, data: asRecord(res) };
          return true;
        }

        default:
          return false;
      }
    } catch (err) {
      recordError(err instanceof Error ? err.message : String(err));
      return true;
    }
  }

  /**
   * Adapts LLM-friendly GBP (£) scenario fields (e.g. total_cost: 1200,
   * monthly_payment: 100, term_months: 12, apr_percent: 0) into exact
   * integer-pence (*_minor) & basis-point (*_bps) keys expected by ScenariosService.
   */
  normalizeScenarioParameters(
    rawParams?: Record<string, unknown>,
  ): Record<string, unknown> {
    if (!rawParams || typeof rawParams !== 'object') return {};
    const out: Record<string, unknown> = { ...rawParams };

    const gbpToMinorMap: Array<[string, string]> = [
      ['total_cost', 'total_cost_minor'],
      ['purchase_price', 'total_cost_minor'],
      ['amount', 'total_cost_minor'],
      ['deposit', 'upfront_deposit_minor'],
      ['upfront_amount', 'upfront_amount_minor'],
      ['upfront_deposit', 'upfront_deposit_minor'],
      ['financed_amount', 'financed_amount_minor'],
      ['principal', 'principal_minor'],
      ['monthly_payment', 'monthly_payment_minor'],
      ['monthly_running_cost', 'monthly_running_cost_minor'],
      ['monthly_savings_delta', 'monthly_savings_delta_minor'],
      ['new_monthly_savings', 'new_monthly_savings_minor'],
      ['monthly_net_delta', 'monthly_net_delta_minor'],
      ['monthly_income_reduction', 'monthly_income_reduction_minor'],
      ['one_off_bonus', 'one_off_bonus_minor'],
      ['use_savings', 'use_savings_minor'],
      ['trade_in', 'trade_in_minor'],
      ['net_cash_proceeds', 'net_cash_proceeds_minor'],
    ];

    for (const [gbpKey, minorKey] of gbpToMinorMap) {
      if (out[minorKey] === undefined && out[gbpKey] !== undefined) {
        const num = Number(out[gbpKey]);
        if (Number.isFinite(num)) {
          out[minorKey] = Math.round(num * 100);
        }
      }
    }

    if (out.apr_bps === undefined && out.apr_percent !== undefined) {
      const apr = Number(out.apr_percent);
      if (Number.isFinite(apr)) {
        out.apr_bps = Math.round(apr * 100);
      }
    }

    // Derive financed_amount_minor & 0% monthly_payment_minor when total_cost + term_months provided
    const totalMinor = Number(out.total_cost_minor || 0);
    const termMonths = Number(out.term_months || 0);
    const upfrontMinor = Number(
      out.upfront_deposit_minor ?? out.upfront_amount_minor ?? 0,
    );
    if (totalMinor > 0 && termMonths > 0) {
      const financed =
        out.financed_amount_minor !== undefined
          ? Number(out.financed_amount_minor)
          : Math.max(0, totalMinor - upfrontMinor);
      if (out.financed_amount_minor === undefined) {
        out.financed_amount_minor = financed;
      }
      if (
        out.monthly_payment_minor === undefined &&
        financed > 0 &&
        Number(out.apr_bps || 0) === 0
      ) {
        out.monthly_payment_minor = Math.ceil(financed / termMonths);
      }
    }

    return out;
  }

  private normalizeScenarioSimulationPayload(
    raw: Record<string, unknown>,
  ): Record<string, unknown> {
    const out: Record<string, unknown> = { ...raw };
    const nestedParams =
      (raw.parameters && typeof raw.parameters === 'object'
        ? (raw.parameters as Record<string, unknown>)
        : raw.parameters_json && typeof raw.parameters_json === 'object'
          ? (raw.parameters_json as Record<string, unknown>)
          : {}) || {};

    // Also scoop top-level GBP fields if LLM put them beside scenario_type
    const mergedParams = this.normalizeScenarioParameters({
      ...raw,
      ...nestedParams,
    });
    out.parameters = mergedParams;
    out.parameters_json = mergedParams;
    if (!out.view) {
      out.view = 'personal';
    }
    return out;
  }

  private requireService<T>(service: T | undefined, name: string): T {
    if (!service) {
      throw new BadRequestException(`${name} is not available.`);
    }
    return service;
  }

  private requireId(payload: Record<string, unknown>, label: string): string {
    const id = getStringParam(payload, ['id']).trim();
    if (!id) {
      throw new BadRequestException(`${label} id is required.`);
    }
    return id;
  }

  private async resolveCategoryIdByName(
    categoryName: string,
    txType: string,
    userId: string,
  ): Promise<string | undefined> {
    if (!categoryName.trim() || !this.categoriesService) return undefined;
    const all = asRecords(await this.categoriesService.getAll(userId));
    const matched = all.find(
      (c) =>
        typeof c.name === 'string' &&
        c.name.trim().toLowerCase() === categoryName.trim().toLowerCase(),
    );
    if (matched && typeof matched.id === 'string') {
      return matched.id;
    }
    const created = await this.categoriesService.create(
      {
        name: categoryName.trim(),
        type: txType === 'income' ? 'income' : 'expense',
      },
      userId,
    );
    return typeof created.id === 'string' ? created.id : undefined;
  }

  private async resolveFallbackAccountId(): Promise<string> {
    const accountsSvc = this.requireService(
      this.accountsService,
      'AccountsService',
    );
    const all = asRecords(await accountsSvc.getAll());
    if (all.length === 0 || typeof all[0].id !== 'string') {
      throw new BadRequestException(
        'No financial accounts available. Please create an account first.',
      );
    }
    return all[0].id;
  }

  /**
   * Executes ANY confirmed AI draft strictly through the corresponding real
   * NestJS domain Service under the caller's RLS JWT (zero direct Supabase writes).
   * Supports both the universal `{ actionType, payload }` envelope and legacy
   * flat `TransactionDraftCard` / `AccountDraftCard` payloads.
   */
  async executeConfirmedAction(
    rawDraft: Record<string, unknown>,
    user: AiCallerContext,
    now: Date = new Date(),
  ): Promise<AiConfirmedActionReceipt> {
    let actionType = getStringParam(rawDraft, ['actionType']).trim();
    let payload: Record<string, unknown> =
      rawDraft.payload && typeof rawDraft.payload === 'object'
        ? { ...(rawDraft.payload as Record<string, unknown>) }
        : {};

    // Merge legacy flat TransactionDraftCard / AccountDraftCard edits cleanly
    if (!actionType) {
      if (rawDraft.type === 'create_account') {
        actionType = 'create_account';
      } else {
        actionType = 'create_transaction';
      }
    }

    if (actionType === 'create_account') {
      // Legacy flat keys act as fallback only — edited universal `payload` always wins
      payload = {
        ...(rawDraft.name !== undefined ? { name: rawDraft.name } : {}),
        ...(rawDraft.account_type !== undefined
          ? { type: rawDraft.account_type }
          : {}),
        ...(rawDraft.balance !== undefined
          ? { balance: rawDraft.balance }
          : {}),
        ...(rawDraft.is_joint !== undefined
          ? { is_joint: rawDraft.is_joint }
          : {}),
        ...(rawDraft.included_in_safe_to_spend !== undefined
          ? { included_in_safe_to_spend: rawDraft.included_in_safe_to_spend }
          : {}),
        ...(rawDraft.account_purpose !== undefined
          ? { account_purpose: rawDraft.account_purpose }
          : {}),
        ...payload,
      };
    } else if (actionType === 'create_transaction') {
      // Legacy flat keys act as fallback only — edited universal `payload` always wins
      const legacyNonEmpty = (val: unknown) =>
        typeof val === 'string' ? val.trim() !== '' : val !== undefined;
      payload = {
        ...(rawDraft.amount !== undefined ? { amount: rawDraft.amount } : {}),
        ...(rawDraft.type !== undefined ? { type: rawDraft.type } : {}),
        ...(rawDraft.description !== undefined
          ? { note: rawDraft.description }
          : rawDraft.note !== undefined
            ? { note: rawDraft.note }
            : {}),
        ...(legacyNonEmpty(rawDraft.categoryId)
          ? { category_id: rawDraft.categoryId }
          : {}),
        ...(legacyNonEmpty(rawDraft.categoryName)
          ? { category_name: rawDraft.categoryName }
          : {}),
        ...(legacyNonEmpty(rawDraft.accountId)
          ? { account_id: rawDraft.accountId }
          : {}),
        ...(legacyNonEmpty(rawDraft.savingGoalId)
          ? { saving_goal_id: rawDraft.savingGoalId }
          : {}),
        ...(rawDraft.scope !== undefined ? { scope: rawDraft.scope } : {}),
        ...(rawDraft.date !== undefined ? { date: rawDraft.date } : {}),
        ...(legacyNonEmpty(rawDraft.payerId)
          ? { paid_by_id: rawDraft.payerId }
          : {}),
        ...(legacyNonEmpty(rawDraft.allocatedUserId)
          ? { allocated_user_id: rawDraft.allocatedUserId }
          : {}),
        ...(legacyNonEmpty(rawDraft.allocationMode)
          ? { allocation_mode: rawDraft.allocationMode }
          : {}),
        ...(legacyNonEmpty(rawDraft.responsibility_type)
          ? { responsibility_type: rawDraft.responsibility_type }
          : {}),
        ...(legacyNonEmpty(rawDraft.transfer_to_account_id)
          ? { transfer_to_account_id: rawDraft.transfer_to_account_id }
          : {}),
        ...(rawDraft.status !== undefined ? { status: rawDraft.status } : {}),
        ...payload,
      };
    } else if (Object.keys(payload).length === 0) {
      payload = { ...rawDraft };
    }

    const domain = resolveDomainForAction(actionType);
    const nextSteps = buildNextStepsForDomain(domain);
    const receipt = (
      data: unknown,
      summary: string,
    ): AiConfirmedActionReceipt => ({
      success: true,
      actionType,
      domain,
      summary,
      data,
      nextSteps,
    });

    switch (actionType) {
      // --- Accounts ---
      case 'create_account': {
        const svc = this.requireService(
          this.accountsService,
          'AccountsService',
        );
        const created = await svc.create(payload, user.id);
        return receipt(
          created,
          `Created account "${getStringParam(payload, ['name'], 'Account')}".`,
        );
      }
      case 'update_account': {
        const svc = this.requireService(
          this.accountsService,
          'AccountsService',
        );
        const id = this.requireId(payload, 'account');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated account.`);
      }
      case 'delete_account': {
        const svc = this.requireService(
          this.accountsService,
          'AccountsService',
        );
        const id = this.requireId(payload, 'account');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted account.`);
      }

      // --- Account Types ---
      case 'create_account_type': {
        const svc = this.requireService(
          this.accountTypesService,
          'AccountTypesService',
        );
        const created = await svc.create(payload, user.id);
        return receipt(
          created,
          `Created account type "${getStringParam(payload, ['name'])}".`,
        );
      }
      case 'update_account_type': {
        const svc = this.requireService(
          this.accountTypesService,
          'AccountTypesService',
        );
        const id = this.requireId(payload, 'account_type');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated account type.`);
      }
      case 'delete_account_type': {
        const svc = this.requireService(
          this.accountTypesService,
          'AccountTypesService',
        );
        const id = this.requireId(payload, 'account_type');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted account type.`);
      }

      // --- Categories ---
      case 'create_category': {
        const svc = this.requireService(
          this.categoriesService,
          'CategoriesService',
        );
        const created = await svc.create(payload, user.id);
        return receipt(
          created,
          `Created category "${getStringParam(payload, ['name'])}".`,
        );
      }
      case 'update_category': {
        const svc = this.requireService(
          this.categoriesService,
          'CategoriesService',
        );
        const id = this.requireId(payload, 'category');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated category.`);
      }
      case 'delete_category': {
        const svc = this.requireService(
          this.categoriesService,
          'CategoriesService',
        );
        const id = this.requireId(payload, 'category');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted category.`);
      }

      // --- Expense Natures ---
      case 'create_expense_nature': {
        const svc = this.requireService(
          this.expenseNaturesService,
          'ExpenseNaturesService',
        );
        const created = await svc.create(payload, user.id);
        return receipt(
          created,
          `Created expense nature "${getStringParam(payload, ['name'])}".`,
        );
      }
      case 'update_expense_nature': {
        const svc = this.requireService(
          this.expenseNaturesService,
          'ExpenseNaturesService',
        );
        const id = this.requireId(payload, 'expense_nature');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated expense nature.`);
      }
      case 'delete_expense_nature': {
        const svc = this.requireService(
          this.expenseNaturesService,
          'ExpenseNaturesService',
        );
        const id = this.requireId(payload, 'expense_nature');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted expense nature.`);
      }

      // --- Transactions & Splits ---
      case 'create_transaction': {
        const txType = getStringParam(payload, ['type'], 'expense');
        const amount = getFloatParam(payload, ['amount'], 0);
        const savingGoalId = getStringParam(payload, [
          'saving_goal_id',
          'savingGoalId',
        ]).trim();

        // Route saving goal deposits properly via SavingsService.contribute (internal transfer)
        if (txType === 'saving' && savingGoalId && this.savingsService) {
          const contributed = await this.savingsService.contribute(
            savingGoalId,
            {
              amount,
              from_account_id:
                getStringParam(payload, [
                  'from_account_id',
                  'account_id',
                  'accountId',
                ]) || undefined,
              note:
                getStringParam(payload, ['note', 'description']) || undefined,
            },
            user.id,
            now,
          );
          return receipt(
            contributed,
            `Contributed £${amount.toFixed(2)} toward saving goal.`,
          );
        }

        const svc = this.requireService(
          this.transactionsService,
          'TransactionsService',
        );
        const accountId =
          getStringParam(payload, ['account_id', 'accountId']).trim() ||
          (await this.resolveFallbackAccountId());

        let categoryId = getStringParam(payload, [
          'category_id',
          'categoryId',
        ]).trim();
        const categoryName = getStringParam(payload, [
          'category_name',
          'categoryName',
        ]).trim();
        if (
          !categoryId &&
          categoryName &&
          categoryName.toLowerCase() !== 'uncategorized'
        ) {
          categoryId =
            (await this.resolveCategoryIdByName(
              categoryName,
              txType,
              user.id,
            )) || '';
        }

        const rawAllocMode = getStringParam(payload, [
          'allocation_mode',
        ]).trim();
        const allocatedUserId = getStringParam(payload, [
          'allocated_user_id',
        ]).trim();
        const normalizedAllocMode =
          rawAllocMode === 'single_user'
            ? allocatedUserId && allocatedUserId !== user.id
              ? 'partner'
              : 'mine'
            : rawAllocMode || undefined;

        const explicitPaidById =
          payload.paid_by_id === null
            ? null
            : typeof payload.paid_by_id === 'string' &&
                payload.paid_by_id.trim().length > 0
              ? payload.paid_by_id.trim()
              : undefined;

        const transferToId =
          txType === 'transfer'
            ? getStringParam(payload, ['transfer_to_account_id']).trim()
            : '';

        const txBody: Record<string, unknown> = {
          account_id: accountId,
          ...(txType !== 'transfer' && categoryId
            ? { category_id: categoryId }
            : {}),
          amount,
          type: txType === 'saving' ? 'transfer' : txType,
          date: getStringParam(
            payload,
            ['date'],
            now.toISOString().split('T')[0],
          ),
          note: getStringParam(
            payload,
            ['note', 'description'],
            'Confirmed via AI Assistant',
          ),
          scope: getStringParam(payload, ['scope'], 'household'),
          responsibility_type: getStringParam(
            payload,
            ['responsibility_type'],
            'personal',
          ),
          status: getStringParam(payload, ['status'], 'posted'),
          ...(explicitPaidById !== undefined
            ? { paid_by_id: explicitPaidById }
            : {}),
          ...(normalizedAllocMode
            ? { allocation_mode: normalizedAllocMode }
            : {}),
          ...(transferToId ? { transfer_to_account_id: transferToId } : {}),
        };

        const created = await svc.create(txBody, user.id);
        return receipt(
          created,
          `Logged ${txType} of £${amount.toFixed(2)} ("${String(txBody.note)}").`,
        );
      }
      case 'update_transaction': {
        const svc = this.requireService(
          this.transactionsService,
          'TransactionsService',
        );
        const id = this.requireId(payload, 'transaction');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated transaction.`);
      }
      case 'delete_transaction': {
        const svc = this.requireService(
          this.transactionsService,
          'TransactionsService',
        );
        const id = this.requireId(payload, 'transaction');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted transaction.`);
      }

      // --- Recurring Bills ---
      case 'create_recurring_transaction': {
        const svc = this.requireService(
          this.transactionsService,
          'TransactionsService',
        );
        const created = await svc.createRecurring(payload, user.id);
        return receipt(
          created,
          `Created recurring bill "${getStringParam(payload, ['note'], 'Bill')}".`,
        );
      }
      case 'update_recurring_transaction': {
        const svc = this.requireService(
          this.transactionsService,
          'TransactionsService',
        );
        const id = this.requireId(payload, 'recurring_transaction');
        const updated = await svc.updateRecurring(id, payload);
        return receipt(updated, `Updated recurring bill.`);
      }
      case 'pay_recurring_transaction': {
        const svc = this.requireService(
          this.transactionsService,
          'TransactionsService',
        );
        const id = this.requireId(payload, 'recurring_transaction');
        const paid = await svc.payRecurring(id, payload, user.id);
        return receipt(paid, `Marked recurring bill as paid.`);
      }
      case 'delete_recurring_transaction': {
        const svc = this.requireService(
          this.transactionsService,
          'TransactionsService',
        );
        const id = this.requireId(payload, 'recurring_transaction');
        const deleted = await svc.deleteRecurring(id, user.id);
        return receipt(deleted, `Deleted recurring bill.`);
      }

      // --- Budgets ---
      case 'create_budget': {
        const svc = this.requireService(this.budgetsService, 'BudgetsService');
        let categoryId = getStringParam(payload, [
          'category_id',
          'categoryId',
        ]).trim();
        const categoryName = getStringParam(payload, [
          'category_name',
          'category',
          'categoryName',
        ]).trim();
        if (categoryName) {
          let existingMatchesName = false;
          if (categoryId && this.categoriesService) {
            const allCategories: Record<string, unknown>[] =
              await this.categoriesService
                .getAll(user.id)
                .then((rows) => rows as Record<string, unknown>[])
                .catch(() => []);
            const matched = allCategories.find(
              (c) => typeof c.id === 'string' && c.id === categoryId,
            );
            if (
              matched &&
              typeof matched.name === 'string' &&
              matched.name.trim().toLowerCase() === categoryName.toLowerCase()
            ) {
              existingMatchesName = true;
            }
          }
          if (!categoryId || !existingMatchesName) {
            categoryId =
              (await this.resolveCategoryIdByName(
                categoryName,
                'expense',
                user.id,
              )) || categoryId;
          }
        }
        const amount = getFloatParam(payload, ['amount', 'limit'], 0);
        const month = getIntParam(payload, ['month'], now.getUTCMonth() + 1);
        const year = getIntParam(payload, ['year'], now.getUTCFullYear());
        const created = await svc.create(
          {
            ...payload,
            category_id: categoryId,
            amount,
            month,
            year,
          },
          user.id,
        );
        return receipt(
          created,
          `Created £${amount.toFixed(2)} budget${categoryName ? ` for ${categoryName}` : ''} (${month}/${year}).`,
        );
      }
      case 'update_budget': {
        const svc = this.requireService(this.budgetsService, 'BudgetsService');
        const id = this.requireId(payload, 'budget');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated budget.`);
      }
      case 'delete_budget': {
        const svc = this.requireService(this.budgetsService, 'BudgetsService');
        const id = this.requireId(payload, 'budget');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted budget.`);
      }

      // --- Temporary / Holiday Budgets ---
      case 'create_temporary_budget': {
        const svc = this.requireService(
          this.temporaryBudgetsService,
          'TemporaryBudgetsService',
        );
        const created = await svc.create(payload, user.id);
        return receipt(
          created,
          `Created temporary budget plan "${getStringParam(payload, ['name'], 'Plan')}".`,
        );
      }
      case 'update_temporary_budget': {
        const svc = this.requireService(
          this.temporaryBudgetsService,
          'TemporaryBudgetsService',
        );
        const id = this.requireId(payload, 'temporary_budget');
        const updated = await svc.update(id, payload);
        return receipt(updated, `Updated temporary budget plan.`);
      }
      case 'delete_temporary_budget': {
        const svc = this.requireService(
          this.temporaryBudgetsService,
          'TemporaryBudgetsService',
        );
        const id = this.requireId(payload, 'temporary_budget');
        const deleted = await svc.delete(id);
        return receipt(deleted, `Deleted temporary budget plan.`);
      }

      // --- Income Sources ---
      case 'create_income_source': {
        const svc = this.requireService(
          this.incomeSourcesService,
          'IncomeSourcesService',
        );
        const created = await svc.create(payload, user.id);
        return receipt(
          created,
          `Created income source "${getStringParam(payload, ['name'], 'Income')}".`,
        );
      }
      case 'update_income_source': {
        const svc = this.requireService(
          this.incomeSourcesService,
          'IncomeSourcesService',
        );
        const id = this.requireId(payload, 'income_source');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated income source.`);
      }
      case 'delete_income_source': {
        const svc = this.requireService(
          this.incomeSourcesService,
          'IncomeSourcesService',
        );
        const id = this.requireId(payload, 'income_source');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted income source.`);
      }

      // --- Financial Calendar ---
      case 'create_calendar_event': {
        const svc = this.requireService(
          this.calendarService,
          'CalendarService',
        );
        const created = await svc.createEvent(payload, user.id, now);
        return receipt(
          created,
          `Scheduled planned event "${getStringParam(payload, ['title'], 'Event')}".`,
        );
      }
      case 'update_calendar_event': {
        const svc = this.requireService(
          this.calendarService,
          'CalendarService',
        );
        const id = this.requireId(payload, 'calendar_event');
        const updated = await svc.updateEvent(id, payload, now);
        return receipt(updated, `Updated planned calendar event.`);
      }
      case 'reconcile_calendar_event': {
        const svc = this.requireService(
          this.calendarService,
          'CalendarService',
        );
        const id = this.requireId(payload, 'calendar_event');
        const reconciled = await svc.reconcileEvent(id, payload, user.id, now);
        return receipt(reconciled, `Reconciled planned event as paid.`);
      }
      case 'delete_calendar_event': {
        const svc = this.requireService(
          this.calendarService,
          'CalendarService',
        );
        const id = this.requireId(payload, 'calendar_event');
        const deleted = await svc.deleteEvent(id, user.id);
        return receipt(deleted, `Deleted planned calendar event.`);
      }

      // --- Debts ---
      case 'create_debt': {
        const svc = this.requireService(this.debtsService, 'DebtsService');
        const created = await svc.create(payload, user.id, now);
        return receipt(
          created,
          `Added debt "${getStringParam(payload, ['creditor'], 'Debt')}".`,
        );
      }
      case 'update_debt': {
        const svc = this.requireService(this.debtsService, 'DebtsService');
        const id = this.requireId(payload, 'debt');
        const updated = await svc.update(id, payload, now);
        return receipt(updated, `Updated debt details.`);
      }
      case 'record_debt_payment': {
        const svc = this.requireService(this.debtsService, 'DebtsService');
        const id = this.requireId(payload, 'debt');
        const recorded = await svc.recordPayment(id, payload, user.id, now);
        return receipt(recorded, `Recorded debt payment.`);
      }
      case 'mark_debt_paid': {
        const svc = this.requireService(this.debtsService, 'DebtsService');
        const id = this.requireId(payload, 'debt');
        const marked = await svc.markPaidOff(id, payload, user.id, now);
        return receipt(marked, `Marked debt as paid off.`);
      }
      case 'delete_debt': {
        const svc = this.requireService(this.debtsService, 'DebtsService');
        const id = this.requireId(payload, 'debt');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted debt record.`);
      }

      // --- Savings ---
      case 'create_saving_goal': {
        const svc = this.requireService(this.savingsService, 'SavingsService');
        const created = await svc.create(payload, user.id);
        return receipt(
          created,
          `Created saving goal "${getStringParam(payload, ['name'], 'Goal')}".`,
        );
      }
      case 'update_saving_goal': {
        const svc = this.requireService(this.savingsService, 'SavingsService');
        const id = this.requireId(payload, 'saving_goal');
        const updated = await svc.update(id, payload, user.id);
        return receipt(updated, `Updated saving goal.`);
      }
      case 'contribute_saving_goal': {
        const svc = this.requireService(this.savingsService, 'SavingsService');
        const id = this.requireId(payload, 'saving_goal');
        const fromAccountId = getStringParam(payload, [
          'from_account_id',
          'account_id',
        ]);
        const contributed = await svc.contribute(
          id,
          {
            ...payload,
            ...(fromAccountId ? { from_account_id: fromAccountId } : {}),
          },
          user.id,
          now,
        );
        return receipt(contributed, `Contributed to saving goal.`);
      }
      case 'withdraw_saving_goal': {
        const svc = this.requireService(this.savingsService, 'SavingsService');
        const id = this.requireId(payload, 'saving_goal');
        const toAccountId = getStringParam(payload, [
          'to_account_id',
          'account_id',
        ]);
        const withdrawn = await svc.withdraw(
          id,
          {
            ...payload,
            ...(toAccountId ? { to_account_id: toAccountId } : {}),
          },
          user.id,
          now,
        );
        return receipt(withdrawn, `Recorded withdrawal from saving goal.`);
      }
      case 'delete_saving_goal': {
        const svc = this.requireService(this.savingsService, 'SavingsService');
        const id = this.requireId(payload, 'saving_goal');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted saving goal.`);
      }

      // --- Couple Settlements ---
      case 'create_settlement': {
        const svc = this.requireService(
          this.settlementsService,
          'SettlementsService',
        );
        const created = await svc.create(payload, user.id);
        return receipt(created, `Recorded couple settlement.`);
      }
      case 'delete_settlement': {
        const svc = this.requireService(
          this.settlementsService,
          'SettlementsService',
        );
        const id = this.requireId(payload, 'settlement');
        const deleted = await svc.delete(id);
        return receipt(deleted, `Deleted settlement record.`);
      }

      // --- Scenarios ---
      case 'create_scenario': {
        const svc = this.requireService(
          this.scenariosService,
          'ScenariosService',
        );
        const normalizedParams = this.normalizeScenarioParameters(
          (payload.parameters as Record<string, unknown>) ||
            (payload.parameters_json as Record<string, unknown>) ||
            {},
        );
        const created = await svc.create(
          {
            ...payload,
            parameters: normalizedParams,
            parameters_json: normalizedParams,
          },
          user.id,
        );
        return receipt(
          created,
          `Saved What-If scenario "${getStringParam(payload, ['name'], 'Scenario')}".`,
        );
      }
      case 'update_scenario': {
        const svc = this.requireService(
          this.scenariosService,
          'ScenariosService',
        );
        const id = this.requireId(payload, 'scenario');
        const normalizedParams =
          payload.parameters || payload.parameters_json
            ? this.normalizeScenarioParameters(
                (payload.parameters as Record<string, unknown>) ||
                  (payload.parameters_json as Record<string, unknown>) ||
                  {},
              )
            : undefined;
        const updated = await svc.update(id, {
          ...payload,
          ...(normalizedParams
            ? {
                parameters: normalizedParams,
                parameters_json: normalizedParams,
              }
            : {}),
        });
        return receipt(updated, `Updated What-If scenario.`);
      }
      case 'convert_scenario': {
        const svc = this.requireService(
          this.scenariosService,
          'ScenariosService',
        );
        const id = this.requireId(payload, 'scenario');
        const converted = await svc.convert(
          id,
          user.id,
          { ...payload, confirm: true },
          now,
        );
        return receipt(
          converted,
          `Converted What-If scenario into planned events/debts.`,
        );
      }
      case 'delete_scenario': {
        const svc = this.requireService(
          this.scenariosService,
          'ScenariosService',
        );
        const id = this.requireId(payload, 'scenario');
        const deleted = await svc.delete(id, user.id);
        return receipt(deleted, `Deleted What-If scenario.`);
      }

      // --- Alerts ---
      case 'dismiss_alert': {
        const svc = this.requireService(this.alertsService, 'AlertsService');
        const id = this.requireId(payload, 'alert');
        const dismissed = await svc.dismissAlert(id, user.id);
        return receipt(dismissed, `Dismissed alert.`);
      }
      case 'update_alert_preferences': {
        const svc = this.requireService(this.alertsService, 'AlertsService');
        const updated = await svc.updatePreferences(user.id, payload, now);
        return receipt(updated, `Updated calm alert preferences.`);
      }

      // --- Profile / Payday Settings ---
      case 'update_user_profile': {
        const svc = this.requireService(this.userService, 'UserService');
        const updated = await svc.updateProfile(user.id, payload);
        return receipt(updated, `Updated your profile and payday settings.`);
      }

      default:
        throw new BadRequestException(
          `Unsupported AI action type: "${actionType}".`,
        );
    }
  }
}
