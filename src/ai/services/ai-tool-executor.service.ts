import { Injectable, Optional } from '@nestjs/common';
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
import { AgentAction, getIntParam, getStringParam } from '../core/types';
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
          const res = await this.scenariosService.simulate(
            user.id,
            parameters,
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
}
