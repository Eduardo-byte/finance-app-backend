import {
  isAccountEligibleForSafeToSpend,
  normalizeRecurringToMonthlyMinor,
} from '../accounts/account-eligibility.util';
import {
  calculateDebtPortfolioSummary,
  DebtCalculationInput,
} from '../debts/debt-calculations.util';
import {
  computeAvailableSpendableCashMinor,
  SafeToSpendAccountInput,
  SafeToSpendMembershipInput,
  SafeToSpendTransactionInput,
} from '../dashboard/safe-to-spend.util';
import {
  calculateSavingsResilience,
  ResilienceBudgetInput,
  ResilienceContributionInput,
  ResilienceRecurringInput,
  ResilienceSavingGoalInput,
} from '../savings/savings-resilience.util';
import { normalizeUkMerchantName } from '../statement-parsers';

export type AnalyticsFilterMode = 'my_share' | 'household' | 'combined';
export type AnalyticsCycleMode = 'calendar' | 'payday';
export type AnalyticsInsightSeverity = 'info' | 'notice' | 'action_needed';
export type AnalyticsInsightKind =
  | 'pre_payday_low_balance'
  | 'overdraft_usage'
  | 'repeated_emergency_withdrawal'
  | 'rising_recurring_commitments'
  | 'upcoming_promo_expiry'
  | 'category_spike'
  | 'savings_shortfall_risk';

export const VALID_ANALYTICS_FILTERS = new Set<string>([
  'my_share',
  'household',
  'combined',
]);

export const VALID_ANALYTICS_CYCLE_MODES = new Set<string>([
  'calendar',
  'payday',
]);

export interface AnalyticsTransactionInput {
  id: string;
  user_id: string;
  account_id?: string | null;
  transfer_to_account_id?: string | null;
  linked_recurring_id?: string | null;
  amount_minor: number;
  type: 'income' | 'expense' | 'refund' | 'transfer' | 'settlement';
  expense_nature?: string | null;
  category_id: string | null;
  date?: string;
  note?: string | null;
  merchant_normalized?: string | null;
  status?: string | null;
  categories?: {
    name: string;
    icon?: string;
  } | null;
}

export interface AnalyticsAllocationInput {
  transaction_id: string;
  user_id: string;
  amount_minor: number;
}

export interface AnalyticsDebtPaymentInput {
  id: string;
  debt_id: string;
  user_id: string;
  payment_date: string;
  total_minor: number | string;
}

export interface AnalyticsV2Input {
  currentUserId: string;
  filter: AnalyticsFilterMode;
  cycleMode: AnalyticsCycleMode;
  periodStartDate: string; // inclusive YYYY-MM-DD
  periodEndDate: string; // exclusive YYYY-MM-DD
  todayDate: string;
  daysUntilPayday?: number | null;
  minimumSafeBufferMinor?: number;
  currentTransactions: AnalyticsTransactionInput[];
  currentAllocations: AnalyticsAllocationInput[];
  historicalTransactions?: AnalyticsTransactionInput[];
  historicalAllocations?: AnalyticsAllocationInput[];
  accounts?: SafeToSpendAccountInput[];
  memberships?: SafeToSpendMembershipInput[];
  debts?: DebtCalculationInput[];
  debtPayments?: AnalyticsDebtPaymentInput[];
  savingGoals?: ResilienceSavingGoalInput[];
  savingContributions?: ResilienceContributionInput[];
  recurringBills?: ResilienceRecurringInput[];
  budgets?: ResilienceBudgetInput[];
}

export interface AnalyticsBreakdownSlice {
  name: string;
  value: number;
  valueMinor: number;
  color: string;
}

export interface AnalyticsTopMerchantItem {
  merchant: string;
  totalMinor: number;
  total: number;
  transactionCount: number;
  sharePercent: number;
  primaryCategory: string;
}

export interface AnalyticsInsight {
  id: string;
  kind: AnalyticsInsightKind;
  severity: AnalyticsInsightSeverity;
  title: string;
  summary: string;
  explanation: string;
  metricMinor?: number;
  metric?: number;
  comparisonMinor?: number;
  comparison?: number;
  entityId?: string | null;
}

export interface AnalyticsV2Result {
  // Backwards-compatible v1 shape used by AnalyticsScreen.tsx & existing tests
  byCategory: AnalyticsBreakdownSlice[];
  byNature: AnalyticsBreakdownSlice[];
  summary: {
    totalIncome: number;
    totalExpense: number;
    netBalance: number;
  };
  // v2 Period & Cash-Flow Breakdowns (Milestone 9.1)
  period: {
    cycleMode: AnalyticsCycleMode;
    filter: AnalyticsFilterMode;
    startDate: string;
    endDate: string;
  };
  fixedVsVariable: {
    fixedMinor: number;
    fixed: number;
    fixedPercent: number;
    variableMinor: number;
    variable: number;
    variablePercent: number;
  };
  essentialVsDiscretionary: {
    essentialMinor: number;
    essential: number;
    essentialPercent: number;
    discretionaryMinor: number;
    discretionary: number;
    discretionaryPercent: number;
  };
  topMerchants: AnalyticsTopMerchantItem[];
  cashFlowSummary: {
    totalIncomeMinor: number;
    totalIncome: number;
    totalExpenseMinor: number;
    totalExpense: number;
    monthlyDebtRepaymentsMinor: number;
    monthlyDebtRepayments: number;
    actualNetSavingsMinor: number;
    actualNetSavings: number;
    plannedMonthlySavingsMinor: number;
    plannedMonthlySavings: number;
    netCashFlowMinor: number;
    netCashFlow: number;
    averageMonthlySpendMinor: number;
    averageMonthlySpend: number;
    spendVsAverageDeltaMinor: number;
    spendVsAverageDelta: number;
    spendVsAveragePercent: number | null;
  };
  netFinancialPosition: {
    liquidSpendableMinor: number;
    liquidSpendable: number;
    totalSavingsMinor: number;
    totalSavings: number;
    totalDebtMinor: number;
    totalDebt: number;
    netPositionMinor: number;
    netPosition: number;
  };
  recurringTrend: {
    currentRecurringMinor: number;
    currentRecurring: number;
    previousAverageRecurringMinor: number;
    previousAverageRecurring: number;
    activeRecurringMonthlyBaselineMinor: number;
    activeRecurringMonthlyBaseline: number;
    changeMinor: number;
    change: number;
    changePercent: number | null;
    direction: 'rising' | 'stable' | 'falling';
  };
  insights: AnalyticsInsight[];
}

const CHART_COLORS = [
  '#10b981',
  '#a855f7',
  '#f97316',
  '#ef4444',
  '#eab308',
  '#14b8a6',
  '#8b5cf6',
  '#f43f5e',
  '#ec4899',
  '#78716c',
];

const FIXED_NATURES = new Set([
  'fixed',
  'recurring',
  'bills',
  'bill',
  'essential_fixed',
]);

const ESSENTIAL_NATURES = new Set([
  'essential',
  'fixed',
  'recurring',
  'bills',
  'bill',
  'needs',
]);

const FIXED_CATEGORY_KEYWORDS = [
  'rent',
  'mortgage',
  'council',
  'bill',
  'utilit',
  'electric',
  'gas',
  'water',
  'broadband',
  'internet',
  'phone',
  'mobile',
  'insurance',
  'childcare',
  'subscription',
];

const ESSENTIAL_CATEGORY_KEYWORDS = [
  ...FIXED_CATEGORY_KEYWORDS,
  'grocer',
  'supermarket',
  'fuel',
  'petrol',
  'transport',
  'commute',
  'nappies',
  'health',
  'medical',
  'pharmacy',
];

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function toPercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

function getScopedTransactionMinor(
  tx: AnalyticsTransactionInput,
  allocationsByTxId: Map<string, AnalyticsAllocationInput[]>,
  filter: AnalyticsFilterMode,
  currentUserId: string,
): number {
  const txAllocations = allocationsByTxId.get(tx.id) || [];
  const isSharedTx = txAllocations.length > 1;

  if (filter === 'my_share') {
    const myAlloc = txAllocations.find((a) => a.user_id === currentUserId);
    if (myAlloc) {
      return Number(myAlloc.amount_minor || 0);
    }
    if (tx.type === 'income' && tx.user_id === currentUserId) {
      return Number(tx.amount_minor || 0);
    }
    return 0;
  }

  if (filter === 'household') {
    return isSharedTx ? Number(tx.amount_minor || 0) : 0;
  }

  return Number(tx.amount_minor || 0);
}

function isFixedExpense(
  tx: AnalyticsTransactionInput,
  fixedBudgetCategoryIds: Set<string>,
): boolean {
  if (tx.linked_recurring_id) return true;
  const nature = (tx.expense_nature || '').trim().toLowerCase();
  if (FIXED_NATURES.has(nature)) return true;
  if (tx.category_id && fixedBudgetCategoryIds.has(tx.category_id)) return true;
  const catName = (tx.categories?.name || '').trim().toLowerCase();
  return FIXED_CATEGORY_KEYWORDS.some((kw) => catName.includes(kw));
}

function isEssentialExpense(
  tx: AnalyticsTransactionInput,
  fixedBudgetCategoryIds: Set<string>,
): boolean {
  if (isFixedExpense(tx, fixedBudgetCategoryIds)) return true;
  const nature = (tx.expense_nature || '').trim().toLowerCase();
  if (ESSENTIAL_NATURES.has(nature)) return true;
  const catName = (tx.categories?.name || '').trim().toLowerCase();
  return ESSENTIAL_CATEGORY_KEYWORDS.some((kw) => catName.includes(kw));
}

function groupAllocationsByTx(
  allocations: AnalyticsAllocationInput[],
): Map<string, AnalyticsAllocationInput[]> {
  const map = new Map<string, AnalyticsAllocationInput[]>();
  for (const a of allocations) {
    const list = map.get(a.transaction_id) || [];
    list.push(a);
    map.set(a.transaction_id, list);
  }
  return map;
}

/**
 * Pure deterministic Analytics v2 engine & factual insights generator
 * (PRD Phase 9, Milestone 9.1 & Rules F1, F4, F5, F13).
 */
export function calculateAnalyticsV2(
  input: AnalyticsV2Input,
): AnalyticsV2Result {
  const {
    currentUserId,
    filter,
    cycleMode,
    periodStartDate,
    periodEndDate,
    todayDate,
    currentTransactions,
    currentAllocations,
    historicalTransactions = [],
    historicalAllocations = [],
    accounts = [],
    memberships = [],
    debts = [],
    debtPayments = [],
    savingGoals = [],
    savingContributions = [],
    recurringBills = [],
    budgets = [],
  } = input;

  const viewMode: 'personal' | 'household' =
    filter === 'my_share' ? 'personal' : 'household';
  const minimumSafeBufferMinor = Math.max(
    0,
    Math.round(Number(input.minimumSafeBufferMinor || 0)),
  );

  const fixedBudgetCategoryIds = new Set<string>();
  for (const b of budgets) {
    if (b.category_id && (b.expense_kind || '').toLowerCase() === 'fixed') {
      fixedBudgetCategoryIds.add(b.category_id);
    }
  }

  const currentAllocMap = groupAllocationsByTx(currentAllocations);
  const historicalAllocMap = groupAllocationsByTx(historicalAllocations);

  // 1. Current period category, nature, fixed/variable, essential/discretionary & top merchants
  const byCategoryMap: Record<string, { valueMinor: number; color: string }> =
    {};
  const byNatureMap: Record<string, { valueMinor: number; color: string }> = {};
  const merchantMap = new Map<
    string,
    {
      totalMinor: number;
      transactionCount: number;
      categoryCounts: Map<string, number>;
    }
  >();

  let colorIdx = 0;
  let natureColorIdx = 0;
  let totalIncomeMinor = 0;
  let totalExpenseMinor = 0;
  let fixedExpenseMinor = 0;
  let variableExpenseMinor = 0;
  let essentialExpenseMinor = 0;
  let discretionaryExpenseMinor = 0;
  let currentRecurringMinor = 0;

  for (const tx of currentTransactions) {
    // Settlements and internal transfers NEVER participate in consumption or income (Rule F5)
    if (tx.type === 'settlement' || tx.type === 'transfer') continue;

    const scopedMinor = getScopedTransactionMinor(
      tx,
      currentAllocMap,
      filter,
      currentUserId,
    );
    if (scopedMinor <= 0) continue;

    if (tx.type === 'income') {
      totalIncomeMinor += scopedMinor;
      continue;
    }

    if (tx.type === 'expense' || tx.type === 'refund') {
      const sign = tx.type === 'refund' ? -1 : 1;
      const signedMinor = sign * scopedMinor;
      totalExpenseMinor += signedMinor;

      const catName = tx.categories?.name || 'Uncategorized';
      if (!byCategoryMap[catName]) {
        byCategoryMap[catName] = {
          valueMinor: 0,
          color: CHART_COLORS[colorIdx % CHART_COLORS.length],
        };
        colorIdx += 1;
      }
      byCategoryMap[catName].valueMinor += signedMinor;

      const natureRaw = tx.expense_nature || 'one-off';
      const formattedNature =
        natureRaw.charAt(0).toUpperCase() + natureRaw.slice(1);
      if (!byNatureMap[formattedNature]) {
        byNatureMap[formattedNature] = {
          valueMinor: 0,
          color: CHART_COLORS[natureColorIdx % CHART_COLORS.length],
        };
        natureColorIdx += 1;
      }
      byNatureMap[formattedNature].valueMinor += signedMinor;

      const isFixed = isFixedExpense(tx, fixedBudgetCategoryIds);
      if (isFixed) {
        fixedExpenseMinor += signedMinor;
      } else {
        variableExpenseMinor += signedMinor;
      }

      if (
        tx.linked_recurring_id ||
        (tx.expense_nature || '').toLowerCase() === 'recurring' ||
        (tx.expense_nature || '').toLowerCase() === 'fixed'
      ) {
        currentRecurringMinor += signedMinor;
      }

      if (isEssentialExpense(tx, fixedBudgetCategoryIds)) {
        essentialExpenseMinor += signedMinor;
      } else {
        discretionaryExpenseMinor += signedMinor;
      }

      const merchantName =
        tx.merchant_normalized && tx.merchant_normalized.trim().length > 0
          ? tx.merchant_normalized.trim()
          : tx.note && tx.note.trim().length > 0
            ? normalizeUkMerchantName(tx.note)
            : catName;

      const existingMerch = merchantMap.get(merchantName) || {
        totalMinor: 0,
        transactionCount: 0,
        categoryCounts: new Map<string, number>(),
      };
      existingMerch.totalMinor += signedMinor;
      if (tx.type === 'expense') {
        existingMerch.transactionCount += 1;
      }
      existingMerch.categoryCounts.set(
        catName,
        (existingMerch.categoryCounts.get(catName) || 0) + 1,
      );
      merchantMap.set(merchantName, existingMerch);
    }
  }

  const clampedExpenseMinor = Math.max(0, totalExpenseMinor);
  const clampedFixedMinor = Math.max(0, fixedExpenseMinor);
  const clampedVariableMinor = Math.max(0, variableExpenseMinor);
  const fixedVarTotal = clampedFixedMinor + clampedVariableMinor;

  const clampedEssentialMinor = Math.max(0, essentialExpenseMinor);
  const clampedDiscretionaryMinor = Math.max(0, discretionaryExpenseMinor);
  const essDiscTotal = clampedEssentialMinor + clampedDiscretionaryMinor;

  const byCategory: AnalyticsBreakdownSlice[] = Object.entries(byCategoryMap)
    .filter(([, item]) => item.valueMinor > 0)
    .map(([name, item]) => ({
      name,
      valueMinor: Math.round(item.valueMinor),
      value: Math.round(item.valueMinor) / 100,
      color: item.color,
    }))
    .sort((a, b) => b.valueMinor - a.valueMinor);

  const byNature: AnalyticsBreakdownSlice[] = Object.entries(byNatureMap)
    .filter(([, item]) => item.valueMinor > 0)
    .map(([name, item]) => ({
      name,
      valueMinor: Math.round(item.valueMinor),
      value: Math.round(item.valueMinor) / 100,
      color: item.color,
    }))
    .sort((a, b) => b.valueMinor - a.valueMinor);

  const topMerchants: AnalyticsTopMerchantItem[] = Array.from(
    merchantMap.entries(),
  )
    .filter(([, item]) => item.totalMinor > 0)
    .map(([merchant, item]) => {
      let primaryCategory = 'Uncategorized';
      let bestCount = -1;
      for (const [cat, count] of item.categoryCounts.entries()) {
        if (count > bestCount) {
          bestCount = count;
          primaryCategory = cat;
        }
      }
      return {
        merchant,
        totalMinor: Math.round(item.totalMinor),
        total: toMajor(item.totalMinor),
        transactionCount: Math.max(1, item.transactionCount),
        sharePercent: toPercent(item.totalMinor, clampedExpenseMinor),
        primaryCategory,
      };
    })
    .sort((a, b) => b.totalMinor - a.totalMinor)
    .slice(0, 10);

  // 2. Trailing historical window aggregations (average spend, recurring trend, category spikes, pre-payday tightness)
  const histSpendByMonth = new Map<string, number>();
  const histIncomeByMonth = new Map<string, number>();
  const histRecurringByMonth = new Map<string, number>();
  const histCategoryByMonth = new Map<string, Map<string, number>>();

  for (const tx of historicalTransactions) {
    if (tx.type === 'settlement' || tx.type === 'transfer') continue;
    const monthKey = String(tx.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;

    const scopedMinor = getScopedTransactionMinor(
      tx,
      historicalAllocMap,
      filter,
      currentUserId,
    );
    if (scopedMinor <= 0) continue;

    if (tx.type === 'income') {
      histIncomeByMonth.set(
        monthKey,
        (histIncomeByMonth.get(monthKey) || 0) + scopedMinor,
      );
      continue;
    }

    if (tx.type === 'expense' || tx.type === 'refund') {
      const signedMinor = (tx.type === 'refund' ? -1 : 1) * scopedMinor;
      histSpendByMonth.set(
        monthKey,
        (histSpendByMonth.get(monthKey) || 0) + signedMinor,
      );

      if (
        tx.linked_recurring_id ||
        (tx.expense_nature || '').toLowerCase() === 'recurring' ||
        (tx.expense_nature || '').toLowerCase() === 'fixed'
      ) {
        histRecurringByMonth.set(
          monthKey,
          (histRecurringByMonth.get(monthKey) || 0) + signedMinor,
        );
      }

      const catName = tx.categories?.name || 'Uncategorized';
      let catMonths = histCategoryByMonth.get(catName);
      if (!catMonths) {
        catMonths = new Map<string, number>();
        histCategoryByMonth.set(catName, catMonths);
      }
      catMonths.set(monthKey, (catMonths.get(monthKey) || 0) + signedMinor);
    }
  }

  const historicalMonthKeys = Array.from(histSpendByMonth.keys());
  const historicalMonthCount = historicalMonthKeys.length;
  const averageMonthlySpendMinor =
    historicalMonthCount > 0
      ? Math.round(
          Array.from(histSpendByMonth.values()).reduce(
            (sum, v) => sum + Math.max(0, v),
            0,
          ) / historicalMonthCount,
        )
      : clampedExpenseMinor;

  const spendVsAverageDeltaMinor =
    clampedExpenseMinor - averageMonthlySpendMinor;
  const spendVsAveragePercent =
    averageMonthlySpendMinor > 0
      ? Number(
          ((spendVsAverageDeltaMinor / averageMonthlySpendMinor) * 100).toFixed(
            1,
          ),
        )
      : null;

  // Recurring trend
  const clampedCurrentRecurringMinor = Math.max(0, currentRecurringMinor);
  const previousAverageRecurringMinor =
    historicalMonthCount > 0
      ? Math.round(
          historicalMonthKeys.reduce(
            (sum, mk) => sum + Math.max(0, histRecurringByMonth.get(mk) || 0),
            0,
          ) / historicalMonthCount,
        )
      : 0;

  const scopedRecurringBills = recurringBills.filter((b) => {
    if (b.is_active === false || b.type !== 'expense') return false;
    if (viewMode === 'personal')
      return !b.user_id || b.user_id === currentUserId;
    return true;
  });
  const activeRecurringMonthlyBaselineMinor = scopedRecurringBills.reduce(
    (sum, b) =>
      sum +
      normalizeRecurringToMonthlyMinor(
        Math.round(Number(b.amount || 0) * 100),
        b.frequency,
      ),
    0,
  );

  const recurringChangeMinor =
    clampedCurrentRecurringMinor - previousAverageRecurringMinor;
  const recurringChangePercent =
    previousAverageRecurringMinor > 0
      ? Number(
          (
            (recurringChangeMinor / previousAverageRecurringMinor) *
            100
          ).toFixed(1),
        )
      : null;
  const recurringDirection: 'rising' | 'stable' | 'falling' =
    recurringChangePercent !== null &&
    recurringChangePercent >= 5 &&
    recurringChangeMinor >= 1000
      ? 'rising'
      : recurringChangePercent !== null &&
          recurringChangePercent <= -5 &&
          recurringChangeMinor <= -1000
        ? 'falling'
        : 'stable';

  // 3. Debt repayments, savings resilience & net financial position
  const debtSummary = calculateDebtPortfolioSummary(
    debts,
    viewMode,
    currentUserId,
    todayDate,
  );
  const scopedDebtIds = new Set(debtSummary.debts.map((d) => d.id));

  const monthlyDebtRepaymentsMinor = debtPayments.reduce((sum, p) => {
    const pDate = String(p.payment_date || '').slice(0, 10);
    if (pDate < periodStartDate || pDate >= periodEndDate) return sum;
    if (scopedDebtIds.size > 0 && !scopedDebtIds.has(p.debt_id)) return sum;
    if (viewMode === 'personal' && p.user_id !== currentUserId) return sum;
    return sum + Math.max(0, Math.round(Number(p.total_minor || 0)));
  }, 0);

  const spendableSnapshot = computeAvailableSpendableCashMinor({
    viewMode,
    currentUserId,
    accounts,
    memberships,
    transactions: currentTransactions.filter(
      (tx) => (tx.status || 'posted').toLowerCase() === 'pending',
    ) as unknown as SafeToSpendTransactionInput[],
  });

  const savingsResilience = calculateSavingsResilience({
    viewMode,
    currentUserId,
    todayDate,
    goals: savingGoals,
    contributions: savingContributions,
    accounts: accounts,
    memberships,
    recurringBills,
    budgets,
    monthlyDebtCommitmentsMinor: debtSummary.monthlyDebtCommitmentsMinor,
  });

  // Actual net savings in the active period from saving_goal_contributions (or net transfers into savings accounts)
  const scopedGoalIds = new Set(savingsResilience.goals.map((g) => g.id));
  const periodContributionRows = savingContributions.filter((c) => {
    const cDate = String(c.created_at || '').slice(0, 10);
    if (cDate < periodStartDate || cDate >= periodEndDate) return false;
    if (scopedGoalIds.size > 0 && !scopedGoalIds.has(c.goal_id)) return false;
    return true;
  });

  let actualNetSavingsMinor = periodContributionRows.reduce(
    (sum, c) => sum + Math.round(Number(c.amount_minor || 0)),
    0,
  );
  if (
    periodContributionRows.length === 0 &&
    spendableSnapshot.savingsAccountIds.size > 0
  ) {
    for (const tx of currentTransactions) {
      if (tx.type !== 'transfer') continue;
      const amt = Math.max(0, Math.round(Number(tx.amount_minor || 0)));
      const fromSavings =
        tx.account_id !== null &&
        tx.account_id !== undefined &&
        spendableSnapshot.savingsAccountIds.has(tx.account_id);
      const toSavings =
        tx.transfer_to_account_id !== null &&
        tx.transfer_to_account_id !== undefined &&
        spendableSnapshot.savingsAccountIds.has(tx.transfer_to_account_id);
      if (toSavings && !fromSavings) actualNetSavingsMinor += amt;
      else if (fromSavings && !toSavings) actualNetSavingsMinor -= amt;
    }
  }

  const plannedMonthlySavingsMinor =
    savingsResilience.plannedMonthlySavingsMinor;
  const netCashFlowMinor =
    totalIncomeMinor - clampedExpenseMinor - monthlyDebtRepaymentsMinor;

  const liquidSpendableMinor = spendableSnapshot.availableCashTodayMinor;
  const totalSavingsMinor = savingsResilience.totalSavingsMinor;
  const totalDebtMinor = debtSummary.totalOutstandingMinor;
  const netPositionMinor =
    liquidSpendableMinor + totalSavingsMinor - totalDebtMinor;

  // 4. Generate 7 Factual, Explainable, Non-Judgmental Insights (Rule F13 — Zero Emojis, Zero Health Score)
  const insights: AnalyticsInsight[] = [];

  // Insight 1: Frequent pre-payday low balance
  const daysUntilPayday = input.daysUntilPayday ?? null;
  let tightHistoricalMonths = 0;
  for (const mk of historicalMonthKeys) {
    const inc = histIncomeByMonth.get(mk) || 0;
    const exp = Math.max(0, histSpendByMonth.get(mk) || 0);
    if (inc > 0 && inc - exp < minimumSafeBufferMinor) {
      tightHistoricalMonths += 1;
    }
  }
  const isLowBalanceBeforePayday =
    accounts.length > 0 &&
    minimumSafeBufferMinor > 0 &&
    liquidSpendableMinor < minimumSafeBufferMinor &&
    (daysUntilPayday === null || daysUntilPayday <= 7);

  if (isLowBalanceBeforePayday || tightHistoricalMonths >= 2) {
    insights.push({
      id: 'insight-pre-payday-low-balance',
      kind: 'pre_payday_low_balance',
      severity: liquidSpendableMinor < 0 ? 'action_needed' : 'notice',
      title: 'Low spendable balance before payday',
      summary: isLowBalanceBeforePayday
        ? `Your spendable cash (£${toMajor(liquidSpendableMinor).toFixed(2)}) is below your £${toMajor(minimumSafeBufferMinor).toFixed(2)} safe buffer${daysUntilPayday !== null ? ` with ${daysUntilPayday} day(s) until payday` : ''}.`
        : `${tightHistoricalMonths} of your last ${historicalMonthCount} months finished with net cash flow below your £${toMajor(minimumSafeBufferMinor).toFixed(2)} buffer.`,
      explanation:
        'Keeping spendable cash above your safe buffer before payday helps absorb timing differences between direct debits and salary arrival.',
      metricMinor: liquidSpendableMinor,
      metric: toMajor(liquidSpendableMinor),
      comparisonMinor: minimumSafeBufferMinor,
      comparison: toMajor(minimumSafeBufferMinor),
    });
  }

  // Insight 2: Active overdraft usage
  const overdrawnAccounts = accounts.filter((acc) => {
    if (!isAccountEligibleForSafeToSpend(acc)) return false;
    if (viewMode === 'personal') {
      const hasMembership = memberships.some(
        (m) => m.account_id === acc.id && m.user_id === currentUserId,
      );
      if (!hasMembership && acc.user_id !== currentUserId) return false;
    }
    return Number(acc.balance_minor || 0) < 0;
  });

  if (overdrawnAccounts.length > 0) {
    const totalOverdrawnMinor = overdrawnAccounts.reduce(
      (sum, a) => sum + Math.abs(Math.round(Number(a.balance_minor || 0))),
      0,
    );
    const totalOverdraftLimitMinor = overdrawnAccounts.reduce(
      (sum, a) =>
        sum + Math.max(0, Math.round(Number(a.overdraft_limit_minor || 0))),
      0,
    );
    const names = overdrawnAccounts.map((a) => a.name).join(', ');
    insights.push({
      id: 'insight-overdraft-usage',
      kind: 'overdraft_usage',
      severity: 'action_needed',
      title: 'Overdraft balance in use',
      summary: `${names} is currently overdrawn by £${toMajor(totalOverdrawnMinor).toFixed(2)}${totalOverdraftLimitMinor > 0 ? ` (overdraft limit £${toMajor(totalOverdraftLimitMinor).toFixed(2)})` : ''}.`,
      explanation:
        'Overdrawn checking balances are tracked separately from disposable cash and may incur daily overdraft interest depending on your account terms.',
      metricMinor: totalOverdrawnMinor,
      metric: toMajor(totalOverdrawnMinor),
      comparisonMinor: totalOverdraftLimitMinor,
      comparison: toMajor(totalOverdraftLimitMinor),
      entityId: overdrawnAccounts[0].id,
    });
  }

  // Insight 3: Repeated emergency-savings withdrawals
  if (savingsResilience.repeatedEmergencyWithdrawalDetected) {
    insights.push({
      id: 'insight-repeated-emergency-withdrawal',
      kind: 'repeated_emergency_withdrawal',
      severity: 'notice',
      title: 'Repeated emergency savings withdrawals',
      summary:
        savingsResilience.resilienceNotice ||
        `${savingsResilience.recentEmergencyWithdrawalCount} withdrawals totalling £${savingsResilience.recentEmergencyWithdrawalTotal.toFixed(2)} were taken from emergency savings in the last 90 days.`,
      explanation:
        'Withdrawals from savings are logged as internal transfers rather than income. Repeated draws for everyday spending can indicate monthly budgets need rebalancing.',
      metricMinor: savingsResilience.recentEmergencyWithdrawalTotalMinor,
      metric: savingsResilience.recentEmergencyWithdrawalTotal,
      comparisonMinor: savingsResilience.protectedSavingsMinor,
      comparison: savingsResilience.protectedSavings,
    });
  }

  // Insight 4: Rising recurring commitments
  if (
    previousAverageRecurringMinor > 0 &&
    recurringChangePercent !== null &&
    recurringChangePercent >= 10 &&
    recurringChangeMinor >= 2000
  ) {
    insights.push({
      id: 'insight-rising-recurring',
      kind: 'rising_recurring_commitments',
      severity: 'notice',
      title: 'Recurring commitments increased',
      summary: `Recurring spend is £${toMajor(clampedCurrentRecurringMinor).toFixed(2)} this period, up £${toMajor(recurringChangeMinor).toFixed(2)} (+${recurringChangePercent}%) vs your £${toMajor(previousAverageRecurringMinor).toFixed(2)} trailing average.`,
      explanation:
        'Higher fixed recurring commitments reduce monthly flexibility in every future cycle unless offset by other reductions or finishing loans.',
      metricMinor: clampedCurrentRecurringMinor,
      metric: toMajor(clampedCurrentRecurringMinor),
      comparisonMinor: previousAverageRecurringMinor,
      comparison: toMajor(previousAverageRecurringMinor),
    });
  }

  // Insight 5: Upcoming 0% promotional expiries (Rule F13: on-track 0% instalments with no imminent cliff are NOT flagged!)
  for (const promo of debtSummary.upcomingPromoDeadlines) {
    if (promo.daysUntilPromoExpiry > 90) continue;
    // If already projected to clear comfortably before promo expiry and >30 days out, stay calm (no alarm!)
    if (promo.willClearBeforePromoExpiry && promo.daysUntilPromoExpiry > 30) {
      continue;
    }
    const isUrgent =
      promo.daysUntilPromoExpiry <= 30 && !promo.willClearBeforePromoExpiry;
    insights.push({
      id: `insight-promo-expiry-${promo.debtId}`,
      kind: 'upcoming_promo_expiry',
      severity: isUrgent ? 'action_needed' : 'notice',
      title: `${promo.creditor} 0% rate ends in ${promo.daysUntilPromoExpiry} day(s)`,
      summary: promo.willClearBeforePromoExpiry
        ? `At £${promo.currentMonthlyPayment.toFixed(2)}/mo, ${promo.creditor} is on track to clear before ${promo.promoExpiryDate}.`
        : `At £${promo.currentMonthlyPayment.toFixed(2)}/mo, £${promo.remainingBalanceAtPromoExpiry.toFixed(2)} will remain on ${promo.promoExpiryDate} when the ${(promo.standardAprBps / 100).toFixed(2)}% standard APR begins. Clearing before expiry requires £${promo.requiredMonthlyToClearPromo.toFixed(2)}/mo.`,
      explanation:
        'Promotional 0% card balances revert to standard APR if not cleared or transferred before the expiry date.',
      metricMinor: promo.remainingBalanceAtPromoExpiryMinor,
      metric: promo.remainingBalanceAtPromoExpiry,
      comparisonMinor: promo.requiredMonthlyToClearPromoMinor,
      comparison: promo.requiredMonthlyToClearPromo,
      entityId: promo.debtId,
    });
  }

  // Insight 6: Category spikes above historical average (>= +30% and >= £30)
  if (historicalMonthCount > 0) {
    for (const cat of byCategory) {
      const histCatMonths = histCategoryByMonth.get(cat.name);
      if (!histCatMonths || histCatMonths.size === 0) continue;
      const histAvgMinor = Math.round(
        Array.from(histCatMonths.values()).reduce(
          (sum, v) => sum + Math.max(0, v),
          0,
        ) / historicalMonthCount,
      );
      if (histAvgMinor <= 0) continue;
      const spikeDeltaMinor = cat.valueMinor - histAvgMinor;
      const spikePercent = Number(
        ((spikeDeltaMinor / histAvgMinor) * 100).toFixed(1),
      );
      if (spikePercent >= 30 && spikeDeltaMinor >= 3000) {
        insights.push({
          id: `insight-category-spike-${cat.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          kind: 'category_spike',
          severity: 'info',
          title: `${cat.name} spend is above your usual average`,
          summary: `${cat.name} is £${toMajor(cat.valueMinor).toFixed(2)} this period vs a £${toMajor(histAvgMinor).toFixed(2)} average (+£${toMajor(spikeDeltaMinor).toFixed(2)}, +${spikePercent}%).`,
          explanation:
            'Compared against your trailing monthly category average after netting any refunds.',
          metricMinor: cat.valueMinor,
          metric: toMajor(cat.valueMinor),
          comparisonMinor: histAvgMinor,
          comparison: toMajor(histAvgMinor),
        });
      }
    }
  }

  // Insight 7: Savings-target shortfall risk
  if (
    plannedMonthlySavingsMinor > 0 &&
    actualNetSavingsMinor < plannedMonthlySavingsMinor &&
    (netCashFlowMinor < plannedMonthlySavingsMinor ||
      (daysUntilPayday !== null && daysUntilPayday <= 7))
  ) {
    const shortfallMinor = plannedMonthlySavingsMinor - actualNetSavingsMinor;
    insights.push({
      id: 'insight-savings-shortfall',
      kind: 'savings_shortfall_risk',
      severity: 'notice',
      title: 'Monthly savings target shortfall risk',
      summary: `Actual net savings (£${toMajor(actualNetSavingsMinor).toFixed(2)}) is £${toMajor(shortfallMinor).toFixed(2)} below your £${toMajor(plannedMonthlySavingsMinor).toFixed(2)} monthly target.`,
      explanation:
        'Net cash flow after expenses and debt repayments currently leaves less room than your planned savings contributions for this period.',
      metricMinor: actualNetSavingsMinor,
      metric: toMajor(actualNetSavingsMinor),
      comparisonMinor: plannedMonthlySavingsMinor,
      comparison: toMajor(plannedMonthlySavingsMinor),
    });
  }

  const totalIncome = totalIncomeMinor / 100;
  const totalExpense = clampedExpenseMinor / 100;

  return {
    byCategory,
    byNature,
    summary: {
      totalIncome,
      totalExpense,
      netBalance: Math.round((totalIncome - totalExpense) * 100) / 100,
    },
    period: {
      cycleMode,
      filter,
      startDate: periodStartDate,
      endDate: periodEndDate,
    },
    fixedVsVariable: {
      fixedMinor: clampedFixedMinor,
      fixed: toMajor(clampedFixedMinor),
      fixedPercent: toPercent(clampedFixedMinor, fixedVarTotal),
      variableMinor: clampedVariableMinor,
      variable: toMajor(clampedVariableMinor),
      variablePercent: toPercent(clampedVariableMinor, fixedVarTotal),
    },
    essentialVsDiscretionary: {
      essentialMinor: clampedEssentialMinor,
      essential: toMajor(clampedEssentialMinor),
      essentialPercent: toPercent(clampedEssentialMinor, essDiscTotal),
      discretionaryMinor: clampedDiscretionaryMinor,
      discretionary: toMajor(clampedDiscretionaryMinor),
      discretionaryPercent: toPercent(clampedDiscretionaryMinor, essDiscTotal),
    },
    topMerchants,
    cashFlowSummary: {
      totalIncomeMinor,
      totalIncome: toMajor(totalIncomeMinor),
      totalExpenseMinor: clampedExpenseMinor,
      totalExpense: toMajor(clampedExpenseMinor),
      monthlyDebtRepaymentsMinor,
      monthlyDebtRepayments: toMajor(monthlyDebtRepaymentsMinor),
      actualNetSavingsMinor,
      actualNetSavings: toMajor(actualNetSavingsMinor),
      plannedMonthlySavingsMinor,
      plannedMonthlySavings: toMajor(plannedMonthlySavingsMinor),
      netCashFlowMinor,
      netCashFlow: toMajor(netCashFlowMinor),
      averageMonthlySpendMinor,
      averageMonthlySpend: toMajor(averageMonthlySpendMinor),
      spendVsAverageDeltaMinor,
      spendVsAverageDelta: toMajor(spendVsAverageDeltaMinor),
      spendVsAveragePercent,
    },
    netFinancialPosition: {
      liquidSpendableMinor,
      liquidSpendable: toMajor(liquidSpendableMinor),
      totalSavingsMinor,
      totalSavings: toMajor(totalSavingsMinor),
      totalDebtMinor,
      totalDebt: toMajor(totalDebtMinor),
      netPositionMinor,
      netPosition: toMajor(netPositionMinor),
    },
    recurringTrend: {
      currentRecurringMinor: clampedCurrentRecurringMinor,
      currentRecurring: toMajor(clampedCurrentRecurringMinor),
      previousAverageRecurringMinor,
      previousAverageRecurring: toMajor(previousAverageRecurringMinor),
      activeRecurringMonthlyBaselineMinor,
      activeRecurringMonthlyBaseline: toMajor(
        activeRecurringMonthlyBaselineMinor,
      ),
      changeMinor: recurringChangeMinor,
      change: toMajor(recurringChangeMinor),
      changePercent: recurringChangePercent,
      direction: recurringDirection,
    },
    insights,
  };
}
