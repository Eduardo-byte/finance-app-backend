import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { AccountsRepository } from 'src/repositories/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets.repository';
import { CalendarRepository } from 'src/repositories/calendar.repository';
import { DebtsRepository } from 'src/repositories/debts.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources.repository';
import { SavingsRepository } from 'src/repositories/savings.repository';
import { TemporaryBudgetsRepository } from 'src/repositories/temporary-budgets.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { UserRepository } from 'src/repositories/user.repository';
import {
  IncomeSourceLike,
  RecurringBillLike,
} from 'src/utils/calendar-materialization.util';
import {
  calculateCashflowForecast,
  DEFAULT_FORECAST_MONTHS,
  ForecastAssumptionMode,
  ForecastAssumptionsOverride,
  ForecastBudgetInput,
  ForecastDebtInput,
  ForecastHistoricalTransactionInput,
  ForecastInput,
  ForecastPlannedEventInput,
  ForecastResult,
  ForecastSavingGoalInput,
  ForecastTemporaryBudgetPlanInput,
  ForecastViewMode,
  MAX_FORECAST_MONTHS,
  MIN_FORECAST_MONTHS,
  VALID_FORECAST_ASSUMPTION_MODES,
  VALID_FORECAST_VIEW_MODES,
} from 'src/utils/forecast.util';
import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from 'src/utils/payday-cycle.util';
import {
  SafeToSpendAccountInput,
  SafeToSpendTransactionInput,
} from 'src/utils/safe-to-spend.util';

export interface ForecastQuery {
  months?: string | number;
  view?: string;
  mode?: string;
  start_date?: string;
  include_daily?: string | boolean;
  daily_days?: string | number;
}

interface BudgetRowShape {
  id?: string;
  user_id?: string;
  category_id?: string | null;
  amount: number | string;
  month?: number | string | null;
  year?: number | string | null;
  is_shared?: boolean;
  expense_kind?: string | null;
  categories?: { name?: string } | { name?: string }[] | null;
}

function extractCategoryName(
  relation: { name?: string } | { name?: string }[] | null | undefined,
): string | null {
  if (!relation) return null;
  if (Array.isArray(relation)) return relation[0]?.name ?? null;
  return relation.name ?? null;
}

function parseBooleanFlag(
  raw: string | boolean | undefined,
  defaultValue: boolean,
): boolean {
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  if (typeof raw === 'boolean') return raw;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  throw new BadRequestException(
    'Invalid include_daily flag. Expected true or false.',
  );
}

@Injectable()
export class ForecastService {
  constructor(
    private readonly accountsRepository: AccountsRepository,
    private readonly transactionsRepository: TransactionsRepository,
    private readonly incomeSourcesRepository: IncomeSourcesRepository,
    @Optional() private readonly calendarRepository?: CalendarRepository,
    @Optional() private readonly budgetsRepository?: BudgetsRepository,
    @Optional()
    private readonly temporaryBudgetsRepository?: TemporaryBudgetsRepository,
    @Optional() private readonly savingsRepository?: SavingsRepository,
    @Optional() private readonly debtsRepository?: DebtsRepository,
    @Optional() private readonly userRepository?: UserRepository,
  ) {}

  private parseForecastParams(
    query: ForecastQuery,
    now: Date,
  ): {
    months: number;
    viewMode: ForecastViewMode;
    mode: ForecastAssumptionMode;
    startDate: string;
    includeDaily: boolean;
    dailyDaysLimit?: number;
  } {
    let months = DEFAULT_FORECAST_MONTHS;
    if (
      query.months !== undefined &&
      query.months !== null &&
      String(query.months).trim() !== ''
    ) {
      const parsedMonths = Number(query.months);
      if (
        !Number.isInteger(parsedMonths) ||
        parsedMonths < MIN_FORECAST_MONTHS ||
        parsedMonths > MAX_FORECAST_MONTHS
      ) {
        throw new BadRequestException(
          `months must be an integer between ${MIN_FORECAST_MONTHS} and ${MAX_FORECAST_MONTHS}.`,
        );
      }
      months = parsedMonths;
    }

    const rawView = (query.view || 'personal').trim().toLowerCase();
    if (!VALID_FORECAST_VIEW_MODES.has(rawView)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    const viewMode = rawView as ForecastViewMode;

    const rawMode = (query.mode || 'expected').trim().toLowerCase();
    if (!VALID_FORECAST_ASSUMPTION_MODES.has(rawMode)) {
      throw new BadRequestException(
        'Invalid mode. Expected optimistic, expected, or conservative.',
      );
    }
    const mode = rawMode as ForecastAssumptionMode;

    const startDate = query.start_date?.trim() || formatUtcDate(now);
    if (!parseUtcDate(startDate)) {
      throw new BadRequestException(
        'Invalid start_date. Expected YYYY-MM-DD format.',
      );
    }

    const includeDaily = parseBooleanFlag(query.include_daily, false);

    let dailyDaysLimit: number | undefined;
    if (
      query.daily_days !== undefined &&
      query.daily_days !== null &&
      String(query.daily_days).trim() !== ''
    ) {
      const parsedDailyDays = Number(query.daily_days);
      if (
        !Number.isInteger(parsedDailyDays) ||
        parsedDailyDays < 1 ||
        parsedDailyDays > 1116
      ) {
        throw new BadRequestException(
          'daily_days must be an integer between 1 and 1116.',
        );
      }
      dailyDaysLimit = parsedDailyDays;
    }

    return {
      months,
      viewMode,
      mode,
      startDate,
      includeDaily,
      dailyDaysLimit,
    };
  }

  private selectLatestMonthBudgets(
    rows: BudgetRowShape[],
    targetYear: number,
    targetMonth: number,
  ): ForecastBudgetInput[] {
    if (rows.length === 0) return [];

    const exactMatches = rows.filter(
      (b) => Number(b.year) === targetYear && Number(b.month) === targetMonth,
    );

    let chosen = exactMatches;
    if (chosen.length === 0) {
      let latestScore = -1;
      for (const b of rows) {
        const y = Number(b.year || 0);
        const m = Number(b.month || 0);
        const score = y * 100 + m;
        if (score > latestScore) latestScore = score;
      }
      chosen =
        latestScore > 0
          ? rows.filter(
              (b) =>
                Number(b.year || 0) * 100 + Number(b.month || 0) ===
                latestScore,
            )
          : rows;
    }

    return chosen.map((b) => ({
      id: b.id,
      user_id: b.user_id,
      category_id: b.category_id ?? null,
      category_name: extractCategoryName(b.categories),
      amount: b.amount,
      is_shared: b.is_shared,
      expense_kind: b.expense_kind ?? 'variable',
    }));
  }

  /**
   * Hydrates an RLS-scoped deterministic ForecastInput snapshot for the caller.
   * Exported for Milestone 7.3 (What-If Scenario Simulator) to compare baseline vs
   * isolated scenario projections without mutating real records.
   */
  async buildForecastInput(
    userId: string,
    query: ForecastQuery = {},
    now: Date = new Date(),
    assumptionsOverride?: ForecastAssumptionsOverride,
  ): Promise<ForecastInput> {
    const params = this.parseForecastParams(query, now);
    const startParsed = parseUtcDate(params.startDate)!;
    const startYear = startParsed.getUTCFullYear();
    const startMonth = startParsed.getUTCMonth() + 1;

    const horizonEndRef = new Date(
      Date.UTC(startYear, startParsed.getUTCMonth() + params.months, 0),
    );
    const horizonEnd = formatUtcDate(horizonEndRef);
    const ninetyDaysBeforeStart = formatUtcDate(addUtcDays(startParsed, -90));
    const includeHousehold = params.viewMode === 'household';

    const [
      accountsRaw,
      transactionsRaw,
      incomeSourcesRaw,
      recurringRaw,
      plannedEventsRaw,
      budgetsRaw,
      tempPlansRaw,
      savingGoalsRaw,
      debtsRaw,
      profile,
    ] = await Promise.all([
      this.accountsRepository.fetchAccountsWithBalances(),
      this.transactionsRepository.getAll
        ? this.transactionsRepository.getAll()
        : Promise.resolve([]),
      this.incomeSourcesRepository.getAll(userId, includeHousehold),
      this.transactionsRepository.fetchActiveRecurring(),
      this.calendarRepository
        ? this.calendarRepository.findEventsInRange({
            userId,
            from: params.startDate,
            to: horizonEnd,
            view: params.viewMode,
          })
        : Promise.resolve([]),
      this.budgetsRepository
        ? this.budgetsRepository.getAll(userId)
        : Promise.resolve([]),
      this.temporaryBudgetsRepository
        ? this.temporaryBudgetsRepository.getAllPlans()
        : Promise.resolve([]),
      this.savingsRepository
        ? this.savingsRepository.getAll()
        : Promise.resolve([]),
      this.debtsRepository
        ? this.debtsRepository.getAll(userId, includeHousehold, 'active')
        : Promise.resolve([]),
      this.userRepository
        ? this.userRepository.fetchUserProfile(userId)
        : Promise.resolve(null),
    ]);

    const accounts = accountsRaw as unknown as SafeToSpendAccountInput[];
    const memberships =
      accounts.length > 0
        ? await this.accountsRepository.fetchAccountMemberships(
            accounts.map((a) => a.id),
          )
        : [];

    const activeTempPlans = tempPlansRaw.filter(
      (p) => (p.status || '').toLowerCase() === 'active',
    );
    const tempItems =
      this.temporaryBudgetsRepository && activeTempPlans.length > 0
        ? await this.temporaryBudgetsRepository.getItemsByPlanIds(
            activeTempPlans.map((p) => p.id),
          )
        : [];

    const itemsByPlanId = new Map<string, typeof tempItems>();
    for (const item of tempItems) {
      const bucket = itemsByPlanId.get(item.plan_id) || [];
      bucket.push(item);
      itemsByPlanId.set(item.plan_id, bucket);
    }

    const temporaryBudgetPlans: ForecastTemporaryBudgetPlanInput[] =
      activeTempPlans.map((plan) => ({
        ...plan,
        items: itemsByPlanId.get(plan.id) || [],
      }));

    const allTransactions = transactionsRaw as unknown as Array<
      SafeToSpendTransactionInput & ForecastHistoricalTransactionInput
    >;
    const pendingTransactions = allTransactions.filter(
      (tx) => (tx.status || 'posted').toLowerCase() === 'pending',
    );
    const historicalTransactions = allTransactions.filter((tx) => {
      const txDate = String(tx.date || '').slice(0, 10);
      return (
        (tx.status || 'posted').toLowerCase() !== 'pending' &&
        txDate >= ninetyDaysBeforeStart &&
        txDate < params.startDate
      );
    });

    const budgets = this.selectLatestMonthBudgets(
      budgetsRaw as unknown as BudgetRowShape[],
      startYear,
      startMonth,
    );

    const minimumSafeBufferMinor = Math.max(
      0,
      Math.round(Number(profile?.minimum_safe_buffer || 0) * 100),
    );
    const savingsContributionDay =
      profile?.payday_day && profile.payday_day >= 1 && profile.payday_day <= 28
        ? profile.payday_day
        : 28;

    return {
      viewMode: params.viewMode,
      mode: params.mode,
      currentUserId: userId,
      startDate: params.startDate,
      months: params.months,
      includeDaily: params.includeDaily,
      dailyDaysLimit: params.dailyDaysLimit,
      minimumSafeBufferMinor,
      savingsContributionDay,
      accounts,
      memberships,
      pendingTransactions,
      incomeSources: incomeSourcesRaw as unknown as IncomeSourceLike[],
      recurringBills: recurringRaw as unknown as RecurringBillLike[],
      plannedEvents: plannedEventsRaw as unknown as ForecastPlannedEventInput[],
      budgets,
      temporaryBudgetPlans,
      savingGoals: savingGoalsRaw as unknown as ForecastSavingGoalInput[],
      debts: debtsRaw as unknown as ForecastDebtInput[],
      historicalTransactions,
      assumptionsOverride,
    };
  }

  async getForecast(
    userId: string,
    query: ForecastQuery = {},
    now: Date = new Date(),
  ): Promise<ForecastResult> {
    const input = await this.buildForecastInput(userId, query, now);
    return calculateCashflowForecast(input);
  }
}
