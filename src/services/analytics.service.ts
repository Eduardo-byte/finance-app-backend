import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { AccountsRepository } from 'src/repositories/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets.repository';
import { DebtsRepository } from 'src/repositories/debts.repository';
import { SavingsRepository } from 'src/repositories/savings.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { UserRepository } from 'src/repositories/user.repository';
import {
  AnalyticsCycleMode,
  AnalyticsFilterMode,
  AnalyticsTransactionInput,
  AnalyticsV2Result,
  calculateAnalyticsV2,
  VALID_ANALYTICS_CYCLE_MODES,
  VALID_ANALYTICS_FILTERS,
} from 'src/utils/analytics-v2.util';
import { getUtcMonthBounds } from 'src/utils/date.util';
import {
  addUtcDays,
  calculateFinancialCycleWindow,
  formatUtcDate,
  parseUtcDate,
  PaydayWeekendAdjustment,
} from 'src/utils/payday-cycle.util';
import { SafeToSpendAccountInput } from 'src/utils/safe-to-spend.util';
import {
  ResilienceBudgetInput,
  ResilienceRecurringInput,
} from 'src/utils/savings-resilience.util';

const ANALYTICS_TX_SELECT =
  'id, user_id, account_id, transfer_to_account_id, linked_recurring_id, amount_minor, type, expense_nature, category_id, date, note, merchant_normalized, status, categories(name, icon)';

interface BudgetRowShape {
  id?: string;
  user_id?: string;
  category_id?: string | null;
  amount: number | string;
  expense_kind?: string | null;
  categories?: { name?: string } | { name?: string }[] | null;
}

function extractCategoryName(
  rel: { name?: string } | { name?: string }[] | null | undefined,
): string | null {
  if (!rel) return null;
  if (Array.isArray(rel)) return rel[0]?.name ?? null;
  return rel.name ?? null;
}

function normalizeWeekendAdjustment(
  raw: string | null | undefined,
): PaydayWeekendAdjustment {
  if (raw === 'previous_working_day' || raw === 'next_working_day') {
    return raw;
  }
  return 'none';
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly userRepository: UserRepository,
    private readonly transactionsRepository: TransactionsRepository,
    @Optional() private readonly accountsRepository?: AccountsRepository,
    @Optional() private readonly debtsRepository?: DebtsRepository,
    @Optional() private readonly savingsRepository?: SavingsRepository,
    @Optional() private readonly budgetsRepository?: BudgetsRepository,
  ) {}

  async getAnalytics(
    month?: string,
    year?: string,
    filter?: string,
    cycleModeRaw?: string,
    now: Date = new Date(),
  ): Promise<AnalyticsV2Result> {
    const rawFilter = (filter || 'combined').trim().toLowerCase();
    if (!VALID_ANALYTICS_FILTERS.has(rawFilter)) {
      throw new BadRequestException(
        'Invalid filter. Expected my_share, household, or combined.',
      );
    }
    const activeFilter = rawFilter as AnalyticsFilterMode;

    const rawCycleMode = (cycleModeRaw || 'calendar').trim().toLowerCase();
    if (!VALID_ANALYTICS_CYCLE_MODES.has(rawCycleMode)) {
      throw new BadRequestException(
        'Invalid cycle_mode. Expected calendar or payday.',
      );
    }
    const activeCycleMode = rawCycleMode as AnalyticsCycleMode;

    // 1. Authenticate user
    const {
      data: { user },
    } = await this.supabaseService.getClient().auth.getUser();
    if (!user) throw new Error('Unauthenticated user in analytics service');
    const currentUserId = user.id;

    // 2. Fetch profile safely (supports legacy mocked UserRepository {})
    const profile =
      typeof this.userRepository?.fetchUserProfile === 'function'
        ? await this.userRepository.fetchUserProfile(currentUserId)
        : null;

    const todayDate = formatUtcDate(now);
    const activeYearNum = year ? parseInt(year, 10) : now.getUTCFullYear();
    const activeMonthNum = month ? parseInt(month, 10) : now.getUTCMonth() + 1;

    let startDateStr: string;
    let endDateStr: string;
    let daysUntilPayday: number | null = null;

    if (activeCycleMode === 'payday') {
      const cycleWindow = calculateFinancialCycleWindow({
        now,
        paydayDay: profile?.payday_day || 1,
        weekendAdjustment: normalizeWeekendAdjustment(
          profile?.payday_weekend_adjustment,
        ),
        cycleMode: 'payday',
      });
      startDateStr = cycleWindow.cycleStartDate;
      endDateStr = cycleWindow.cycleEndDate;
      daysUntilPayday = cycleWindow.daysUntilPayday;
    } else {
      const bounds = getUtcMonthBounds(activeYearNum, activeMonthNum);
      startDateStr = bounds.startDate;
      endDateStr = bounds.endDate;

      if (profile?.payday_day) {
        const cycleWindow = calculateFinancialCycleWindow({
          now,
          paydayDay: profile.payday_day,
          weekendAdjustment: normalizeWeekendAdjustment(
            profile.payday_weekend_adjustment,
          ),
          cycleMode: 'payday',
        });
        daysUntilPayday = cycleWindow.daysUntilPayday;
      }
    }

    const startParsed = parseUtcDate(startDateStr) ?? now;
    const histStartDateStr = formatUtcDate(addUtcDays(startParsed, -93));
    const ninetyDaysBeforeTodayIso = `${formatUtcDate(addUtcDays(parseUtcDate(todayDate) ?? now, -90))}T00:00:00.000Z`;
    const includeHousehold = activeFilter !== 'my_share';

    // 3. Fetch active-period transactions (preserves exact UTC bounds contract)
    const { data: currentTxRaw } = await this.supabaseService
      .getClient()
      .from('transactions')
      .select(ANALYTICS_TX_SELECT)
      .gte('date', startDateStr)
      .lt('date', endDateStr);

    const currentTransactions =
      (currentTxRaw as unknown as AnalyticsTransactionInput[]) || [];

    // 4. Fetch trailing 3-month historical transactions + optional v2 domain context in parallel
    const [
      histTxRes,
      accountsRaw,
      debtsRaw,
      debtPaymentsRaw,
      savingGoalsRaw,
      savingContributionsRaw,
      recurringRaw,
      budgetsRaw,
    ] = await Promise.all([
      this.supabaseService
        .getClient()
        .from('transactions')
        .select(ANALYTICS_TX_SELECT)
        .gte('date', histStartDateStr)
        .lt('date', startDateStr),
      this.accountsRepository
        ? this.accountsRepository.fetchAccountsWithBalances()
        : Promise.resolve([]),
      this.debtsRepository
        ? this.debtsRepository.getAll(currentUserId, includeHousehold)
        : Promise.resolve([]),
      this.debtsRepository
        ? this.debtsRepository.getPaymentsSince(startDateStr)
        : Promise.resolve([]),
      this.savingsRepository
        ? this.savingsRepository.getAll()
        : Promise.resolve([]),
      this.savingsRepository
        ? this.savingsRepository.getContributionsSince(
            ninetyDaysBeforeTodayIso < `${startDateStr}T00:00:00.000Z`
              ? ninetyDaysBeforeTodayIso
              : `${startDateStr}T00:00:00.000Z`,
          )
        : Promise.resolve([]),
      typeof this.transactionsRepository?.fetchActiveRecurring === 'function'
        ? this.transactionsRepository.fetchActiveRecurring()
        : Promise.resolve([]),
      this.budgetsRepository
        ? this.budgetsRepository.getAll(currentUserId, {
            month: activeMonthNum,
            year: activeYearNum,
          })
        : Promise.resolve([]),
    ]);

    // Filter out any rows not strictly inside [histStartDateStr, startDateStr) (guards legacy single-mock queryBuilders)
    const rawHistList =
      (histTxRes?.data as unknown as AnalyticsTransactionInput[]) || [];
    const historicalTransactions = rawHistList.filter((tx) => {
      const txDate = String(tx.date || '').slice(0, 10);
      return (
        txDate.length === 10 &&
        txDate >= histStartDateStr &&
        txDate < startDateStr
      );
    });

    const accounts = accountsRaw as unknown as SafeToSpendAccountInput[];
    const [currentAllocations, historicalAllocations, memberships] =
      await Promise.all([
        this.transactionsRepository.fetchAllocations(
          currentTransactions.map((t) => t.id),
        ),
        historicalTransactions.length > 0
          ? this.transactionsRepository.fetchAllocations(
              historicalTransactions.map((t) => t.id),
            )
          : Promise.resolve([]),
        this.accountsRepository && accounts.length > 0
          ? this.accountsRepository.fetchAccountMemberships(
              accounts.map((a) => a.id),
            )
          : Promise.resolve([]),
      ]);

    const mappedBudgets: ResilienceBudgetInput[] = (
      budgetsRaw as unknown as BudgetRowShape[]
    ).map((b) => ({
      id: b.id,
      user_id: b.user_id,
      category_id: b.category_id ?? null,
      category_name: extractCategoryName(b.categories),
      amount: b.amount,
      expense_kind: b.expense_kind ?? 'variable',
    }));

    const minimumSafeBufferMinor = Math.max(
      0,
      Math.round(Number(profile?.minimum_safe_buffer || 0) * 100),
    );

    return calculateAnalyticsV2({
      currentUserId,
      filter: activeFilter,
      cycleMode: activeCycleMode,
      periodStartDate: startDateStr,
      periodEndDate: endDateStr,
      todayDate,
      daysUntilPayday,
      minimumSafeBufferMinor,
      currentTransactions,
      currentAllocations,
      historicalTransactions,
      historicalAllocations,
      accounts,
      memberships,
      debts: debtsRaw,
      debtPayments: debtPaymentsRaw,
      savingGoals: savingGoalsRaw,
      savingContributions: savingContributionsRaw,
      recurringBills: recurringRaw as ResilienceRecurringInput[],
      budgets: mappedBudgets,
    });
  }
}
