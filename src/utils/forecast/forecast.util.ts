import {
  getAllocatedAccountBalanceMinor,
  isAccountEligibleForSafeToSpend,
} from '../accounts/account-eligibility.util';
import {
  IncomeSourceLike,
  materializeIncomeSourcesInRange,
  materializeRecurringBillsInRange,
  RecurringBillLike,
} from '../calendar/calendar-materialization.util';
import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from '../common/payday-cycle.util';
import {
  computeAvailableSpendableCashMinor,
  SafeToSpendAccountInput,
  SafeToSpendMembershipInput,
  SafeToSpendTransactionInput,
} from '../dashboard/safe-to-spend.util';

export type ForecastViewMode = 'personal' | 'household';
export type ForecastAssumptionMode = 'optimistic' | 'expected' | 'conservative';
export type ForecastVariableBaselineSource =
  | 'budgets'
  | 'historical_average'
  | 'none';

export const VALID_FORECAST_VIEW_MODES = new Set<string>([
  'personal',
  'household',
]);

export const VALID_FORECAST_ASSUMPTION_MODES = new Set<string>([
  'optimistic',
  'expected',
  'conservative',
]);

export const DEFAULT_FORECAST_MONTHS = 24;
export const MIN_FORECAST_MONTHS = 1;
export const MAX_FORECAST_MONTHS = 36;

export interface ForecastAssumptionProfile {
  mode: ForecastAssumptionMode;
  incomeMultiplierBps: number;
  variableSpendingMultiplierBps: number;
  plannedSavingsMultiplierBps: number;
  description: string;
}

export const DEFAULT_FORECAST_ASSUMPTIONS: Record<
  ForecastAssumptionMode,
  ForecastAssumptionProfile
> = {
  optimistic: {
    mode: 'optimistic',
    incomeMultiplierBps: 10000,
    variableSpendingMultiplierBps: 9000,
    plannedSavingsMultiplierBps: 10000,
    description:
      'Assumes confirmed expected income (100%), 10% discretionary/variable spending restraint (90%), and full planned savings targets (100%).',
  },
  expected: {
    mode: 'expected',
    incomeMultiplierBps: 10000,
    variableSpendingMultiplierBps: 10000,
    plannedSavingsMultiplierBps: 10000,
    description:
      'Baseline deterministic projection using 100% of confirmed expected income, 100% of recurring and variable spending baselines, and 100% of planned savings targets.',
  },
  conservative: {
    mode: 'conservative',
    incomeMultiplierBps: 10000,
    variableSpendingMultiplierBps: 11500,
    plannedSavingsMultiplierBps: 10000,
    description:
      'Stress-tests cash flow with confirmed expected income (100%), a +15% variable spending buffer (115%), and full planned savings targets (100%).',
  },
};

export interface ForecastPlannedEventInput {
  id: string;
  user_id: string;
  account_id?: string | null;
  category_id?: string | null;
  recurring_id?: string | null;
  income_source_id?: string | null;
  debt_id?: string | null;
  title: string;
  event_type: string;
  direction: string;
  amount_minor: number | string;
  due_date: string;
  status: string;
  responsibility_type?: string | null;
  scope?: string | null;
}

export interface ForecastBudgetInput {
  id?: string;
  user_id?: string;
  category_id?: string | null;
  category_name?: string | null;
  amount: number | string;
  is_shared?: boolean;
  expense_kind?: string | null;
}

export interface ForecastTemporaryBudgetItemInput {
  id?: string;
  plan_id: string;
  category_id?: string | null;
  label: string;
  item_kind: string;
  planned_amount_minor: number | string;
  planned_date?: string | null;
  replaces_standard_category?: boolean;
}

export interface ForecastTemporaryBudgetPlanInput {
  id: string;
  user_id: string;
  name: string;
  cycle_start: string;
  cycle_end: string;
  safety_buffer_minor: number | string;
  savings_contribution_minor: number | string;
  expected_income_override_minor?: number | string | null;
  fixed_commitments_override_minor?: number | string | null;
  is_shared?: boolean;
  status: string;
  items: ForecastTemporaryBudgetItemInput[];
}

export interface ForecastSavingGoalInput {
  id: string;
  user_id: string;
  name: string;
  target_amount: number | string;
  current_amount: number | string;
  is_shared?: boolean;
  goal_type?: string | null;
  monthly_contribution_minor?: number | string | null;
  linked_account_id?: string | null;
  is_protected?: boolean | null;
}

export interface ForecastDebtInput {
  id: string;
  user_id: string;
  linked_account_id?: string | null;
  creditor: string;
  debt_type: string;
  repayment_structure: string;
  owner_scope: string;
  outstanding_balance_minor: number | string;
  apr_bps: number | string;
  promo_apr_bps?: number | string | null;
  promo_expiry_date?: string | null;
  min_monthly_payment_minor: number | string;
  agreed_monthly_payment_minor: number | string;
  payment_day?: number | null;
  start_date?: string | null;
  expected_completion_date?: string | null;
  status: string;
}

export interface ForecastHistoricalTransactionInput {
  id: string;
  user_id: string;
  account_id: string;
  category_id?: string | null;
  linked_recurring_id?: string | null;
  amount_minor: number | string;
  type: string;
  status?: string | null;
  date: string;
  scope?: string | null;
}

export interface ForecastMonthlyOverride {
  incomeDeltaMinor?: number;
  fixedExpenseDeltaMinor?: number;
  variableExpenseDeltaMinor?: number;
  savingsDeltaMinor?: number;
  savingsDirectDeltaMinor?: number;
}

export interface ForecastAssumptionsOverride {
  incomeMultiplierBps?: number;
  variableSpendingMultiplierBps?: number;
  plannedSavingsMultiplierBps?: number;
  extraMonthlyIncomeMinor?: number;
  extraMonthlyFixedExpenseMinor?: number;
  extraMonthlyVariableExpenseMinor?: number;
  extraMonthlySavingsMinor?: number;
  monthlyOverrides?: Record<string, ForecastMonthlyOverride>;
  oneOffCashflowAdjustments?: Array<{
    date: string;
    title: string;
    direction: 'inflow' | 'outflow';
    amountMinor: number;
  }>;
}

export interface ForecastInput {
  viewMode: ForecastViewMode;
  mode: ForecastAssumptionMode;
  currentUserId: string;
  startDate: string;
  months: number;
  includeDaily?: boolean;
  dailyDaysLimit?: number;
  minimumSafeBufferMinor?: number;
  savingsContributionDay?: number;
  accounts: SafeToSpendAccountInput[];
  memberships: SafeToSpendMembershipInput[];
  pendingTransactions?: SafeToSpendTransactionInput[];
  incomeSources: IncomeSourceLike[];
  recurringBills: RecurringBillLike[];
  plannedEvents?: ForecastPlannedEventInput[];
  budgets?: ForecastBudgetInput[];
  temporaryBudgetPlans?: ForecastTemporaryBudgetPlanInput[];
  savingGoals?: ForecastSavingGoalInput[];
  debts?: ForecastDebtInput[];
  historicalTransactions?: ForecastHistoricalTransactionInput[];
  assumptionsOverride?: ForecastAssumptionsOverride;
  extraHolidays?: Set<string>;
}

export type ForecastMilestoneType =
  | 'loan_completion'
  | 'promo_expiry'
  | 'savings_goal_reached'
  | 'cash_shortage'
  | 'below_buffer';

export interface ForecastMilestone {
  type: ForecastMilestoneType;
  date: string;
  month: string;
  title: string;
  detail: string;
  entityId: string | null;
  amountMinor: number;
  amount: number;
  monthlyDisposableRecoveredMinor?: number;
  monthlyDisposableRecovered?: number;
  standardAprBps?: number;
}

export interface ForecastDerivationLine {
  key: string;
  label: string;
  category:
    | 'opening'
    | 'income'
    | 'fixed_expense'
    | 'debt'
    | 'variable'
    | 'one_off'
    | 'savings'
    | 'summary';
  amountMinor: number;
  amount: number;
  sign: '+' | '-' | '=';
  detail?: string;
}

export interface ForecastDailyEvent {
  title: string;
  kind:
    | 'income'
    | 'fixed_expense'
    | 'debt_repayment'
    | 'variable_baseline'
    | 'one_off_planned'
    | 'savings_contribution'
    | 'scenario_adjustment';
  direction: 'inflow' | 'outflow';
  amountMinor: number;
  amount: number;
}

export interface ForecastDailyPoint {
  date: string;
  month: string;
  openingSpendableBalanceMinor: number;
  openingSpendableBalance: number;
  inflowMinor: number;
  inflow: number;
  outflowMinor: number;
  outflow: number;
  netChangeMinor: number;
  netChange: number;
  closingSpendableBalanceMinor: number;
  closingSpendableBalance: number;
  belowSafeBuffer: boolean;
  isNegative: boolean;
  events: ForecastDailyEvent[];
}

export interface ForecastMonthPoint {
  month: string;
  monthIndex: number;
  startDate: string;
  endDate: string;
  isPartialMonth: boolean;
  temporaryBudgetPlanApplied: string | null;
  openingSpendableBalanceMinor: number;
  openingSpendableBalance: number;
  closingSpendableBalanceMinor: number;
  closingSpendableBalance: number;
  openingSavingsBalanceMinor: number;
  openingSavingsBalance: number;
  closingSavingsBalanceMinor: number;
  closingSavingsBalance: number;
  openingDebtBalanceMinor: number;
  openingDebtBalance: number;
  closingDebtBalanceMinor: number;
  closingDebtBalance: number;
  netFinancialPositionMinor: number;
  netFinancialPosition: number;
  expectedIncomeMinor: number;
  expectedIncome: number;
  fixedExpensesMinor: number;
  fixedExpenses: number;
  debtRepaymentsMinor: number;
  debtRepayments: number;
  debtPrincipalPaidMinor: number;
  debtPrincipalPaid: number;
  debtInterestPaidMinor: number;
  debtInterestPaid: number;
  totalFixedCommitmentsMinor: number;
  totalFixedCommitments: number;
  variableSpendingMinor: number;
  variableSpending: number;
  oneOffPlannedExpensesMinor: number;
  oneOffPlannedExpenses: number;
  savingsContributionsMinor: number;
  savingsContributions: number;
  disposableBeforeVariableMinor: number;
  disposableBeforeVariable: number;
  disposableAfterVariableMinor: number;
  disposableAfterVariable: number;
  disposableAfterSavingsMinor: number;
  disposableAfterSavings: number;
  monthlyDisposableIncomeMinor: number;
  monthlyDisposableIncome: number;
  disposableIncomeDeltaFromPriorMonthMinor: number | null;
  disposableIncomeDeltaFromPriorMonth: number | null;
  netCashflowMinor: number;
  netCashflow: number;
  lowestDailyBalanceMinor: number;
  lowestDailyBalance: number;
  lowestDailyBalanceDate: string;
  hasCashShortage: boolean;
  belowSafeBuffer: boolean;
  cashShortageAmountMinor: number;
  cashShortageAmount: number;
  milestones: ForecastMilestone[];
  derivation: ForecastDerivationLine[];
}

export interface ForecastCashShortageSummary {
  month: string;
  date: string;
  projectedBalanceMinor: number;
  projectedBalance: number;
  shortfallMinor: number;
  shortfall: number;
}

export interface ForecastResult {
  viewMode: ForecastViewMode;
  mode: ForecastAssumptionMode;
  startDate: string;
  endDate: string;
  monthsCount: number;
  minimumSafeBufferMinor: number;
  minimumSafeBuffer: number;
  assumptions: ForecastAssumptionProfile & {
    variableBaselineSource: ForecastVariableBaselineSource;
    monthlyVariableBaselineMinor: number;
    monthlyVariableBaseline: number;
    proratedFirstMonth: boolean;
  };
  startingSnapshot: {
    spendableBalanceMinor: number;
    spendableBalance: number;
    savingsBalanceMinor: number;
    savingsBalance: number;
    debtBalanceMinor: number;
    debtBalance: number;
    netFinancialPositionMinor: number;
    netFinancialPosition: number;
  };
  endingSnapshot: {
    spendableBalanceMinor: number;
    spendableBalance: number;
    savingsBalanceMinor: number;
    savingsBalance: number;
    debtBalanceMinor: number;
    debtBalance: number;
    netFinancialPositionMinor: number;
    netFinancialPosition: number;
  };
  summary: {
    totalExpectedIncomeMinor: number;
    totalExpectedIncome: number;
    totalFixedCommitmentsMinor: number;
    totalFixedCommitments: number;
    totalVariableSpendingMinor: number;
    totalVariableSpending: number;
    totalOneOffPlannedMinor: number;
    totalOneOffPlanned: number;
    totalSavingsContributionsMinor: number;
    totalSavingsContributions: number;
    totalDebtPrincipalPaidMinor: number;
    totalDebtPrincipalPaid: number;
    totalDebtInterestPaidMinor: number;
    totalDebtInterestPaid: number;
    lowestProjectedBalanceMinor: number;
    lowestProjectedBalance: number;
    lowestProjectedBalanceDate: string;
    shortageMonthsCount: number;
    belowBufferMonthsCount: number;
    firstCashShortageDate: string | null;
    firstBelowBufferDate: string | null;
  };
  cashShortages: ForecastCashShortageSummary[];
  milestones: ForecastMilestone[];
  months: ForecastMonthPoint[];
  daily?: ForecastDailyPoint[];
}

interface SimulatedDebtState {
  debt: ForecastDebtInput;
  balanceMinor: number;
  completed: boolean;
  paymentDay: number;
  startMonthKey: string | null;
  completionMonthKey: string | null;
  promoExpiryMonthKey: string | null;
  promoNoticeEmitted: boolean;
}

interface SimulatedGoalState {
  goal: ForecastSavingGoalInput;
  currentMinor: number;
  targetMinor: number;
  monthlyContributionMinor: number;
  reachedTarget: boolean;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function applyBps(amountMinor: number, bps: number): number {
  return Math.round((amountMinor * bps) / 10000);
}

function getMaxDaysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function buildClampedUtcDate(
  year: number,
  monthIndex: number,
  day: number,
): string {
  const ref = new Date(Date.UTC(year, monthIndex, 1));
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  const clamped = Math.max(1, Math.min(day, getMaxDaysInUtcMonth(y, m)));
  return formatUtcDate(new Date(Date.UTC(y, m, clamped)));
}

function isSavingsOrEmergencyAccount(
  account: SafeToSpendAccountInput,
): boolean {
  const purpose = (account.account_purpose || '').trim().toLowerCase();
  const type = (account.type || '').trim().toLowerCase();
  return (
    purpose === 'savings' || purpose === 'emergency_fund' || type === 'savings'
  );
}

function isOpenPlannedStatus(status: string): boolean {
  const normalized = (status || 'planned').toLowerCase();
  return (
    normalized !== 'paid' &&
    normalized !== 'cancelled' &&
    normalized !== 'skipped'
  );
}

function clampDateIntoRange(
  dateStr: string,
  minDate: string,
  maxDate: string,
): string {
  if (dateStr < minDate) return minDate;
  if (dateStr > maxDate) return maxDate;
  return dateStr;
}

function computeStartingSavingsMinor(
  viewMode: ForecastViewMode,
  currentUserId: string,
  accounts: SafeToSpendAccountInput[],
  memberships: SafeToSpendMembershipInput[],
  scopedGoals: ForecastSavingGoalInput[],
): number {
  const savingsAccountBalances = new Map<string, number>();
  let totalSavingsAccountsMinor = 0;

  for (const acc of accounts) {
    if (!isSavingsOrEmergencyAccount(acc)) continue;

    let ownership = 100;
    if (viewMode === 'personal') {
      const membership = memberships.find(
        (m) => m.account_id === acc.id && m.user_id === currentUserId,
      );
      if (membership) {
        ownership = membership.ownership_percentage ?? 100;
      } else if (acc.user_id === currentUserId) {
        ownership = 100;
      } else {
        continue;
      }
    }

    const allocatedMinor = Math.max(
      0,
      getAllocatedAccountBalanceMinor(acc.balance_minor, ownership),
    );
    savingsAccountBalances.set(acc.id, allocatedMinor);
    totalSavingsAccountsMinor += allocatedMinor;
  }

  let unlinkedGoalsMinor = 0;
  const linkedGoalSumByAccount = new Map<string, number>();

  for (const goal of scopedGoals) {
    const goalCurrentMinor = Math.max(
      0,
      Math.round(Number(goal.current_amount || 0) * 100),
    );
    if (
      goal.linked_account_id &&
      savingsAccountBalances.has(goal.linked_account_id)
    ) {
      linkedGoalSumByAccount.set(
        goal.linked_account_id,
        (linkedGoalSumByAccount.get(goal.linked_account_id) || 0) +
          goalCurrentMinor,
      );
    } else {
      unlinkedGoalsMinor += goalCurrentMinor;
    }
  }

  let linkedExcessMinor = 0;
  for (const [accId, goalSum] of linkedGoalSumByAccount.entries()) {
    const accBalance = savingsAccountBalances.get(accId) || 0;
    if (goalSum > accBalance) {
      linkedExcessMinor += goalSum - accBalance;
    }
  }

  return totalSavingsAccountsMinor + unlinkedGoalsMinor + linkedExcessMinor;
}

function computeHistoricalVariableMonthlyMinor(
  historicalTransactions: ForecastHistoricalTransactionInput[],
  viewMode: ForecastViewMode,
  currentUserId: string,
  recurringCategoryIds: Set<string>,
  spendableAccountIds: Set<string>,
): number {
  const monthTotals = new Map<string, number>();

  for (const tx of historicalTransactions) {
    if ((tx.type || '').toLowerCase() !== 'expense') continue;
    if ((tx.status || 'posted').toLowerCase() === 'pending') continue;
    if (tx.linked_recurring_id) continue;
    if (tx.category_id && recurringCategoryIds.has(tx.category_id)) continue;

    if (viewMode === 'personal') {
      if (
        tx.user_id !== currentUserId &&
        !spendableAccountIds.has(tx.account_id)
      ) {
        continue;
      }
    } else if ((tx.scope || 'shared').toLowerCase() === 'private') {
      if (tx.user_id !== currentUserId) continue;
    }

    const amountMinor = Math.max(0, Math.round(Number(tx.amount_minor || 0)));
    if (amountMinor <= 0) continue;

    const monthKey = String(tx.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;
    monthTotals.set(monthKey, (monthTotals.get(monthKey) || 0) + amountMinor);
  }

  if (monthTotals.size === 0) return 0;
  let total = 0;
  for (const monthSum of monthTotals.values()) {
    total += monthSum;
  }
  return Math.round(total / monthTotals.size);
}

/**
 * Generates up to 4 evenly spaced dates inside [sliceStart, sliceEnd] ending on
 * sliceEnd, distributing totalMinor with exact integer remainder so sum === totalMinor.
 */
function distributeAmountAcrossSliceDates(
  totalMinor: number,
  sliceStart: string,
  sliceEnd: string,
): Array<{ date: string; amountMinor: number }> {
  if (totalMinor <= 0) return [];
  const start = parseUtcDate(sliceStart);
  const end = parseUtcDate(sliceEnd);
  if (!start || !end) return [{ date: sliceEnd, amountMinor: totalMinor }];

  const totalDays = Math.max(
    1,
    Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1,
  );
  const checkpointCount =
    totalDays >= 22 ? 4 : totalDays >= 14 ? 3 : totalDays >= 7 ? 2 : 1;

  const dates: string[] = [];
  for (let idx = 1; idx <= checkpointCount; idx += 1) {
    if (idx === checkpointCount) {
      dates.push(sliceEnd);
    } else {
      const offset = Math.max(
        0,
        Math.min(
          totalDays - 1,
          Math.floor((totalDays * idx) / checkpointCount) - 1,
        ),
      );
      dates.push(formatUtcDate(addUtcDays(start, offset)));
    }
  }

  const base = Math.floor(totalMinor / checkpointCount);
  const remainder = totalMinor - base * checkpointCount;

  return dates.map((date, idx) => ({
    date,
    amountMinor: idx === checkpointCount - 1 ? base + remainder : base,
  }));
}

/**
 * Deterministically projects daily & monthly cash flows, savings, debt balances,
 * net financial position, shortages, milestones, and inspectable derivations
 * over 1–36 months strictly in UTC integer pence (PRD Milestone 7.2, Rules F1–F11).
 */
export function calculateCashflowForecast(
  input: ForecastInput,
): ForecastResult {
  const startParsed = parseUtcDate(input.startDate);
  if (!startParsed) {
    throw new Error(`Invalid forecast startDate: ${input.startDate}`);
  }

  const monthsCount = Math.round(Number(input.months));
  if (
    !Number.isInteger(monthsCount) ||
    monthsCount < MIN_FORECAST_MONTHS ||
    monthsCount > MAX_FORECAST_MONTHS
  ) {
    throw new Error(
      `Forecast months must be an integer between ${MIN_FORECAST_MONTHS} and ${MAX_FORECAST_MONTHS}.`,
    );
  }

  const { viewMode, mode, currentUserId } = input;
  const baseAssumptions = DEFAULT_FORECAST_ASSUMPTIONS[mode];
  const override = input.assumptionsOverride;
  const assumptions: ForecastAssumptionProfile = {
    ...baseAssumptions,
    incomeMultiplierBps:
      override?.incomeMultiplierBps ?? baseAssumptions.incomeMultiplierBps,
    variableSpendingMultiplierBps:
      override?.variableSpendingMultiplierBps ??
      baseAssumptions.variableSpendingMultiplierBps,
    plannedSavingsMultiplierBps:
      override?.plannedSavingsMultiplierBps ??
      baseAssumptions.plannedSavingsMultiplierBps,
  };

  const minimumSafeBufferMinor = Math.max(
    0,
    Math.round(Number(input.minimumSafeBufferMinor || 0)),
  );
  const savingsContributionDay = Math.max(
    1,
    Math.min(28, Math.round(Number(input.savingsContributionDay || 28))),
  );

  // Build ordered UTC month windows
  const startYear = startParsed.getUTCFullYear();
  const startMonth = startParsed.getUTCMonth();
  const monthWindows: Array<{
    monthIndex: number;
    year: number;
    monthZeroBased: number;
    monthKey: string;
    calendarStart: string;
    sliceStart: string;
    sliceEnd: string;
    daysInMonth: number;
    daysInSlice: number;
    isPartialMonth: boolean;
  }> = [];

  for (let idx = 0; idx < monthsCount; idx += 1) {
    const ref = new Date(Date.UTC(startYear, startMonth + idx, 1));
    const y = ref.getUTCFullYear();
    const m = ref.getUTCMonth();
    const daysInMonth = getMaxDaysInUtcMonth(y, m);
    const calendarStart = formatUtcDate(new Date(Date.UTC(y, m, 1)));
    const sliceStart = idx === 0 ? input.startDate : calendarStart;
    const sliceEnd = formatUtcDate(new Date(Date.UTC(y, m, daysInMonth)));
    const sliceStartParsed = parseUtcDate(sliceStart)!;
    const sliceEndParsed = parseUtcDate(sliceEnd)!;
    const daysInSlice =
      Math.round(
        (sliceEndParsed.getTime() - sliceStartParsed.getTime()) / MS_PER_DAY,
      ) + 1;

    monthWindows.push({
      monthIndex: idx,
      year: y,
      monthZeroBased: m,
      monthKey: `${y}-${String(m + 1).padStart(2, '0')}`,
      calendarStart,
      sliceStart,
      sliceEnd,
      daysInMonth,
      daysInSlice,
      isPartialMonth: sliceStart > calendarStart,
    });
  }

  const horizonStart = monthWindows[0].sliceStart;
  const horizonEnd = monthWindows[monthWindows.length - 1].sliceEnd;

  // 1. Scope inputs strictly by Personal vs Household view (Rules F4 & F6)
  const scopedIncomeSources = input.incomeSources.filter((src) => {
    if (src.is_active === false) return false;
    if (viewMode === 'personal') return src.user_id === currentUserId;
    return src.user_id === currentUserId || src.is_household_visible === true;
  });

  const scopedRecurringBills = input.recurringBills.filter((bill) => {
    if (bill.is_active === false) return false;
    if (viewMode === 'personal') return bill.user_id === currentUserId;
    return bill.user_id === currentUserId || bill.is_shared === true;
  });

  const scopedPlannedEvents = (input.plannedEvents || []).filter((event) => {
    if (!isOpenPlannedStatus(event.status)) return false;
    if (event.due_date < horizonStart || event.due_date > horizonEnd) {
      return false;
    }
    if (viewMode === 'personal') return event.user_id === currentUserId;
    const scope = (event.scope || 'shared').toLowerCase();
    return event.user_id === currentUserId || scope !== 'private';
  });

  const scopedBudgets = (input.budgets || []).filter((budget) => {
    if (viewMode === 'personal') {
      return !budget.user_id || budget.user_id === currentUserId;
    }
    return (
      !budget.user_id ||
      budget.user_id === currentUserId ||
      budget.is_shared === true
    );
  });

  const scopedTemporaryPlans = (input.temporaryBudgetPlans || []).filter(
    (plan) => {
      if ((plan.status || '').toLowerCase() !== 'active') return false;
      if (plan.cycle_end < horizonStart || plan.cycle_start > horizonEnd) {
        return false;
      }
      if (viewMode === 'personal') return plan.user_id === currentUserId;
      return plan.user_id === currentUserId || plan.is_shared === true;
    },
  );

  const scopedGoals = (input.savingGoals || []).filter((goal) => {
    if (viewMode === 'personal') return goal.user_id === currentUserId;
    return goal.user_id === currentUserId || goal.is_shared === true;
  });

  const scopedActiveDebts = (input.debts || []).filter((debt) => {
    if ((debt.status || 'active').toLowerCase() !== 'active') return false;
    if (Math.round(Number(debt.outstanding_balance_minor || 0)) <= 0) {
      return false;
    }
    if (viewMode === 'personal') return debt.user_id === currentUserId;
    const scope = (debt.owner_scope || 'personal').toLowerCase();
    return debt.user_id === currentUserId || scope === 'household';
  });

  // 2. Starting balances snapshot (exact parity with Safe-to-Spend & Savings Resilience)
  const spendableSnapshot = computeAvailableSpendableCashMinor({
    viewMode,
    currentUserId,
    accounts: input.accounts,
    memberships: input.memberships,
    transactions: input.pendingTransactions || [],
  });

  const spendableAccountIds = new Set<string>();
  for (const acc of input.accounts) {
    if (!isAccountEligibleForSafeToSpend(acc)) continue;
    if (viewMode === 'personal') {
      const hasMembership = input.memberships.some(
        (m) => m.account_id === acc.id && m.user_id === currentUserId,
      );
      if (hasMembership || acc.user_id === currentUserId) {
        spendableAccountIds.add(acc.id);
      }
    } else {
      spendableAccountIds.add(acc.id);
    }
  }

  const startingSpendableBalanceMinor =
    spendableSnapshot.availableCashTodayMinor;
  const startingSavingsBalanceMinor = computeStartingSavingsMinor(
    viewMode,
    currentUserId,
    input.accounts,
    input.memberships,
    scopedGoals,
  );
  const startingDebtBalanceMinor = scopedActiveDebts.reduce((sum, d) => {
    if (d.start_date && d.start_date > horizonStart) return sum;
    return (
      sum + Math.max(0, Math.round(Number(d.outstanding_balance_minor || 0)))
    );
  }, 0);
  const startingNetFinancialPositionMinor =
    startingSpendableBalanceMinor +
    startingSavingsBalanceMinor -
    startingDebtBalanceMinor;

  // 3. Materialize income sources and recurring bills across [horizonStart, horizonEnd]
  const existingKeys = scopedPlannedEvents.map((e) => ({
    recurring_id: e.recurring_id ?? null,
    income_source_id: e.income_source_id ?? null,
    due_date: e.due_date,
  }));

  const materializedIncomes = materializeIncomeSourcesInRange(
    scopedIncomeSources,
    horizonStart,
    horizonEnd,
    existingKeys,
    horizonStart,
    input.extraHolidays,
  );

  const nonDailyRecurring = scopedRecurringBills.filter(
    (b) => (b.frequency || '').toLowerCase() !== 'daily',
  );
  const dailyRecurring = scopedRecurringBills.filter(
    (b) => (b.frequency || '').toLowerCase() === 'daily',
  );

  const materializedRecurring = materializeRecurringBillsInRange(
    nonDailyRecurring,
    horizonStart,
    horizonEnd,
    existingKeys,
    horizonStart,
  );

  // Materialize daily recurring bills cleanly beyond MAX_MATERIALIZED_OCCURRENCES
  const materializedDailyRecurring: Array<{
    date: string;
    title: string;
    direction: 'inflow' | 'outflow';
    amountMinor: number;
    categoryId: string | null;
  }> = [];

  if (dailyRecurring.length > 0) {
    const persistedDailyKeys = new Set(
      scopedPlannedEvents
        .filter((e) => e.recurring_id)
        .map((e) => `${e.recurring_id}:${e.due_date}`),
    );
    const horizonStartDate = parseUtcDate(horizonStart)!;
    const horizonEndDate = parseUtcDate(horizonEnd)!;
    const totalHorizonDays =
      Math.round(
        (horizonEndDate.getTime() - horizonStartDate.getTime()) / MS_PER_DAY,
      ) + 1;

    for (const bill of dailyRecurring) {
      const amountMinor = Math.max(
        0,
        Math.round(Number(bill.amount || 0) * 100),
      );
      if (amountMinor <= 0) continue;
      const firstRun = bill.next_run_date || horizonStart;
      const direction: 'inflow' | 'outflow' =
        bill.type === 'income' ? 'inflow' : 'outflow';
      const title =
        typeof bill.note === 'string' && bill.note.trim().length > 0
          ? bill.note.trim()
          : direction === 'inflow'
            ? 'Recurring Income'
            : 'Recurring Bill';

      for (let d = 0; d < totalHorizonDays; d += 1) {
        const iso = formatUtcDate(addUtcDays(horizonStartDate, d));
        if (iso < firstRun) continue;
        if (persistedDailyKeys.has(`${bill.id}:${iso}`)) continue;
        materializedDailyRecurring.push({
          date: iso,
          title,
          direction,
          amountMinor,
          categoryId: bill.category_id ?? null,
        });
      }
    }
  }

  // 4. Compute baseline non-overlapping monthly budgets (Rule F8)
  const recurringCategoryIds = new Set<string>();
  for (const bill of scopedRecurringBills) {
    if (bill.type === 'expense' && bill.category_id) {
      recurringCategoryIds.add(bill.category_id);
    }
  }

  const standardFixedBudgets: Array<{
    categoryId: string | null;
    label: string;
    amountMinor: number;
  }> = [];
  const standardVariableBudgets: Array<{
    categoryId: string | null;
    label: string;
    amountMinor: number;
  }> = [];

  for (const budget of scopedBudgets) {
    if (budget.category_id && recurringCategoryIds.has(budget.category_id)) {
      continue;
    }
    const amountMinor = Math.max(
      0,
      Math.round(Number(budget.amount || 0) * 100),
    );
    if (amountMinor <= 0) continue;

    const entry = {
      categoryId: budget.category_id ?? null,
      label: budget.category_name || 'Budgeted Spending',
      amountMinor,
    };

    if ((budget.expense_kind || 'variable').toLowerCase() === 'fixed') {
      standardFixedBudgets.push(entry);
    } else {
      standardVariableBudgets.push(entry);
    }
  }

  let variableBaselineSource: ForecastVariableBaselineSource = 'none';
  let baseMonthlyVariableMinor = standardVariableBudgets.reduce(
    (sum, b) => sum + b.amountMinor,
    0,
  );

  if (baseMonthlyVariableMinor > 0) {
    variableBaselineSource = 'budgets';
  } else if (
    input.historicalTransactions &&
    input.historicalTransactions.length > 0
  ) {
    baseMonthlyVariableMinor = computeHistoricalVariableMonthlyMinor(
      input.historicalTransactions,
      viewMode,
      currentUserId,
      recurringCategoryIds,
      spendableAccountIds,
    );
    if (baseMonthlyVariableMinor > 0) {
      variableBaselineSource = 'historical_average';
    }
  }

  const baseMonthlyFixedBudgetsMinor = standardFixedBudgets.reduce(
    (sum, b) => sum + b.amountMinor,
    0,
  );

  // 5. Initialize stateful debt & savings goal ledgers
  const debtStates: SimulatedDebtState[] = scopedActiveDebts.map((debt) => {
    const completionDateParsed = debt.expected_completion_date
      ? parseUtcDate(debt.expected_completion_date)
      : null;
    const defaultDay =
      debt.payment_day && debt.payment_day >= 1 && debt.payment_day <= 31
        ? debt.payment_day
        : completionDateParsed
          ? completionDateParsed.getUTCDate()
          : 28;

    return {
      debt,
      balanceMinor: Math.max(
        0,
        Math.round(Number(debt.outstanding_balance_minor || 0)),
      ),
      completed: false,
      paymentDay: defaultDay,
      startMonthKey: debt.start_date ? debt.start_date.slice(0, 7) : null,
      completionMonthKey: debt.expected_completion_date
        ? debt.expected_completion_date.slice(0, 7)
        : null,
      promoExpiryMonthKey: debt.promo_expiry_date
        ? debt.promo_expiry_date.slice(0, 7)
        : null,
      promoNoticeEmitted: false,
    };
  });

  const goalStates: SimulatedGoalState[] = scopedGoals.map((goal) => {
    const currentMinor = Math.max(
      0,
      Math.round(Number(goal.current_amount || 0) * 100),
    );
    const targetMinor = Math.max(
      0,
      Math.round(Number(goal.target_amount || 0) * 100),
    );
    return {
      goal,
      currentMinor,
      targetMinor,
      monthlyContributionMinor: Math.max(
        0,
        Math.round(Number(goal.monthly_contribution_minor || 0)),
      ),
      reachedTarget: targetMinor > 0 && currentMinor >= targetMinor,
    };
  });

  // Group dated events by monthKey for fast O(N) traversal
  const incomesByMonth = new Map<
    string,
    Array<{ date: string; title: string; amountMinor: number }>
  >();
  const fixedExpensesByMonth = new Map<
    string,
    Array<{ date: string; title: string; amountMinor: number }>
  >();
  const oneOffExpensesByMonth = new Map<
    string,
    Array<{ date: string; title: string; amountMinor: number }>
  >();

  const pushToMap = (
    map: Map<
      string,
      Array<{ date: string; title: string; amountMinor: number }>
    >,
    date: string,
    title: string,
    amountMinor: number,
  ) => {
    if (amountMinor <= 0) return;
    const key = date.slice(0, 7);
    const arr = map.get(key) || [];
    arr.push({ date, title, amountMinor });
    map.set(key, arr);
  };

  for (const inc of materializedIncomes) {
    pushToMap(incomesByMonth, inc.due_date, inc.title, inc.amount_minor);
  }

  for (const rec of materializedRecurring) {
    if (rec.direction === 'inflow') {
      pushToMap(incomesByMonth, rec.due_date, rec.title, rec.amount_minor);
    } else if (rec.direction === 'outflow') {
      pushToMap(
        fixedExpensesByMonth,
        rec.due_date,
        rec.title,
        rec.amount_minor,
      );
    }
  }

  for (const dailyRec of materializedDailyRecurring) {
    if (dailyRec.direction === 'inflow') {
      pushToMap(
        incomesByMonth,
        dailyRec.date,
        dailyRec.title,
        dailyRec.amountMinor,
      );
    } else {
      pushToMap(
        fixedExpensesByMonth,
        dailyRec.date,
        dailyRec.title,
        dailyRec.amountMinor,
      );
    }
  }

  const fixedEventTypes = new Set([
    'direct_debit',
    'standing_order',
    'bill',
    'credit_card_payment',
    'loan_repayment',
  ]);

  for (const event of scopedPlannedEvents) {
    // Debt events are simulated deterministically by the debt ledger so we never double-count
    if (event.debt_id) continue;
    const amountMinor = Math.max(
      0,
      Math.round(Number(event.amount_minor || 0)),
    );
    if (amountMinor <= 0) continue;

    if (event.direction === 'inflow') {
      pushToMap(incomesByMonth, event.due_date, event.title, amountMinor);
    } else if (event.direction === 'outflow') {
      if (fixedEventTypes.has(event.event_type) || event.recurring_id) {
        pushToMap(
          fixedExpensesByMonth,
          event.due_date,
          event.title,
          amountMinor,
        );
      } else {
        pushToMap(
          oneOffExpensesByMonth,
          event.due_date,
          event.title,
          amountMinor,
        );
      }
    }
  }

  // Group optional one-off scenario adjustments (Milestone 7.3 hook)
  const scenarioAdjustmentsByMonth = new Map<
    string,
    Array<{
      date: string;
      title: string;
      direction: 'inflow' | 'outflow';
      amountMinor: number;
    }>
  >();
  for (const adj of override?.oneOffCashflowAdjustments || []) {
    if (adj.date < horizonStart || adj.date > horizonEnd) continue;
    const key = adj.date.slice(0, 7);
    const list = scenarioAdjustmentsByMonth.get(key) || [];
    list.push({
      ...adj,
      amountMinor: Math.max(0, Math.round(adj.amountMinor)),
    });
    scenarioAdjustmentsByMonth.set(key, list);
  }

  // 6. Run month-by-month & day-by-day deterministic simulation
  let runningSpendableMinor = startingSpendableBalanceMinor;
  let runningSavingsMinor = startingSavingsBalanceMinor;
  let runningDebtMinor = startingDebtBalanceMinor;
  let previousDisposableAfterVariableMinor: number | null = null;

  let totalExpectedIncomeMinor = 0;
  let totalFixedCommitmentsMinor = 0;
  let totalVariableSpendingMinor = 0;
  let totalOneOffPlannedMinor = 0;
  let totalSavingsContributionsMinor = 0;
  let totalDebtPrincipalPaidMinor = 0;
  let totalDebtInterestPaidMinor = 0;

  let lowestProjectedBalanceMinor = startingSpendableBalanceMinor;
  let lowestProjectedBalanceDate = horizonStart;
  let hasInitializedGlobalLowest = false;
  let shortageMonthsCount = 0;
  let belowBufferMonthsCount = 0;
  let firstCashShortageDate: string | null = null;
  let firstBelowBufferDate: string | null = null;

  const allMilestones: ForecastMilestone[] = [];
  const cashShortages: ForecastCashShortageSummary[] = [];
  const monthPoints: ForecastMonthPoint[] = [];
  const allDailyPoints: ForecastDailyPoint[] = [];

  for (const win of monthWindows) {
    const openingSpendableMinor = runningSpendableMinor;
    const openingSavingsMinor = runningSavingsMinor;
    const openingDebtMinor = runningDebtMinor;

    const monthDailyEvents = new Map<string, ForecastDailyEvent[]>();
    const pushDailyEvent = (date: string, event: ForecastDailyEvent) => {
      if (event.amountMinor <= 0) return;
      const clampedDate = clampDateIntoRange(
        date,
        win.sliceStart,
        win.sliceEnd,
      );
      const bucket = monthDailyEvents.get(clampedDate) || [];
      bucket.push(event);
      monthDailyEvents.set(clampedDate, bucket);
    };

    const monthMilestones: ForecastMilestone[] = [];

    // Check if an active temporary budget plan covers this month (Rule F11)
    const activeTempPlan =
      scopedTemporaryPlans.find(
        (plan) =>
          plan.cycle_start <= win.sliceEnd && plan.cycle_end >= win.sliceStart,
      ) || null;
    const isTempPlanPrimaryMonth =
      activeTempPlan !== null &&
      activeTempPlan.cycle_start.slice(0, 7) === win.monthKey;

    // A. Expected Income
    const rawIncomes = incomesByMonth.get(win.monthKey) || [];
    let expectedIncomeMinor = 0;

    if (
      activeTempPlan &&
      isTempPlanPrimaryMonth &&
      activeTempPlan.expected_income_override_minor !== null &&
      activeTempPlan.expected_income_override_minor !== undefined
    ) {
      expectedIncomeMinor = applyBps(
        Math.max(
          0,
          Math.round(Number(activeTempPlan.expected_income_override_minor)),
        ),
        assumptions.incomeMultiplierBps,
      );
      pushDailyEvent(win.sliceStart, {
        title: `${activeTempPlan.name} expected income`,
        kind: 'income',
        direction: 'inflow',
        amountMinor: expectedIncomeMinor,
        amount: toMajor(expectedIncomeMinor),
      });
    } else {
      for (const inc of rawIncomes) {
        const scaled = applyBps(
          inc.amountMinor,
          assumptions.incomeMultiplierBps,
        );
        expectedIncomeMinor += scaled;
        pushDailyEvent(inc.date, {
          title: inc.title,
          kind: 'income',
          direction: 'inflow',
          amountMinor: scaled,
          amount: toMajor(scaled),
        });
      }
    }

    const monthOverride = override?.monthlyOverrides?.[win.monthKey];
    const combinedIncomeDelta =
      Math.round(override?.extraMonthlyIncomeMinor || 0) +
      Math.round(monthOverride?.incomeDeltaMinor || 0);

    if (combinedIncomeDelta !== 0) {
      if (combinedIncomeDelta > 0) {
        expectedIncomeMinor += combinedIncomeDelta;
        pushDailyEvent(win.sliceStart, {
          title: 'Scenario income adjustment',
          kind: 'scenario_adjustment',
          direction: 'inflow',
          amountMinor: combinedIncomeDelta,
          amount: toMajor(combinedIncomeDelta),
        });
      } else {
        const reduction = Math.min(
          expectedIncomeMinor,
          Math.abs(combinedIncomeDelta),
        );
        expectedIncomeMinor -= reduction;
        pushDailyEvent(win.sliceStart, {
          title: 'Scenario income reduction',
          kind: 'scenario_adjustment',
          direction: 'outflow',
          amountMinor: reduction,
          amount: toMajor(reduction),
        });
      }
    }

    // B. Fixed Expenses (recurring bills + fixed planned events + fixed non-overlapping budgets)
    let fixedExpensesMinor = 0;
    const rawFixedExpenses = fixedExpensesByMonth.get(win.monthKey) || [];

    if (
      activeTempPlan &&
      isTempPlanPrimaryMonth &&
      activeTempPlan.fixed_commitments_override_minor !== null &&
      activeTempPlan.fixed_commitments_override_minor !== undefined
    ) {
      fixedExpensesMinor = Math.max(
        0,
        Math.round(Number(activeTempPlan.fixed_commitments_override_minor)),
      );
      pushDailyEvent(win.sliceStart, {
        title: `${activeTempPlan.name} fixed commitments`,
        kind: 'fixed_expense',
        direction: 'outflow',
        amountMinor: fixedExpensesMinor,
        amount: toMajor(fixedExpensesMinor),
      });
    } else {
      for (const exp of rawFixedExpenses) {
        fixedExpensesMinor += exp.amountMinor;
        pushDailyEvent(exp.date, {
          title: exp.title,
          kind: 'fixed_expense',
          direction: 'outflow',
          amountMinor: exp.amountMinor,
          amount: toMajor(exp.amountMinor),
        });
      }

      if (baseMonthlyFixedBudgetsMinor > 0) {
        const fixedBudgetPortion = win.isPartialMonth
          ? Math.round(
              (baseMonthlyFixedBudgetsMinor * win.daysInSlice) /
                win.daysInMonth,
            )
          : baseMonthlyFixedBudgetsMinor;
        if (fixedBudgetPortion > 0) {
          fixedExpensesMinor += fixedBudgetPortion;
          pushDailyEvent(win.sliceEnd, {
            title: 'Fixed budgeted commitments',
            kind: 'fixed_expense',
            direction: 'outflow',
            amountMinor: fixedBudgetPortion,
            amount: toMajor(fixedBudgetPortion),
          });
        }
      }
    }

    const combinedFixedDelta =
      Math.round(override?.extraMonthlyFixedExpenseMinor || 0) +
      Math.round(monthOverride?.fixedExpenseDeltaMinor || 0);
    if (combinedFixedDelta > 0) {
      fixedExpensesMinor += combinedFixedDelta;
      pushDailyEvent(buildClampedUtcDate(win.year, win.monthZeroBased, 15), {
        title: 'Scenario fixed commitment',
        kind: 'scenario_adjustment',
        direction: 'outflow',
        amountMinor: combinedFixedDelta,
        amount: toMajor(combinedFixedDelta),
      });
    } else if (combinedFixedDelta < 0) {
      const savedFixed = Math.min(
        fixedExpensesMinor,
        Math.abs(combinedFixedDelta),
      );
      fixedExpensesMinor -= savedFixed;
      pushDailyEvent(buildClampedUtcDate(win.year, win.monthZeroBased, 15), {
        title: 'Scenario fixed cost saving',
        kind: 'scenario_adjustment',
        direction: 'inflow',
        amountMinor: savedFixed,
        amount: toMajor(savedFixed),
      });
    }

    // C. Debt Repayments, Promo Cliffs & Automatic Fixed-Term Completion (Rule F10)
    let debtRepaymentsMinor = 0;
    let debtPrincipalPaidMinor = 0;
    let debtInterestPaidMinor = 0;

    for (const state of debtStates) {
      if (state.completed || state.balanceMinor <= 0) continue;
      if (state.startMonthKey && win.monthKey < state.startMonthKey) continue;

      const isFixedTerm =
        (state.debt.repayment_structure || '').toLowerCase() === 'fixed_term';

      // Automatically stop fixed-term loan repayments after completion month
      if (
        isFixedTerm &&
        state.completionMonthKey &&
        win.monthKey > state.completionMonthKey
      ) {
        state.balanceMinor = 0;
        state.completed = true;
        continue;
      }

      const dueDate = buildClampedUtcDate(
        win.year,
        win.monthZeroBased,
        state.paymentDay,
      );

      // Emit 0% promo expiry milestone when entering promo_expiry_date month
      if (
        state.promoExpiryMonthKey === win.monthKey &&
        !state.promoNoticeEmitted &&
        state.debt.promo_expiry_date
      ) {
        state.promoNoticeEmitted = true;
        const standardAprBps = Math.max(
          0,
          Math.round(Number(state.debt.apr_bps || 0)),
        );
        monthMilestones.push({
          type: 'promo_expiry',
          date: state.debt.promo_expiry_date,
          month: win.monthKey,
          title: `${state.debt.creditor} promotional rate ends`,
          detail: `Projected balance £${toMajor(state.balanceMinor).toFixed(2)} moves to ${(standardAprBps / 100).toFixed(2)}% standard APR.`,
          entityId: state.debt.id,
          amountMinor: state.balanceMinor,
          amount: toMajor(state.balanceMinor),
          standardAprBps,
        });
      }

      // Skip payment cash outflow if payment day already passed before startDate in partial Month 0
      if (dueDate < win.sliceStart) {
        if (
          isFixedTerm &&
          state.completionMonthKey &&
          win.monthKey >= state.completionMonthKey
        ) {
          state.balanceMinor = 0;
          state.completed = true;
        }
        continue;
      }

      const promoActive = Boolean(
        state.debt.promo_expiry_date && dueDate <= state.debt.promo_expiry_date,
      );
      const activeAprBps = promoActive
        ? Math.max(0, Math.round(Number(state.debt.promo_apr_bps ?? 0)))
        : Math.max(0, Math.round(Number(state.debt.apr_bps || 0)));

      const monthlyInterestMinor =
        activeAprBps > 0
          ? Math.round((state.balanceMinor * activeAprBps) / 120000)
          : 0;

      const agreedPayment = Math.max(
        0,
        Math.round(Number(state.debt.agreed_monthly_payment_minor || 0)),
      );
      const minPayment = Math.max(
        0,
        Math.round(Number(state.debt.min_monthly_payment_minor || 0)),
      );
      const scheduledPaymentMinor =
        agreedPayment > 0 ? agreedPayment : minPayment;

      const isFinalFixedTermMonth =
        isFixedTerm &&
        state.completionMonthKey !== null &&
        win.monthKey === state.completionMonthKey;

      let actualPaymentMinor = 0;
      let interestPaidMinor = 0;
      let principalPaidMinor = 0;

      if (isFinalFixedTermMonth) {
        // Contractual final instalment of fixed-term debt
        const totalRemaining = state.balanceMinor + monthlyInterestMinor;
        actualPaymentMinor =
          scheduledPaymentMinor > 0
            ? activeAprBps === 0 && totalRemaining < scheduledPaymentMinor
              ? totalRemaining
              : scheduledPaymentMinor
            : totalRemaining;
        interestPaidMinor = Math.min(actualPaymentMinor, monthlyInterestMinor);
        principalPaidMinor = Math.max(
          0,
          actualPaymentMinor - interestPaidMinor,
        );
        state.balanceMinor = 0;
        state.completed = true;
      } else {
        const totalDue = state.balanceMinor + monthlyInterestMinor;
        actualPaymentMinor =
          scheduledPaymentMinor > 0
            ? Math.min(totalDue, scheduledPaymentMinor)
            : 0;
        interestPaidMinor = Math.min(actualPaymentMinor, monthlyInterestMinor);
        principalPaidMinor = Math.max(
          0,
          actualPaymentMinor - interestPaidMinor,
        );
        state.balanceMinor = Math.max(
          0,
          state.balanceMinor + monthlyInterestMinor - actualPaymentMinor,
        );
        if (state.balanceMinor === 0) {
          state.completed = true;
        }
      }

      if (actualPaymentMinor > 0) {
        debtRepaymentsMinor += actualPaymentMinor;
        debtPrincipalPaidMinor += principalPaidMinor;
        debtInterestPaidMinor += interestPaidMinor;
        pushDailyEvent(dueDate, {
          title: `${state.debt.creditor} repayment`,
          kind: 'debt_repayment',
          direction: 'outflow',
          amountMinor: actualPaymentMinor,
          amount: toMajor(actualPaymentMinor),
        });
      }

      if (state.completed) {
        const recoveredMinor =
          scheduledPaymentMinor > 0
            ? scheduledPaymentMinor
            : actualPaymentMinor;
        const completionDate =
          isFinalFixedTermMonth && state.debt.expected_completion_date
            ? state.debt.expected_completion_date
            : dueDate;
        monthMilestones.push({
          type: 'loan_completion',
          date: completionDate,
          month: win.monthKey,
          title: `${state.debt.creditor} paid off`,
          detail: `Final payment complete. Monthly disposable income increases by £${toMajor(recoveredMinor).toFixed(2)} starting next month.`,
          entityId: state.debt.id,
          amountMinor: actualPaymentMinor,
          amount: toMajor(actualPaymentMinor),
          monthlyDisposableRecoveredMinor: recoveredMinor,
          monthlyDisposableRecovered: toMajor(recoveredMinor),
        });
      }
    }

    const closingDebtMinor = debtStates.reduce((sum, state) => {
      if (state.startMonthKey && win.monthKey < state.startMonthKey) return sum;
      return sum + state.balanceMinor;
    }, 0);

    // D. Variable Spending Baseline & Non-Destructive Temporary Budget Overrides (Rule F11)
    let monthRawVariableMinor = 0;
    let tempPlanOneOffItemsMinor = 0;
    const tempPlanOneOffEvents: Array<{
      date: string;
      title: string;
      amountMinor: number;
    }> = [];

    if (activeTempPlan) {
      const replacedCategoryIds = new Set<string>();
      for (const item of activeTempPlan.items || []) {
        const itemMonthMatches = item.planned_date
          ? item.planned_date.slice(0, 7) === win.monthKey
          : isTempPlanPrimaryMonth;
        if (!itemMonthMatches) continue;

        const itemMinor = Math.max(
          0,
          Math.round(Number(item.planned_amount_minor || 0)),
        );
        if (itemMinor <= 0) continue;

        if (item.replaces_standard_category) {
          if (item.category_id) replacedCategoryIds.add(item.category_id);
          monthRawVariableMinor += itemMinor;
        } else {
          tempPlanOneOffItemsMinor += itemMinor;
          tempPlanOneOffEvents.push({
            date: item.planned_date || win.sliceStart,
            title: `${activeTempPlan.name}: ${item.label}`,
            amountMinor: itemMinor,
          });
        }
      }

      // Add remaining non-replaced standard variable budgets
      for (const budget of standardVariableBudgets) {
        if (budget.categoryId && replacedCategoryIds.has(budget.categoryId)) {
          continue;
        }
        monthRawVariableMinor += budget.amountMinor;
      }
    } else {
      monthRawVariableMinor = baseMonthlyVariableMinor;
    }

    if (win.isPartialMonth && !activeTempPlan) {
      monthRawVariableMinor = Math.round(
        (monthRawVariableMinor * win.daysInSlice) / win.daysInMonth,
      );
    }

    let variableSpendingMinor = applyBps(
      monthRawVariableMinor,
      assumptions.variableSpendingMultiplierBps,
    );
    const combinedVariableDelta =
      Math.round(override?.extraMonthlyVariableExpenseMinor || 0) +
      Math.round(monthOverride?.variableExpenseDeltaMinor || 0);
    if (combinedVariableDelta !== 0) {
      variableSpendingMinor = Math.max(
        0,
        variableSpendingMinor + combinedVariableDelta,
      );
    }

    for (const slice of distributeAmountAcrossSliceDates(
      variableSpendingMinor,
      win.sliceStart,
      win.sliceEnd,
    )) {
      pushDailyEvent(slice.date, {
        title:
          mode === 'expected'
            ? 'Variable spending baseline'
            : `Variable spending (${mode})`,
        kind: 'variable_baseline',
        direction: 'outflow',
        amountMinor: slice.amountMinor,
        amount: toMajor(slice.amountMinor),
      });
    }

    // E. One-Off Planned Expenses & Scenario One-Off Adjustments
    let oneOffPlannedExpensesMinor = tempPlanOneOffItemsMinor;
    for (const itemEvent of tempPlanOneOffEvents) {
      pushDailyEvent(itemEvent.date, {
        title: itemEvent.title,
        kind: 'one_off_planned',
        direction: 'outflow',
        amountMinor: itemEvent.amountMinor,
        amount: toMajor(itemEvent.amountMinor),
      });
    }

    const rawOneOffs = oneOffExpensesByMonth.get(win.monthKey) || [];
    for (const oneOff of rawOneOffs) {
      oneOffPlannedExpensesMinor += oneOff.amountMinor;
      pushDailyEvent(oneOff.date, {
        title: oneOff.title,
        kind: 'one_off_planned',
        direction: 'outflow',
        amountMinor: oneOff.amountMinor,
        amount: toMajor(oneOff.amountMinor),
      });
    }

    const scenarioAdjustments =
      scenarioAdjustmentsByMonth.get(win.monthKey) || [];
    for (const adj of scenarioAdjustments) {
      if (adj.direction === 'inflow') {
        expectedIncomeMinor += adj.amountMinor;
        pushDailyEvent(adj.date, {
          title: adj.title,
          kind: 'scenario_adjustment',
          direction: 'inflow',
          amountMinor: adj.amountMinor,
          amount: toMajor(adj.amountMinor),
        });
      } else {
        oneOffPlannedExpensesMinor += adj.amountMinor;
        pushDailyEvent(adj.date, {
          title: adj.title,
          kind: 'scenario_adjustment',
          direction: 'outflow',
          amountMinor: adj.amountMinor,
          amount: toMajor(adj.amountMinor),
        });
      }
    }

    // F. Planned Savings Contributions (Internal transfer: Spendable -> Savings, Rule F5)
    const savingsDate = buildClampedUtcDate(
      win.year,
      win.monthZeroBased,
      savingsContributionDay,
    );
    let savingsContributionsMinor = 0;

    if (savingsDate >= win.sliceStart) {
      if (activeTempPlan && isTempPlanPrimaryMonth) {
        savingsContributionsMinor = applyBps(
          Math.max(
            0,
            Math.round(Number(activeTempPlan.savings_contribution_minor || 0)),
          ),
          assumptions.plannedSavingsMultiplierBps,
        );
      } else {
        for (const goalState of goalStates) {
          if (goalState.monthlyContributionMinor <= 0) continue;
          const contribution = applyBps(
            goalState.monthlyContributionMinor,
            assumptions.plannedSavingsMultiplierBps,
          );
          savingsContributionsMinor += contribution;
          goalState.currentMinor += contribution;
          if (
            !goalState.reachedTarget &&
            goalState.targetMinor > 0 &&
            goalState.currentMinor >= goalState.targetMinor
          ) {
            goalState.reachedTarget = true;
            monthMilestones.push({
              type: 'savings_goal_reached',
              date: savingsDate,
              month: win.monthKey,
              title: `${goalState.goal.name} target reached`,
              detail: `Projected savings goal reaches £${toMajor(goalState.targetMinor).toFixed(2)}.`,
              entityId: goalState.goal.id,
              amountMinor: goalState.targetMinor,
              amount: toMajor(goalState.targetMinor),
            });
          }
        }
      }

      const combinedSavingsDelta =
        Math.round(override?.extraMonthlySavingsMinor || 0) +
        Math.round(monthOverride?.savingsDeltaMinor || 0);
      if (combinedSavingsDelta !== 0) {
        savingsContributionsMinor = Math.max(
          0,
          savingsContributionsMinor + combinedSavingsDelta,
        );
      }

      if (savingsContributionsMinor > 0) {
        pushDailyEvent(savingsDate, {
          title: 'Planned savings contribution',
          kind: 'savings_contribution',
          direction: 'outflow',
          amountMinor: savingsContributionsMinor,
          amount: toMajor(savingsContributionsMinor),
        });
      }
    }

    // G. Run exact daily cash-flow projection across [win.sliceStart, win.sliceEnd]
    let dayRunningMinor = openingSpendableMinor;
    let monthLowestDailyMinor = openingSpendableMinor;
    let monthLowestDailyDate = win.sliceStart;
    let hasInitializedMonthLowest = false;

    const sliceStartParsed = parseUtcDate(win.sliceStart)!;
    for (let dayOffset = 0; dayOffset < win.daysInSlice; dayOffset += 1) {
      const dateStr = formatUtcDate(addUtcDays(sliceStartParsed, dayOffset));
      const events = monthDailyEvents.get(dateStr) || [];
      const dayOpeningMinor = dayRunningMinor;
      let inflowMinor = 0;
      let outflowMinor = 0;

      for (const evt of events) {
        if (evt.direction === 'inflow') inflowMinor += evt.amountMinor;
        else outflowMinor += evt.amountMinor;
      }

      const netChangeMinor = inflowMinor - outflowMinor;
      const dayClosingMinor = dayOpeningMinor + netChangeMinor;
      dayRunningMinor = dayClosingMinor;

      const isNegative = dayClosingMinor < 0;
      const belowSafeBuffer = dayClosingMinor < minimumSafeBufferMinor;

      if (
        !hasInitializedMonthLowest ||
        dayClosingMinor < monthLowestDailyMinor
      ) {
        monthLowestDailyMinor = dayClosingMinor;
        monthLowestDailyDate = dateStr;
        hasInitializedMonthLowest = true;
      }

      if (
        !hasInitializedGlobalLowest ||
        dayClosingMinor < lowestProjectedBalanceMinor
      ) {
        lowestProjectedBalanceMinor = dayClosingMinor;
        lowestProjectedBalanceDate = dateStr;
        hasInitializedGlobalLowest = true;
      }

      if (isNegative && !firstCashShortageDate) {
        firstCashShortageDate = dateStr;
      }
      if (belowSafeBuffer && !firstBelowBufferDate) {
        firstBelowBufferDate = dateStr;
      }

      if (input.includeDaily) {
        allDailyPoints.push({
          date: dateStr,
          month: win.monthKey,
          openingSpendableBalanceMinor: dayOpeningMinor,
          openingSpendableBalance: toMajor(dayOpeningMinor),
          inflowMinor,
          inflow: toMajor(inflowMinor),
          outflowMinor,
          outflow: toMajor(outflowMinor),
          netChangeMinor,
          netChange: toMajor(netChangeMinor),
          closingSpendableBalanceMinor: dayClosingMinor,
          closingSpendableBalance: toMajor(dayClosingMinor),
          belowSafeBuffer,
          isNegative,
          events,
        });
      }
    }

    // H. Compute exact monthly aggregates & verify 0p drift with daily stream
    const totalFixedCommitmentsMonthMinor =
      fixedExpensesMinor + debtRepaymentsMinor;
    const disposableBeforeVariableMinor =
      expectedIncomeMinor - totalFixedCommitmentsMonthMinor;
    const disposableAfterVariableMinor =
      disposableBeforeVariableMinor -
      variableSpendingMinor -
      oneOffPlannedExpensesMinor;
    const disposableAfterSavingsMinor =
      disposableAfterVariableMinor - savingsContributionsMinor;

    const netCashflowMinor = disposableAfterSavingsMinor;
    const directSavingsDeltaMinor = Math.round(
      monthOverride?.savingsDirectDeltaMinor || 0,
    );
    const closingSpendableMinor = openingSpendableMinor + netCashflowMinor;
    const closingSavingsMinor = Math.max(
      0,
      openingSavingsMinor + savingsContributionsMinor + directSavingsDeltaMinor,
    );
    const netFinancialPositionMinor =
      closingSpendableMinor + closingSavingsMinor - closingDebtMinor;

    const disposableIncomeDeltaFromPriorMonthMinor =
      previousDisposableAfterVariableMinor === null
        ? null
        : disposableAfterVariableMinor - previousDisposableAfterVariableMinor;
    previousDisposableAfterVariableMinor = disposableAfterVariableMinor;

    const effectiveMinBalanceMinor = Math.min(
      closingSpendableMinor,
      monthLowestDailyMinor,
    );
    const hasCashShortage = effectiveMinBalanceMinor < 0;
    const belowSafeBuffer = effectiveMinBalanceMinor < minimumSafeBufferMinor;
    const cashShortageAmountMinor = hasCashShortage
      ? Math.abs(effectiveMinBalanceMinor)
      : 0;

    if (hasCashShortage) {
      shortageMonthsCount += 1;
      cashShortages.push({
        month: win.monthKey,
        date: monthLowestDailyDate,
        projectedBalanceMinor: effectiveMinBalanceMinor,
        projectedBalance: toMajor(effectiveMinBalanceMinor),
        shortfallMinor: cashShortageAmountMinor,
        shortfall: toMajor(cashShortageAmountMinor),
      });
      monthMilestones.push({
        type: 'cash_shortage',
        date: monthLowestDailyDate,
        month: win.monthKey,
        title: `Projected cash shortage in ${win.monthKey}`,
        detail: `Projected liquid balance dips to -£${toMajor(cashShortageAmountMinor).toFixed(2)} on ${monthLowestDailyDate}.`,
        entityId: null,
        amountMinor: cashShortageAmountMinor,
        amount: toMajor(cashShortageAmountMinor),
      });
    }

    if (belowSafeBuffer) {
      belowBufferMonthsCount += 1;
      if (!hasCashShortage && minimumSafeBufferMinor > 0) {
        const bufferGapMinor =
          minimumSafeBufferMinor - effectiveMinBalanceMinor;
        monthMilestones.push({
          type: 'below_buffer',
          date: monthLowestDailyDate,
          month: win.monthKey,
          title: `Projected balance below safe buffer in ${win.monthKey}`,
          detail: `Projected balance (£${toMajor(effectiveMinBalanceMinor).toFixed(2)}) sits £${toMajor(bufferGapMinor).toFixed(2)} below your £${toMajor(minimumSafeBufferMinor).toFixed(2)} buffer.`,
          entityId: null,
          amountMinor: bufferGapMinor,
          amount: toMajor(bufferGapMinor),
        });
      }
    }

    // Build inspectable per-month derivation ledger
    const derivation: ForecastDerivationLine[] = [
      {
        key: 'opening_spendable',
        label: 'Opening Spendable Cash',
        category: 'opening',
        amountMinor: openingSpendableMinor,
        amount: toMajor(openingSpendableMinor),
        sign: '=',
      },
      {
        key: 'expected_income',
        label: 'Expected Income',
        category: 'income',
        amountMinor: expectedIncomeMinor,
        amount: toMajor(expectedIncomeMinor),
        sign: '+',
      },
      {
        key: 'fixed_expenses',
        label: 'Recurring & Fixed Bills',
        category: 'fixed_expense',
        amountMinor: fixedExpensesMinor,
        amount: toMajor(fixedExpensesMinor),
        sign: '-',
      },
      {
        key: 'debt_repayments',
        label: 'Scheduled Debt Repayments',
        category: 'debt',
        amountMinor: debtRepaymentsMinor,
        amount: toMajor(debtRepaymentsMinor),
        sign: '-',
        detail: `Principal £${toMajor(debtPrincipalPaidMinor).toFixed(2)}, Interest £${toMajor(debtInterestPaidMinor).toFixed(2)}`,
      },
      {
        key: 'disposable_before_variable',
        label: 'Disposable After Fixed Commitments',
        category: 'summary',
        amountMinor: disposableBeforeVariableMinor,
        amount: toMajor(disposableBeforeVariableMinor),
        sign: '=',
      },
      {
        key: 'variable_spending',
        label: `Variable Spending Baseline (${mode})`,
        category: 'variable',
        amountMinor: variableSpendingMinor,
        amount: toMajor(variableSpendingMinor),
        sign: '-',
        detail: `${(assumptions.variableSpendingMultiplierBps / 100).toFixed(0)}% of baseline (${variableBaselineSource})`,
      },
      {
        key: 'one_off_planned',
        label: 'Planned One-Off & Event Outflows',
        category: 'one_off',
        amountMinor: oneOffPlannedExpensesMinor,
        amount: toMajor(oneOffPlannedExpensesMinor),
        sign: '-',
      },
      {
        key: 'disposable_after_variable',
        label: 'Monthly Disposable Income',
        category: 'summary',
        amountMinor: disposableAfterVariableMinor,
        amount: toMajor(disposableAfterVariableMinor),
        sign: '=',
      },
      {
        key: 'savings_contributions',
        label: 'Planned Savings Contributions',
        category: 'savings',
        amountMinor: savingsContributionsMinor,
        amount: toMajor(savingsContributionsMinor),
        sign: '-',
        detail:
          'Internal transfer to savings (preserves net financial position)',
      },
      {
        key: 'closing_spendable',
        label: 'Closing Spendable Cash',
        category: 'summary',
        amountMinor: closingSpendableMinor,
        amount: toMajor(closingSpendableMinor),
        sign: '=',
      },
    ];

    allMilestones.push(...monthMilestones);

    monthPoints.push({
      month: win.monthKey,
      monthIndex: win.monthIndex,
      startDate: win.sliceStart,
      endDate: win.sliceEnd,
      isPartialMonth: win.isPartialMonth,
      temporaryBudgetPlanApplied: activeTempPlan ? activeTempPlan.name : null,
      openingSpendableBalanceMinor: openingSpendableMinor,
      openingSpendableBalance: toMajor(openingSpendableMinor),
      closingSpendableBalanceMinor: closingSpendableMinor,
      closingSpendableBalance: toMajor(closingSpendableMinor),
      openingSavingsBalanceMinor: openingSavingsMinor,
      openingSavingsBalance: toMajor(openingSavingsMinor),
      closingSavingsBalanceMinor: closingSavingsMinor,
      closingSavingsBalance: toMajor(closingSavingsMinor),
      openingDebtBalanceMinor: openingDebtMinor,
      openingDebtBalance: toMajor(openingDebtMinor),
      closingDebtBalanceMinor: closingDebtMinor,
      closingDebtBalance: toMajor(closingDebtMinor),
      netFinancialPositionMinor,
      netFinancialPosition: toMajor(netFinancialPositionMinor),
      expectedIncomeMinor,
      expectedIncome: toMajor(expectedIncomeMinor),
      fixedExpensesMinor,
      fixedExpenses: toMajor(fixedExpensesMinor),
      debtRepaymentsMinor,
      debtRepayments: toMajor(debtRepaymentsMinor),
      debtPrincipalPaidMinor,
      debtPrincipalPaid: toMajor(debtPrincipalPaidMinor),
      debtInterestPaidMinor,
      debtInterestPaid: toMajor(debtInterestPaidMinor),
      totalFixedCommitmentsMinor: totalFixedCommitmentsMonthMinor,
      totalFixedCommitments: toMajor(totalFixedCommitmentsMonthMinor),
      variableSpendingMinor,
      variableSpending: toMajor(variableSpendingMinor),
      oneOffPlannedExpensesMinor,
      oneOffPlannedExpenses: toMajor(oneOffPlannedExpensesMinor),
      savingsContributionsMinor,
      savingsContributions: toMajor(savingsContributionsMinor),
      disposableBeforeVariableMinor,
      disposableBeforeVariable: toMajor(disposableBeforeVariableMinor),
      disposableAfterVariableMinor,
      disposableAfterVariable: toMajor(disposableAfterVariableMinor),
      disposableAfterSavingsMinor,
      disposableAfterSavings: toMajor(disposableAfterSavingsMinor),
      monthlyDisposableIncomeMinor: disposableAfterVariableMinor,
      monthlyDisposableIncome: toMajor(disposableAfterVariableMinor),
      disposableIncomeDeltaFromPriorMonthMinor,
      disposableIncomeDeltaFromPriorMonth:
        disposableIncomeDeltaFromPriorMonthMinor === null
          ? null
          : toMajor(disposableIncomeDeltaFromPriorMonthMinor),
      netCashflowMinor,
      netCashflow: toMajor(netCashflowMinor),
      lowestDailyBalanceMinor: monthLowestDailyMinor,
      lowestDailyBalance: toMajor(monthLowestDailyMinor),
      lowestDailyBalanceDate: monthLowestDailyDate,
      hasCashShortage,
      belowSafeBuffer,
      cashShortageAmountMinor,
      cashShortageAmount: toMajor(cashShortageAmountMinor),
      milestones: monthMilestones,
      derivation,
    });

    runningSpendableMinor = closingSpendableMinor;
    runningSavingsMinor = closingSavingsMinor;
    runningDebtMinor = closingDebtMinor;

    totalExpectedIncomeMinor += expectedIncomeMinor;
    totalFixedCommitmentsMinor += totalFixedCommitmentsMonthMinor;
    totalVariableSpendingMinor += variableSpendingMinor;
    totalOneOffPlannedMinor += oneOffPlannedExpensesMinor;
    totalSavingsContributionsMinor += savingsContributionsMinor;
    totalDebtPrincipalPaidMinor += debtPrincipalPaidMinor;
    totalDebtInterestPaidMinor += debtInterestPaidMinor;
  }

  const endingNetFinancialPositionMinor =
    runningSpendableMinor + runningSavingsMinor - runningDebtMinor;

  const trimmedDaily = input.includeDaily
    ? typeof input.dailyDaysLimit === 'number' && input.dailyDaysLimit > 0
      ? allDailyPoints.slice(0, input.dailyDaysLimit)
      : allDailyPoints
    : undefined;

  return {
    viewMode,
    mode,
    startDate: horizonStart,
    endDate: horizonEnd,
    monthsCount,
    minimumSafeBufferMinor,
    minimumSafeBuffer: toMajor(minimumSafeBufferMinor),
    assumptions: {
      ...assumptions,
      variableBaselineSource,
      monthlyVariableBaselineMinor: baseMonthlyVariableMinor,
      monthlyVariableBaseline: toMajor(baseMonthlyVariableMinor),
      proratedFirstMonth: monthWindows[0].isPartialMonth,
    },
    startingSnapshot: {
      spendableBalanceMinor: startingSpendableBalanceMinor,
      spendableBalance: toMajor(startingSpendableBalanceMinor),
      savingsBalanceMinor: startingSavingsBalanceMinor,
      savingsBalance: toMajor(startingSavingsBalanceMinor),
      debtBalanceMinor: startingDebtBalanceMinor,
      debtBalance: toMajor(startingDebtBalanceMinor),
      netFinancialPositionMinor: startingNetFinancialPositionMinor,
      netFinancialPosition: toMajor(startingNetFinancialPositionMinor),
    },
    endingSnapshot: {
      spendableBalanceMinor: runningSpendableMinor,
      spendableBalance: toMajor(runningSpendableMinor),
      savingsBalanceMinor: runningSavingsMinor,
      savingsBalance: toMajor(runningSavingsMinor),
      debtBalanceMinor: runningDebtMinor,
      debtBalance: toMajor(runningDebtMinor),
      netFinancialPositionMinor: endingNetFinancialPositionMinor,
      netFinancialPosition: toMajor(endingNetFinancialPositionMinor),
    },
    summary: {
      totalExpectedIncomeMinor,
      totalExpectedIncome: toMajor(totalExpectedIncomeMinor),
      totalFixedCommitmentsMinor,
      totalFixedCommitments: toMajor(totalFixedCommitmentsMinor),
      totalVariableSpendingMinor,
      totalVariableSpending: toMajor(totalVariableSpendingMinor),
      totalOneOffPlannedMinor,
      totalOneOffPlanned: toMajor(totalOneOffPlannedMinor),
      totalSavingsContributionsMinor,
      totalSavingsContributions: toMajor(totalSavingsContributionsMinor),
      totalDebtPrincipalPaidMinor,
      totalDebtPrincipalPaid: toMajor(totalDebtPrincipalPaidMinor),
      totalDebtInterestPaidMinor,
      totalDebtInterestPaid: toMajor(totalDebtInterestPaidMinor),
      lowestProjectedBalanceMinor,
      lowestProjectedBalance: toMajor(lowestProjectedBalanceMinor),
      lowestProjectedBalanceDate,
      shortageMonthsCount,
      belowBufferMonthsCount,
      firstCashShortageDate,
      firstBelowBufferDate,
    },
    cashShortages,
    milestones: allMilestones,
    months: monthPoints,
    ...(trimmedDaily !== undefined ? { daily: trimmedDaily } : {}),
  };
}
