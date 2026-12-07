import {
  getAllocatedAccountBalanceMinor,
  normalizeRecurringToMonthlyMinor,
} from '../accounts/account-eligibility.util';
import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from '../common/payday-cycle.util';

export type SavingGoalType =
  | 'emergency_fund'
  | 'holiday'
  | 'general'
  | 'vehicle'
  | 'annual_mot'
  | 'christmas'
  | 'house_deposit'
  | 'custom';

export type SavingContributionReasonKind =
  | 'goal_transfer'
  | 'emergency_use'
  | 'ordinary_spending_cover';

export const VALID_SAVING_GOAL_TYPES = new Set<string>([
  'emergency_fund',
  'holiday',
  'general',
  'vehicle',
  'annual_mot',
  'christmas',
  'house_deposit',
  'custom',
]);

export const VALID_SAVING_CONTRIBUTION_REASONS = new Set<string>([
  'goal_transfer',
  'emergency_use',
  'ordinary_spending_cover',
]);

const ESSENTIAL_CATEGORY_KEYWORDS = [
  'grocer',
  'supermarket',
  'fuel',
  'petrol',
  'rent',
  'mortgage',
  'bill',
  'utilit',
  'electric',
  'gas',
  'water',
  'council',
  'transport',
  'commute',
  'insurance',
  'childcare',
  'nappies',
  'health',
  'medical',
  'internet',
  'broadband',
  'phone',
];

export interface ResilienceSavingGoalInput {
  id: string;
  user_id: string;
  name: string;
  target_amount: number | string;
  current_amount: number | string;
  target_date?: string | null;
  is_shared?: boolean;
  goal_type?: string | null;
  monthly_contribution_minor?: number | string | null;
  priority?: number | null;
  linked_account_id?: string | null;
  is_protected?: boolean | null;
}

export interface ResilienceContributionInput {
  id: string;
  goal_id: string;
  user_id: string;
  amount_minor: number | string;
  reason_kind: string;
  created_at: string;
}

export interface ResilienceAccountInput {
  id: string;
  user_id: string;
  name: string;
  type?: string | null;
  account_purpose?: string | null;
  balance_minor: number | string;
  is_joint?: boolean;
}

export interface ResilienceMembershipInput {
  account_id: string;
  user_id: string;
  ownership_percentage: number;
}

export interface ResilienceRecurringInput {
  id: string;
  user_id?: string;
  category_id?: string | null;
  amount: number | string;
  frequency?: string | null;
  type: string;
  is_active?: boolean;
}

export interface ResilienceBudgetInput {
  id?: string;
  user_id?: string;
  category_id?: string | null;
  category_name?: string | null;
  amount: number | string;
  expense_kind?: string | null;
}

export interface SavingsResilienceInput {
  viewMode: 'personal' | 'household';
  currentUserId: string;
  todayDate?: string;
  goals: ResilienceSavingGoalInput[];
  contributions: ResilienceContributionInput[];
  accounts: ResilienceAccountInput[];
  memberships: ResilienceMembershipInput[];
  recurringBills: ResilienceRecurringInput[];
  budgets: ResilienceBudgetInput[];
  monthlyDebtCommitmentsMinor?: number;
}

export interface SavingsGoalResilienceItem {
  id: string;
  name: string;
  goalType: SavingGoalType;
  isProtected: boolean;
  isShared: boolean;
  priority: number;
  linkedAccountId: string | null;
  currentAmountMinor: number;
  currentAmount: number;
  targetAmountMinor: number;
  targetAmount: number;
  remainingAmountMinor: number;
  remainingAmount: number;
  progressPercent: number;
  monthlyContributionMinor: number;
  monthlyContribution: number;
  estimatedMonthsToTarget: number | null;
  targetDate: string | null;
}

export interface SavingsResilienceResult {
  viewMode: 'personal' | 'household';
  asOfDate: string;
  // 3-Bucket Partition (protected + allocated + unallocated === totalSavings)
  totalSavingsMinor: number;
  totalSavings: number;
  protectedSavingsMinor: number;
  protectedSavings: number;
  allocatedSavingsMinor: number;
  allocatedSavings: number;
  unallocatedSavingsMinor: number;
  unallocatedSavings: number;
  // Emergency Fund Coverage
  essentialMonthlyExpensesMinor: number;
  essentialMonthlyExpenses: number;
  emergencyFundCoverageMonths: number | null;
  totalSavingsCoverageMonths: number | null;
  threeMonthTargetMinor: number;
  threeMonthTarget: number;
  threeMonthGapMinor: number;
  threeMonthGap: number;
  sixMonthTargetMinor: number;
  sixMonthTarget: number;
  sixMonthGapMinor: number;
  sixMonthGap: number;
  // Planned vs Actual Net Monthly Savings (current UTC month)
  plannedMonthlySavingsMinor: number;
  plannedMonthlySavings: number;
  actualMonthlyContributionsMinor: number;
  actualMonthlyContributions: number;
  actualMonthlyWithdrawalsMinor: number;
  actualMonthlyWithdrawals: number;
  actualNetMonthlySavingsMinor: number;
  actualNetMonthlySavings: number;
  monthlySavingsVarianceMinor: number;
  monthlySavingsVariance: number;
  // Repeated Emergency-Withdrawal Detection (trailing 90 days)
  repeatedEmergencyWithdrawalDetected: boolean;
  recentEmergencyWithdrawalCount: number;
  recentEmergencyWithdrawalTotalMinor: number;
  recentEmergencyWithdrawalTotal: number;
  ordinarySpendingCoverCount: number;
  ordinarySpendingCoverTotalMinor: number;
  ordinarySpendingCoverTotal: number;
  resilienceNotice: string | null;
  goals: SavingsGoalResilienceItem[];
}

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function isProtectedGoal(goal: ResilienceSavingGoalInput): boolean {
  return (
    goal.is_protected === true ||
    (goal.goal_type || '').toLowerCase() === 'emergency_fund'
  );
}

function normalizeGoalType(raw: string | null | undefined): SavingGoalType {
  if (raw && VALID_SAVING_GOAL_TYPES.has(raw)) {
    return raw as SavingGoalType;
  }
  return 'general';
}

function isEssentialBudget(budget: ResilienceBudgetInput): boolean {
  if ((budget.expense_kind || '').toLowerCase() === 'fixed') return true;
  const catName = (budget.category_name || '').toLowerCase();
  return ESSENTIAL_CATEGORY_KEYWORDS.some((kw) => catName.includes(kw));
}

/**
 * Deterministically computes Savings & Emergency Fund Resilience metrics
 * in exact integer pence (PRD Milestone 7.1 & Section 8).
 */
export function calculateSavingsResilience(
  input: SavingsResilienceInput,
): SavingsResilienceResult {
  const todayDate = input.todayDate ?? formatUtcDate(new Date());
  const todayParsed = parseUtcDate(todayDate) ?? new Date();
  const currentMonthPrefix = todayDate.slice(0, 7); // YYYY-MM
  const ninetyDaysAgoDate = formatUtcDate(addUtcDays(todayParsed, -90));

  const { viewMode, currentUserId } = input;

  // 1. Scope goals strictly to viewMode (Rule F4)
  const scopedGoals =
    viewMode === 'personal'
      ? input.goals.filter((g) => g.user_id === currentUserId)
      : input.goals;
  const scopedGoalMap = new Map<string, ResilienceSavingGoalInput>();
  for (const g of scopedGoals) {
    scopedGoalMap.set(g.id, g);
  }

  // 2. Physical savings & emergency account cash (respecting ownership % in personal view)
  let emergencyAccountCashMinor = 0;
  let generalSavingsAccountCashMinor = 0;

  for (const acc of input.accounts) {
    const purpose = (acc.account_purpose || '').trim().toLowerCase();
    const legacyType = (acc.type || '').trim().toLowerCase();
    const isEmergencyAcc = purpose === 'emergency_fund';
    const isGeneralSavingsAcc =
      purpose === 'savings' || (!purpose && legacyType === 'savings');
    if (!isEmergencyAcc && !isGeneralSavingsAcc) continue;

    let ownership = 100;
    if (viewMode === 'personal') {
      const membership = input.memberships.find(
        (m) => m.account_id === acc.id && m.user_id === currentUserId,
      );
      if (!membership) continue;
      ownership = membership.ownership_percentage ?? 100;
    }

    const allocatedMinor = Math.max(
      0,
      getAllocatedAccountBalanceMinor(acc.balance_minor, ownership),
    );
    if (isEmergencyAcc) {
      emergencyAccountCashMinor += allocatedMinor;
    } else {
      generalSavingsAccountCashMinor += allocatedMinor;
    }
  }

  const totalAccountSavingsMinor =
    emergencyAccountCashMinor + generalSavingsAccountCashMinor;

  // 3. Goal buckets & planned monthly savings
  let protectedGoalsCurrentMinor = 0;
  let nonProtectedGoalsCurrentMinor = 0;
  let plannedMonthlySavingsMinor = 0;

  const goalItems: SavingsGoalResilienceItem[] = scopedGoals
    .map((goal) => {
      const currentAmountMinor = Math.max(
        0,
        Math.round(Number(goal.current_amount || 0) * 100),
      );
      const targetAmountMinor = Math.max(
        0,
        Math.round(Number(goal.target_amount || 0) * 100),
      );
      const remainingAmountMinor = Math.max(
        0,
        targetAmountMinor - currentAmountMinor,
      );
      const monthlyContributionMinor = Math.max(
        0,
        Math.round(Number(goal.monthly_contribution_minor || 0)),
      );
      const goalProtected = isProtectedGoal(goal);
      const goalType = normalizeGoalType(goal.goal_type);

      if (goalProtected) {
        protectedGoalsCurrentMinor += currentAmountMinor;
      } else {
        nonProtectedGoalsCurrentMinor += currentAmountMinor;
      }
      plannedMonthlySavingsMinor += monthlyContributionMinor;

      const progressPercent =
        targetAmountMinor > 0
          ? Math.min(
              100,
              Number(
                ((currentAmountMinor / targetAmountMinor) * 100).toFixed(2),
              ),
            )
          : 100;
      const estimatedMonthsToTarget =
        remainingAmountMinor === 0
          ? 0
          : monthlyContributionMinor > 0
            ? Math.ceil(remainingAmountMinor / monthlyContributionMinor)
            : null;

      return {
        id: goal.id,
        name: goal.name,
        goalType,
        isProtected: goalProtected,
        isShared: goal.is_shared === true,
        priority: Math.max(
          1,
          Math.min(5, Math.round(Number(goal.priority ?? 3))),
        ),
        linkedAccountId: goal.linked_account_id ?? null,
        currentAmountMinor,
        currentAmount: toMajor(currentAmountMinor),
        targetAmountMinor,
        targetAmount: toMajor(targetAmountMinor),
        remainingAmountMinor,
        remainingAmount: toMajor(remainingAmountMinor),
        progressPercent,
        monthlyContributionMinor,
        monthlyContribution: toMajor(monthlyContributionMinor),
        estimatedMonthsToTarget,
        targetDate: goal.target_date ?? null,
      };
    })
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

  // Exact 3-bucket partition: protected + allocated + unallocated === totalSavingsMinor
  const totalGoalsCurrentMinor =
    protectedGoalsCurrentMinor + nonProtectedGoalsCurrentMinor;
  const totalSavingsMinor = Math.max(
    totalAccountSavingsMinor,
    totalGoalsCurrentMinor,
  );
  const protectedSavingsMinor = Math.min(
    totalSavingsMinor,
    Math.max(emergencyAccountCashMinor, protectedGoalsCurrentMinor),
  );
  const allocatedSavingsMinor = Math.min(
    Math.max(0, totalSavingsMinor - protectedSavingsMinor),
    nonProtectedGoalsCurrentMinor,
  );
  const unallocatedSavingsMinor = Math.max(
    0,
    totalSavingsMinor - protectedSavingsMinor - allocatedSavingsMinor,
  );

  // 4. Essential monthly expenses (recurring bills + active monthly debts + non-overlapping essential budgets)
  const recurringCategoryIds = new Set<string>();
  let essentialRecurringMinor = 0;

  for (const bill of input.recurringBills) {
    if (bill.is_active === false || bill.type !== 'expense') continue;
    if (
      viewMode === 'personal' &&
      bill.user_id &&
      bill.user_id !== currentUserId
    ) {
      continue;
    }
    const rawMinor = Math.max(0, Math.round(Number(bill.amount || 0) * 100));
    essentialRecurringMinor += normalizeRecurringToMonthlyMinor(
      rawMinor,
      bill.frequency,
    );
    if (bill.category_id) {
      recurringCategoryIds.add(bill.category_id);
    }
  }

  let essentialBudgetsMinor = 0;
  for (const budget of input.budgets) {
    if (
      viewMode === 'personal' &&
      budget.user_id &&
      budget.user_id !== currentUserId
    ) {
      continue;
    }
    if (budget.category_id && recurringCategoryIds.has(budget.category_id)) {
      continue;
    }
    if (!isEssentialBudget(budget)) continue;
    essentialBudgetsMinor += Math.max(
      0,
      Math.round(Number(budget.amount || 0) * 100),
    );
  }

  const debtCommitmentsMinor = Math.max(
    0,
    Math.round(Number(input.monthlyDebtCommitmentsMinor || 0)),
  );
  const essentialMonthlyExpensesMinor =
    essentialRecurringMinor + essentialBudgetsMinor + debtCommitmentsMinor;

  const emergencyFundCoverageMonths =
    essentialMonthlyExpensesMinor > 0
      ? Number(
          (protectedSavingsMinor / essentialMonthlyExpensesMinor).toFixed(2),
        )
      : null;
  const totalSavingsCoverageMonths =
    essentialMonthlyExpensesMinor > 0
      ? Number((totalSavingsMinor / essentialMonthlyExpensesMinor).toFixed(2))
      : null;

  const threeMonthTargetMinor = essentialMonthlyExpensesMinor * 3;
  const sixMonthTargetMinor = essentialMonthlyExpensesMinor * 6;
  const threeMonthGapMinor = Math.max(
    0,
    threeMonthTargetMinor - protectedSavingsMinor,
  );
  const sixMonthGapMinor = Math.max(
    0,
    sixMonthTargetMinor - protectedSavingsMinor,
  );

  // 5. Planned vs actual net monthly savings & trailing 90-day repeated withdrawal detection
  let actualMonthlyContributionsMinor = 0;
  let actualMonthlyWithdrawalsMinor = 0;
  let recentEmergencyWithdrawalCount = 0;
  let recentEmergencyWithdrawalTotalMinor = 0;
  let ordinarySpendingCoverCount = 0;
  let ordinarySpendingCoverTotalMinor = 0;

  for (const entry of input.contributions) {
    const goal = scopedGoalMap.get(entry.goal_id);
    if (!goal) continue;

    const amountMinor = Math.round(Number(entry.amount_minor || 0));
    const entryDate = (entry.created_at || '').slice(0, 10);
    const entryMonth = (entry.created_at || '').slice(0, 7);

    if (entryMonth === currentMonthPrefix) {
      if (amountMinor > 0) {
        actualMonthlyContributionsMinor += amountMinor;
      } else if (amountMinor < 0) {
        actualMonthlyWithdrawalsMinor += Math.abs(amountMinor);
      }
    }

    if (amountMinor < 0 && entryDate >= ninetyDaysAgoDate) {
      const absMinor = Math.abs(amountMinor);
      const isOrdinaryCover = entry.reason_kind === 'ordinary_spending_cover';
      const isProtectedWithdrawal =
        isProtectedGoal(goal) || entry.reason_kind === 'emergency_use';

      if (isProtectedWithdrawal || isOrdinaryCover) {
        recentEmergencyWithdrawalCount += 1;
        recentEmergencyWithdrawalTotalMinor += absMinor;
      }
      if (isOrdinaryCover) {
        ordinarySpendingCoverCount += 1;
        ordinarySpendingCoverTotalMinor += absMinor;
      }
    }
  }

  const actualNetMonthlySavingsMinor =
    actualMonthlyContributionsMinor - actualMonthlyWithdrawalsMinor;
  const monthlySavingsVarianceMinor =
    actualNetMonthlySavingsMinor - plannedMonthlySavingsMinor;

  const repeatedEmergencyWithdrawalDetected =
    recentEmergencyWithdrawalCount >= 2 || ordinarySpendingCoverCount >= 2;

  let resilienceNotice: string | null = null;
  if (repeatedEmergencyWithdrawalDetected) {
    if (ordinarySpendingCoverCount >= 2) {
      resilienceNotice = `You drew £${toMajor(ordinarySpendingCoverTotalMinor).toFixed(2)} from savings ${ordinarySpendingCoverCount} times in the last 90 days to cover ordinary spending. Reviewing your monthly category budgets may help protect your savings buffer.`;
    } else {
      resilienceNotice = `You made ${recentEmergencyWithdrawalCount} withdrawals totalling £${toMajor(recentEmergencyWithdrawalTotalMinor).toFixed(2)} from protected emergency savings in the last 90 days.`;
    }
  } else if (
    emergencyFundCoverageMonths !== null &&
    emergencyFundCoverageMonths < 3
  ) {
    resilienceNotice = `Your protected emergency fund currently covers ${emergencyFundCoverageMonths.toFixed(1)} months of essential costs (£${toMajor(threeMonthGapMinor).toFixed(2)} below a 3-month buffer).`;
  }

  return {
    viewMode,
    asOfDate: todayDate,
    totalSavingsMinor,
    totalSavings: toMajor(totalSavingsMinor),
    protectedSavingsMinor,
    protectedSavings: toMajor(protectedSavingsMinor),
    allocatedSavingsMinor,
    allocatedSavings: toMajor(allocatedSavingsMinor),
    unallocatedSavingsMinor,
    unallocatedSavings: toMajor(unallocatedSavingsMinor),
    essentialMonthlyExpensesMinor,
    essentialMonthlyExpenses: toMajor(essentialMonthlyExpensesMinor),
    emergencyFundCoverageMonths,
    totalSavingsCoverageMonths,
    threeMonthTargetMinor,
    threeMonthTarget: toMajor(threeMonthTargetMinor),
    threeMonthGapMinor,
    threeMonthGap: toMajor(threeMonthGapMinor),
    sixMonthTargetMinor,
    sixMonthTarget: toMajor(sixMonthTargetMinor),
    sixMonthGapMinor,
    sixMonthGap: toMajor(sixMonthGapMinor),
    plannedMonthlySavingsMinor,
    plannedMonthlySavings: toMajor(plannedMonthlySavingsMinor),
    actualMonthlyContributionsMinor,
    actualMonthlyContributions: toMajor(actualMonthlyContributionsMinor),
    actualMonthlyWithdrawalsMinor,
    actualMonthlyWithdrawals: toMajor(actualMonthlyWithdrawalsMinor),
    actualNetMonthlySavingsMinor,
    actualNetMonthlySavings: toMajor(actualNetMonthlySavingsMinor),
    monthlySavingsVarianceMinor,
    monthlySavingsVariance: toMajor(monthlySavingsVarianceMinor),
    repeatedEmergencyWithdrawalDetected,
    recentEmergencyWithdrawalCount,
    recentEmergencyWithdrawalTotalMinor,
    recentEmergencyWithdrawalTotal: toMajor(
      recentEmergencyWithdrawalTotalMinor,
    ),
    ordinarySpendingCoverCount,
    ordinarySpendingCoverTotalMinor,
    ordinarySpendingCoverTotal: toMajor(ordinarySpendingCoverTotalMinor),
    resilienceNotice,
    goals: goalItems,
  };
}
