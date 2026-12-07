import {
  getAllocatedAccountBalanceMinor,
  isAccountEligibleForSafeToSpend,
} from '../accounts/account-eligibility.util';
import { FinancialCycleWindow } from '../common/payday-cycle.util';

export type DashboardViewMode = 'personal' | 'household';

export const VALID_DASHBOARD_VIEW_MODES = new Set<string>([
  'personal',
  'household',
]);

export interface SafeToSpendAccountInput {
  id: string;
  user_id: string;
  name: string;
  type?: string | null;
  account_purpose?: string | null;
  balance_minor: number;
  credit_limit_minor?: number;
  overdraft_limit_minor?: number;
  included_in_safe_to_spend?: boolean | null;
  is_joint?: boolean;
}

export interface SafeToSpendMembershipInput {
  account_id: string;
  user_id: string;
  ownership_percentage: number;
}

export interface SafeToSpendTransactionInput {
  id: string;
  user_id: string;
  account_id: string;
  transfer_to_account_id?: string | null;
  linked_recurring_id?: string | null;
  category_id: string | null;
  amount_minor: number;
  type: 'income' | 'expense' | 'refund' | 'transfer' | 'settlement';
  responsibility_type?:
    | 'personal'
    | 'agreed_responsibility'
    | 'reimbursable_split';
  status?: 'pending' | 'posted';
  date: string;
  paid_by_id: string | null;
}

export interface SafeToSpendAllocationInput {
  transaction_id: string;
  user_id: string;
  amount_minor: number;
}

export interface SafeToSpendRecurringInput {
  id: string;
  user_id?: string;
  category_id?: string | null;
  amount: number;
  frequency?: string;
  next_run_date?: string | null;
  note?: string;
  type: 'income' | 'expense';
  is_active?: boolean;
}

export interface SafeToSpendBudgetInput {
  id?: string;
  user_id?: string;
  amount: number;
  category_id: string | null;
  is_shared?: boolean;
  expense_kind?: string;
}

export interface SafeToSpendV2Input {
  viewMode: DashboardViewMode;
  currentUserId: string;
  cycleWindow: FinancialCycleWindow;
  accounts: SafeToSpendAccountInput[];
  memberships: SafeToSpendMembershipInput[];
  transactions: SafeToSpendTransactionInput[];
  allocations: SafeToSpendAllocationInput[];
  recurringBills: SafeToSpendRecurringInput[];
  budgets: SafeToSpendBudgetInput[];
  minimumSafeBufferMinor: number;
  expectedNextPaydayIncomeMinor?: number;
  plannedSavingsContributionMinor?: number;
  upcomingDebtPaymentsMinor?: number;
  remainingPlannedExpensesMinor?: number;
}

export interface SafeToSpendBreakdownItem {
  key: string;
  label: string;
  amountMinor: number;
  amount: number;
  sign: '+' | '-' | '=';
  detail?: string;
}

export interface LiquidityMetrics {
  totalBudgeted: number;
  budgetSpent: number;
  budgetRemaining: number;
  budgetUtilizationPercent: number;
  cycleProgressPercent: number;
  isBufferProtected: boolean;
  bufferShortfall: number;
  projectedOverdraftRisk: boolean;
  paidBillsCount: number;
  outstandingBillsCount: number;
  fixedCommitmentsTotal: number;
  disposableAfterFixed: number;
  disposableAfterVariableBudgets: number;
  disposableAfterSavings: number;
}

export interface SafeToSpendV2Result {
  // Balances
  totalBalanceMinor: number;
  totalBalance: number;
  safeToSpendBalanceMinor: number;
  safeToSpendBalance: number;
  excludedNonSpendableBalanceMinor: number;
  excludedNonSpendableBalance: number;

  // Cycle income & expenses (posted, excluding transfers/settlements)
  cycleIncomeMinor: number;
  cycleIncome: number;
  cycleExpensesMinor: number;
  cycleExpenses: number;

  // Pending adjustments
  pendingOutflowsMinor: number;
  pendingOutflows: number;
  pendingInflowsMinor: number;
  pendingInflows: number;

  // Commitment components
  outstandingBillsMinor: number;
  outstandingBills: number;
  remainingReservedBudgetsMinor: number;
  remainingReservedBudgets: number;
  unfulfilledSavingsMinor: number;
  unfulfilledSavings: number;
  upcomingDebtPaymentsMinor: number;
  upcomingDebtPayments: number;
  remainingPlannedExpensesMinor: number;
  remainingPlannedExpenses: number;

  // 5 Distinct Required Metrics (PRD Section 5 / Milestone 4.3)
  availableCashTodayMinor: number;
  availableCashToday: number;
  committedBeforePaydayMinor: number;
  committedBeforePayday: number;
  safeToSpendTodayMinor: number;
  safeToSpendToday: number;
  projectedBeforePaydayMinor: number;
  projectedBeforePayday: number;
  projectedAfterPaydayMinor: number;
  projectedAfterPayday: number;

  // Expandable Breakdown & Factual Liquidity Metrics
  safeToSpendBreakdown: SafeToSpendBreakdownItem[];
  liquidityMetrics: LiquidityMetrics;
}

function isSavingsAccount(account: SafeToSpendAccountInput): boolean {
  const purpose = (account.account_purpose || '').trim().toLowerCase();
  if (purpose === 'savings' || purpose === 'emergency_fund') return true;
  const legacyType = (account.type || '').trim().toLowerCase();
  return legacyType === 'savings';
}

export interface AvailableSpendableCashInput {
  viewMode: DashboardViewMode;
  currentUserId: string;
  accounts: SafeToSpendAccountInput[];
  memberships: SafeToSpendMembershipInput[];
  transactions: SafeToSpendTransactionInput[];
}

export interface AvailableSpendableCashResult {
  totalBalanceMinor: number;
  eligibleSpendableBalancesMinor: number;
  excludedNonSpendableBalanceMinor: number;
  pendingOutflowsMinor: number;
  pendingInflowsMinor: number;
  availableCashTodayMinor: number;
  savingsAccountIds: Set<string>;
}

/**
 * Shared single-source-of-truth calculation for liquid spendable cash today
 * (spendable accounts scaled by ownership minus pending outflows, excluding
 * emergency funds, savings, investments, credit cards, and credit/overdraft limits).
 */
export function computeAvailableSpendableCashMinor(
  input: AvailableSpendableCashInput,
): AvailableSpendableCashResult {
  const { viewMode, currentUserId, accounts, memberships, transactions } =
    input;

  let totalBalanceMinor = 0;
  let eligibleSpendableBalancesMinor = 0;
  let excludedNonSpendableBalanceMinor = 0;
  const eligibleAccountOwnership = new Map<string, number>();
  const savingsAccountIds = new Set<string>();

  for (const acc of accounts) {
    let ownership = 100;
    if (viewMode === 'personal') {
      const membership = memberships.find(
        (m) => m.account_id === acc.id && m.user_id === currentUserId,
      );
      if (!membership) continue;
      ownership = membership.ownership_percentage ?? 100;
    }

    const allocatedMinor = getAllocatedAccountBalanceMinor(
      acc.balance_minor,
      ownership,
    );
    totalBalanceMinor += allocatedMinor;

    if (isSavingsAccount(acc)) {
      savingsAccountIds.add(acc.id);
    }

    if (isAccountEligibleForSafeToSpend(acc)) {
      eligibleSpendableBalancesMinor += allocatedMinor;
      eligibleAccountOwnership.set(acc.id, ownership);
    } else {
      excludedNonSpendableBalanceMinor += allocatedMinor;
    }
  }

  let pendingOutflowsMinor = 0;
  let pendingInflowsMinor = 0;

  for (const tx of transactions) {
    if (tx.status !== 'pending') continue;
    const sourceOwnership = eligibleAccountOwnership.get(tx.account_id);
    const txAmountMinor = Math.max(0, Math.round(Number(tx.amount_minor || 0)));

    if (sourceOwnership !== undefined) {
      const scaled = getAllocatedAccountBalanceMinor(
        txAmountMinor,
        sourceOwnership,
      );
      if (tx.type === 'expense' || tx.type === 'transfer') {
        pendingOutflowsMinor += scaled;
      } else if (tx.type === 'income' || tx.type === 'refund') {
        pendingInflowsMinor += scaled;
      }
    }

    if (tx.type === 'transfer' && tx.transfer_to_account_id) {
      const destOwnership = eligibleAccountOwnership.get(
        tx.transfer_to_account_id,
      );
      if (destOwnership !== undefined) {
        pendingInflowsMinor += getAllocatedAccountBalanceMinor(
          txAmountMinor,
          destOwnership,
        );
      }
    }
  }

  const availableCashTodayMinor =
    eligibleSpendableBalancesMinor - pendingOutflowsMinor + pendingInflowsMinor;

  return {
    totalBalanceMinor,
    eligibleSpendableBalancesMinor,
    excludedNonSpendableBalanceMinor,
    pendingOutflowsMinor,
    pendingInflowsMinor,
    availableCashTodayMinor,
    savingsAccountIds,
  };
}

/**
 * Deterministic Safe-to-Spend v2 engine (Rules F1, F4, F5, F8, F9).
 * - Strictly separates Personal vs Household views.
 * - Never double-counts paid bills or recurring bills overlapping budgeted categories.
 * - Never counts emergency savings, credit limits, overdraft limits, or expected future income as cash today.
 */
export function calculateSafeToSpendV2(
  input: SafeToSpendV2Input,
): SafeToSpendV2Result {
  const {
    viewMode,
    currentUserId,
    cycleWindow,
    accounts,
    memberships,
    transactions,
    allocations,
    recurringBills,
    budgets,
  } = input;

  const minimumSafeBufferMinor = Math.max(
    0,
    Math.round(input.minimumSafeBufferMinor || 0),
  );
  const expectedNextPaydayIncomeMinor = Math.max(
    0,
    Math.round(input.expectedNextPaydayIncomeMinor || 0),
  );
  const plannedSavingsContributionMinor = Math.max(
    0,
    Math.round(input.plannedSavingsContributionMinor || 0),
  );
  const upcomingDebtPaymentsMinor = Math.max(
    0,
    Math.round(input.upcomingDebtPaymentsMinor || 0),
  );
  const remainingPlannedExpensesMinor = Math.max(
    0,
    Math.round(input.remainingPlannedExpensesMinor || 0),
  );

  // 1 & 2. Account balances, eligible spending cash, and pending transactions
  const {
    totalBalanceMinor,
    eligibleSpendableBalancesMinor,
    excludedNonSpendableBalanceMinor,
    pendingOutflowsMinor,
    pendingInflowsMinor,
    availableCashTodayMinor,
    savingsAccountIds,
  } = computeAvailableSpendableCashMinor({
    viewMode,
    currentUserId,
    accounts,
    memberships,
    transactions,
  });

  // 3. Posted transactions within current cycle [cycleStartDate, cycleEndDate)
  const allocationsByTxId = new Map<string, SafeToSpendAllocationInput[]>();
  for (const alloc of allocations) {
    const list = allocationsByTxId.get(alloc.transaction_id) || [];
    list.push(alloc);
    allocationsByTxId.set(alloc.transaction_id, list);
  }

  const cyclePostedTransactions = transactions.filter(
    (t) =>
      (t.status ?? 'posted') === 'posted' &&
      t.date >= cycleWindow.cycleStartDate &&
      t.date < cycleWindow.cycleEndDate,
  );

  const getScopedTxAmountMinor = (tx: SafeToSpendTransactionInput): number => {
    if (viewMode === 'household') {
      return Number(tx.amount_minor || 0);
    }
    const txAllocs = allocationsByTxId.get(tx.id) || [];
    const myAlloc = txAllocs.find((a) => a.user_id === currentUserId);
    if (myAlloc) return Number(myAlloc.amount_minor || 0);
    if (tx.type === 'income') {
      return tx.user_id === currentUserId ? Number(tx.amount_minor || 0) : 0;
    }
    return 0;
  };

  let rawCycleExpensesMinor = 0;
  let cycleIncomeMinor = 0;
  let completedSavingsTransfersMinor = 0;
  const paidRecurringIds = new Set<string>();
  const categorySpendMap = new Map<string, number>();

  for (const tx of cyclePostedTransactions) {
    if (tx.linked_recurring_id) {
      paidRecurringIds.add(tx.linked_recurring_id);
    }

    if (tx.type === 'transfer') {
      if (
        tx.transfer_to_account_id &&
        savingsAccountIds.has(tx.transfer_to_account_id) &&
        (viewMode === 'household' || tx.user_id === currentUserId)
      ) {
        completedSavingsTransfersMinor += Number(tx.amount_minor || 0);
      }
      continue;
    }
    if (tx.type === 'settlement') continue;

    if (tx.type === 'income') {
      cycleIncomeMinor += getScopedTxAmountMinor(tx);
    } else if (tx.type === 'expense' || tx.type === 'refund') {
      const scopedMinor = getScopedTxAmountMinor(tx);
      const signed = tx.type === 'refund' ? -scopedMinor : scopedMinor;
      rawCycleExpensesMinor += signed;

      if (tx.category_id) {
        categorySpendMap.set(
          tx.category_id,
          (categorySpendMap.get(tx.category_id) || 0) + signed,
        );
      }
    }
  }

  const cycleExpensesMinor = Math.max(0, rawCycleExpensesMinor);

  // 4. Recurring bills due before next payday (skip already-paid bills & future-cycle bills — Rule F8)
  let outstandingBillsMinor = 0;
  let totalCycleFixedBillsMinor = 0;
  let paidBillsCount = 0;
  let outstandingBillsCount = 0;
  const unpaidRecurringByCategoryMinor = new Map<string, number>();
  const allRecurringCategoryIds = new Set<string>();

  for (const bill of recurringBills) {
    if (bill.is_active === false || bill.type !== 'expense') continue;
    if (
      viewMode === 'personal' &&
      bill.user_id !== undefined &&
      bill.user_id !== currentUserId
    ) {
      continue;
    }

    const billMinor = Math.max(0, Math.round(Number(bill.amount || 0) * 100));
    if (bill.category_id) {
      allRecurringCategoryIds.add(bill.category_id);
    }

    // Already paid in current cycle via linked_recurring_id -> do not subtract again!
    if (paidRecurringIds.has(bill.id)) {
      paidBillsCount += 1;
      totalCycleFixedBillsMinor += billMinor;
      continue;
    }

    // Future cycle bill (next_run_date is on or after cycleEndDate / next payday) -> not due before payday
    if (bill.next_run_date && bill.next_run_date >= cycleWindow.cycleEndDate) {
      continue;
    }

    outstandingBillsMinor += billMinor;
    totalCycleFixedBillsMinor += billMinor;
    outstandingBillsCount += 1;

    if (bill.category_id) {
      unpaidRecurringByCategoryMinor.set(
        bill.category_id,
        (unpaidRecurringByCategoryMinor.get(bill.category_id) || 0) + billMinor,
      );
    }
  }

  // 5. Category budgets — deduplicated against unpaid recurring bills in the same category (Rule F8)
  const scopedBudgets = budgets.filter((b) => {
    if (viewMode === 'household') return true;
    return b.user_id === undefined || b.user_id === currentUserId;
  });

  let totalBudgetedMinor = 0;
  let totalBudgetSpentMinor = 0;
  let remainingReservedBudgetsMinor = 0;
  let nonOverlappingFixedBudgetsMinor = 0;
  let totalVariableBudgetsMinor = 0;

  for (const budget of scopedBudgets) {
    const budgetMinor = Math.max(
      0,
      Math.round(Number(budget.amount || 0) * 100),
    );
    totalBudgetedMinor += budgetMinor;

    if (budget.expense_kind === 'fixed') {
      if (
        !budget.category_id ||
        !allRecurringCategoryIds.has(budget.category_id)
      ) {
        nonOverlappingFixedBudgetsMinor += budgetMinor;
      }
    } else {
      totalVariableBudgetsMinor += budgetMinor;
    }

    const rawCatSpent = budget.category_id
      ? categorySpendMap.get(budget.category_id) || 0
      : 0;
    const catSpentMinor = Math.max(0, rawCatSpent);
    totalBudgetSpentMinor += catSpentMinor;

    const unpaidRecurringInCategory = budget.category_id
      ? unpaidRecurringByCategoryMinor.get(budget.category_id) || 0
      : 0;

    // Never subtract the same commitment through both an unpaid recurring bill and a budget reservation
    const remainingForCategoryMinor = Math.max(
      0,
      budgetMinor - catSpentMinor - unpaidRecurringInCategory,
    );
    remainingReservedBudgetsMinor += remainingForCategoryMinor;
  }

  // 6. Unfulfilled savings contributions for this cycle
  const unfulfilledSavingsMinor = Math.max(
    0,
    plannedSavingsContributionMinor - completedSavingsTransfersMinor,
  );

  // 7. Compute the 5 Distinct Required Metrics
  const committedBeforePaydayMinor =
    outstandingBillsMinor +
    remainingReservedBudgetsMinor +
    unfulfilledSavingsMinor +
    upcomingDebtPaymentsMinor +
    remainingPlannedExpensesMinor;

  const safeToSpendTodayMinor =
    availableCashTodayMinor -
    committedBeforePaydayMinor -
    minimumSafeBufferMinor;

  const projectedBeforePaydayMinor =
    availableCashTodayMinor - committedBeforePaydayMinor;

  const projectedAfterPaydayMinor =
    projectedBeforePaydayMinor + expectedNextPaydayIncomeMinor;

  // 8. Build expandable line-by-line derivation breakdown
  const safeToSpendBreakdown: SafeToSpendBreakdownItem[] = [
    {
      key: 'eligible_balances',
      label: 'Eligible spending account balances',
      amountMinor: eligibleSpendableBalancesMinor,
      amount: eligibleSpendableBalancesMinor / 100,
      sign: '+',
      detail:
        excludedNonSpendableBalanceMinor > 0
          ? `Excludes £${(excludedNonSpendableBalanceMinor / 100).toFixed(2)} in protected savings, emergency funds, or non-spendable accounts`
          : undefined,
    },
  ];

  if (pendingOutflowsMinor > 0) {
    safeToSpendBreakdown.push({
      key: 'pending_outflows',
      label: 'Pending outflows',
      amountMinor: pendingOutflowsMinor,
      amount: pendingOutflowsMinor / 100,
      sign: '-',
    });
  }

  if (pendingInflowsMinor > 0) {
    safeToSpendBreakdown.push({
      key: 'pending_inflows',
      label: 'Pending inflows',
      amountMinor: pendingInflowsMinor,
      amount: pendingInflowsMinor / 100,
      sign: '+',
    });
  }

  safeToSpendBreakdown.push({
    key: 'available_cash_today',
    label: 'Available cash today',
    amountMinor: availableCashTodayMinor,
    amount: availableCashTodayMinor / 100,
    sign: '=',
  });

  if (outstandingBillsMinor > 0 || paidBillsCount > 0) {
    safeToSpendBreakdown.push({
      key: 'outstanding_bills',
      label: 'Unpaid bills due before payday',
      amountMinor: outstandingBillsMinor,
      amount: outstandingBillsMinor / 100,
      sign: '-',
      detail:
        paidBillsCount > 0
          ? `${outstandingBillsCount} unpaid (${paidBillsCount} already paid skipped)`
          : `${outstandingBillsCount} bill(s) remaining`,
    });
  }

  if (remainingReservedBudgetsMinor > 0) {
    safeToSpendBreakdown.push({
      key: 'remaining_budgets',
      label: 'Remaining category budgets',
      amountMinor: remainingReservedBudgetsMinor,
      amount: remainingReservedBudgetsMinor / 100,
      sign: '-',
      detail:
        'Deduplicated against unpaid recurring bills in matching categories',
    });
  }

  if (unfulfilledSavingsMinor > 0) {
    safeToSpendBreakdown.push({
      key: 'unfulfilled_savings',
      label: 'Remaining monthly savings target',
      amountMinor: unfulfilledSavingsMinor,
      amount: unfulfilledSavingsMinor / 100,
      sign: '-',
    });
  }

  if (upcomingDebtPaymentsMinor > 0) {
    safeToSpendBreakdown.push({
      key: 'upcoming_debt_payments',
      label: 'Debt repayments due before payday',
      amountMinor: upcomingDebtPaymentsMinor,
      amount: upcomingDebtPaymentsMinor / 100,
      sign: '-',
    });
  }

  if (remainingPlannedExpensesMinor > 0) {
    safeToSpendBreakdown.push({
      key: 'planned_expenses',
      label: 'Remaining planned expenses',
      amountMinor: remainingPlannedExpensesMinor,
      amount: remainingPlannedExpensesMinor / 100,
      sign: '-',
    });
  }

  safeToSpendBreakdown.push({
    key: 'committed_before_payday',
    label: 'Committed before payday',
    amountMinor: committedBeforePaydayMinor,
    amount: committedBeforePaydayMinor / 100,
    sign: '=',
  });

  if (minimumSafeBufferMinor > 0) {
    safeToSpendBreakdown.push({
      key: 'safety_buffer',
      label: 'Safety buffer',
      amountMinor: minimumSafeBufferMinor,
      amount: minimumSafeBufferMinor / 100,
      sign: '-',
    });
  }

  safeToSpendBreakdown.push(
    {
      key: 'safe_to_spend_today',
      label: 'Safe to Spend today',
      amountMinor: safeToSpendTodayMinor,
      amount: safeToSpendTodayMinor / 100,
      sign: '=',
    },
    {
      key: 'projected_before_payday',
      label: 'Projected balance before payday',
      amountMinor: projectedBeforePaydayMinor,
      amount: projectedBeforePaydayMinor / 100,
      sign: '=',
      detail: 'Includes your safety buffer remaining in your spending account',
    },
    {
      key: 'expected_next_income',
      label: 'Expected next payday income',
      amountMinor: expectedNextPaydayIncomeMinor,
      amount: expectedNextPaydayIncomeMinor / 100,
      sign: '+',
      detail: 'Not treated as cash available today',
    },
    {
      key: 'projected_after_payday',
      label: 'Projected balance after payday',
      amountMinor: projectedAfterPaydayMinor,
      amount: projectedAfterPaydayMinor / 100,
      sign: '=',
    },
  );

  // 9. Factual liquidity & monthly disposable pacing metrics (replaces arbitrary budgetHealth score)
  const fixedCommitmentsTotalMinor =
    totalCycleFixedBillsMinor + nonOverlappingFixedBudgetsMinor;
  const baselineMonthlyIncomeMinor =
    cycleIncomeMinor > 0 ? cycleIncomeMinor : expectedNextPaydayIncomeMinor;
  const disposableAfterFixedMinor =
    baselineMonthlyIncomeMinor - fixedCommitmentsTotalMinor;
  const disposableAfterVariableBudgetsMinor =
    disposableAfterFixedMinor - totalVariableBudgetsMinor;
  const disposableAfterSavingsMinor =
    disposableAfterVariableBudgetsMinor - plannedSavingsContributionMinor;

  const budgetUtilizationPercent =
    totalBudgetedMinor > 0
      ? Math.round((totalBudgetSpentMinor / totalBudgetedMinor) * 1000) / 10
      : 0;
  const cycleProgressPercent =
    Math.round(cycleWindow.paydayProgress * 1000) / 10;

  const liquidityMetrics: LiquidityMetrics = {
    totalBudgeted: totalBudgetedMinor / 100,
    budgetSpent: totalBudgetSpentMinor / 100,
    budgetRemaining: remainingReservedBudgetsMinor / 100,
    budgetUtilizationPercent,
    cycleProgressPercent,
    isBufferProtected: safeToSpendTodayMinor >= 0,
    bufferShortfall:
      safeToSpendTodayMinor < 0 ? Math.abs(safeToSpendTodayMinor) / 100 : 0,
    projectedOverdraftRisk: projectedBeforePaydayMinor < 0,
    paidBillsCount,
    outstandingBillsCount,
    fixedCommitmentsTotal: fixedCommitmentsTotalMinor / 100,
    disposableAfterFixed: disposableAfterFixedMinor / 100,
    disposableAfterVariableBudgets: disposableAfterVariableBudgetsMinor / 100,
    disposableAfterSavings: disposableAfterSavingsMinor / 100,
  };

  return {
    totalBalanceMinor,
    totalBalance: totalBalanceMinor / 100,
    safeToSpendBalanceMinor: eligibleSpendableBalancesMinor,
    safeToSpendBalance: eligibleSpendableBalancesMinor / 100,
    excludedNonSpendableBalanceMinor,
    excludedNonSpendableBalance: excludedNonSpendableBalanceMinor / 100,
    cycleIncomeMinor,
    cycleIncome: cycleIncomeMinor / 100,
    cycleExpensesMinor,
    cycleExpenses: cycleExpensesMinor / 100,
    pendingOutflowsMinor,
    pendingOutflows: pendingOutflowsMinor / 100,
    pendingInflowsMinor,
    pendingInflows: pendingInflowsMinor / 100,
    outstandingBillsMinor,
    outstandingBills: outstandingBillsMinor / 100,
    remainingReservedBudgetsMinor,
    remainingReservedBudgets: remainingReservedBudgetsMinor / 100,
    unfulfilledSavingsMinor,
    unfulfilledSavings: unfulfilledSavingsMinor / 100,
    upcomingDebtPaymentsMinor,
    upcomingDebtPayments: upcomingDebtPaymentsMinor / 100,
    remainingPlannedExpensesMinor,
    remainingPlannedExpenses: remainingPlannedExpensesMinor / 100,
    availableCashTodayMinor,
    availableCashToday: availableCashTodayMinor / 100,
    committedBeforePaydayMinor,
    committedBeforePayday: committedBeforePaydayMinor / 100,
    safeToSpendTodayMinor,
    safeToSpendToday: safeToSpendTodayMinor / 100,
    projectedBeforePaydayMinor,
    projectedBeforePayday: projectedBeforePaydayMinor / 100,
    projectedAfterPaydayMinor,
    projectedAfterPayday: projectedAfterPaydayMinor / 100,
    safeToSpendBreakdown,
    liquidityMetrics,
  };
}
