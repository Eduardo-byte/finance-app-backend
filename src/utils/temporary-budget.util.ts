export type TemporaryBudgetStatus = 'draft' | 'active' | 'archived';

export type TemporaryBudgetItemKind =
  | 'override_expense'
  | 'holiday_expense'
  | 'travel_fixed_bill';

export const VALID_TEMPORARY_BUDGET_STATUSES = new Set<string>([
  'draft',
  'active',
  'archived',
]);

export const VALID_TEMPORARY_BUDGET_ITEM_KINDS = new Set<string>([
  'override_expense',
  'holiday_expense',
  'travel_fixed_bill',
]);

export interface TemporaryBudgetItemInput {
  id?: string;
  category_id?: string | null;
  label: string;
  item_kind: TemporaryBudgetItemKind;
  planned_amount_minor: number;
  planned_date?: string | null;
  replaces_standard_category?: boolean;
}

export interface StandardVariableBudgetInput {
  category_id: string | null;
  amount_minor: number;
}

export interface TemporaryBudgetAffordabilityInput {
  expectedIncomeMinor: number;
  baseFixedCommitmentsMinor: number;
  savingsContributionMinor: number;
  safetyBufferMinor: number;
  items: TemporaryBudgetItemInput[];
  standardVariableBudgets?: StandardVariableBudgetInput[];
}

export interface AffordabilityBreakdownLine {
  label: string;
  amountMinor: number;
  amount: number;
  sign: '+' | '-' | '=';
}

export interface TemporaryBudgetAffordabilityResult {
  expectedIncomeMinor: number;
  expectedIncome: number;
  baseFixedCommitmentsMinor: number;
  baseFixedCommitments: number;
  travelFixedBillsMinor: number;
  travelFixedBills: number;
  totalFixedCommitmentsMinor: number;
  totalFixedCommitments: number;
  unreplacedStandardVariableBudgetsMinor: number;
  unreplacedStandardVariableBudgets: number;
  temporaryOverrideExpensesMinor: number;
  temporaryOverrideExpenses: number;
  availableBeforeSavingsAndHolidayMinor: number;
  availableBeforeSavingsAndHoliday: number;
  savingsContributionMinor: number;
  savingsContribution: number;
  safetyBufferMinor: number;
  safetyBuffer: number;
  availableHolidayBudgetMinor: number;
  availableHolidayBudget: number;
  plannedHolidayExpensesMinor: number;
  plannedHolidayExpenses: number;
  remainingHolidayHeadroomMinor: number;
  remainingHolidayHeadroom: number;
  isAffordable: boolean;
  replacedCategoryIds: string[];
  breakdown: AffordabilityBreakdownLine[];
}

/**
 * Deterministic exact-penny affordability engine for temporary/holiday monthly budget overrides (Rules F1 & F11).
 * Never mutates standard monthly budgets.
 */
export function calculateTemporaryBudgetAffordability(
  input: TemporaryBudgetAffordabilityInput,
): TemporaryBudgetAffordabilityResult {
  const expectedIncomeMinor = Math.max(
    0,
    Math.round(input.expectedIncomeMinor),
  );
  const baseFixedCommitmentsMinor = Math.max(
    0,
    Math.round(input.baseFixedCommitmentsMinor),
  );
  const savingsContributionMinor = Math.max(
    0,
    Math.round(input.savingsContributionMinor),
  );
  const safetyBufferMinor = Math.max(0, Math.round(input.safetyBufferMinor));

  const replacedCategoryIdSet = new Set<string>();
  let travelFixedBillsMinor = 0;
  let temporaryOverrideExpensesMinor = 0;
  let plannedHolidayExpensesMinor = 0;

  for (const item of input.items) {
    const amountMinor = Math.max(0, Math.round(item.planned_amount_minor));
    if (item.replaces_standard_category && item.category_id) {
      replacedCategoryIdSet.add(item.category_id);
    }

    if (item.item_kind === 'travel_fixed_bill') {
      travelFixedBillsMinor += amountMinor;
    } else if (item.item_kind === 'holiday_expense') {
      plannedHolidayExpensesMinor += amountMinor;
    } else {
      temporaryOverrideExpensesMinor += amountMinor;
    }
  }

  const unreplacedStandardVariableBudgetsMinor = (
    input.standardVariableBudgets || []
  ).reduce((sum, budget) => {
    if (budget.category_id && replacedCategoryIdSet.has(budget.category_id)) {
      return sum;
    }
    return sum + Math.max(0, Math.round(budget.amount_minor));
  }, 0);

  const totalFixedCommitmentsMinor =
    baseFixedCommitmentsMinor + travelFixedBillsMinor;

  const availableBeforeSavingsAndHolidayMinor =
    expectedIncomeMinor -
    totalFixedCommitmentsMinor -
    unreplacedStandardVariableBudgetsMinor -
    temporaryOverrideExpensesMinor;

  const availableHolidayBudgetMinor =
    availableBeforeSavingsAndHolidayMinor -
    savingsContributionMinor -
    safetyBufferMinor;

  const remainingHolidayHeadroomMinor =
    availableHolidayBudgetMinor - plannedHolidayExpensesMinor;

  const isAffordable =
    availableHolidayBudgetMinor >= 0 && remainingHolidayHeadroomMinor >= 0;

  const breakdown: AffordabilityBreakdownLine[] = [
    {
      label: 'Expected monthly income',
      amountMinor: expectedIncomeMinor,
      amount: expectedIncomeMinor / 100,
      sign: '+',
    },
    {
      label: 'Fixed monthly commitments',
      amountMinor: baseFixedCommitmentsMinor,
      amount: baseFixedCommitmentsMinor / 100,
      sign: '-',
    },
  ];

  if (travelFixedBillsMinor > 0) {
    breakdown.push({
      label: 'Bills still due while away',
      amountMinor: travelFixedBillsMinor,
      amount: travelFixedBillsMinor / 100,
      sign: '-',
    });
  }

  if (unreplacedStandardVariableBudgetsMinor > 0) {
    breakdown.push({
      label: 'Unreplaced standard variable budgets',
      amountMinor: unreplacedStandardVariableBudgetsMinor,
      amount: unreplacedStandardVariableBudgetsMinor / 100,
      sign: '-',
    });
  }

  if (temporaryOverrideExpensesMinor > 0) {
    breakdown.push({
      label: 'Temporary month overrides (groceries, fuel, other)',
      amountMinor: temporaryOverrideExpensesMinor,
      amount: temporaryOverrideExpensesMinor / 100,
      sign: '-',
    });
  }

  breakdown.push({
    label: 'Available before savings and holiday',
    amountMinor: availableBeforeSavingsAndHolidayMinor,
    amount: availableBeforeSavingsAndHolidayMinor / 100,
    sign: '=',
  });

  if (savingsContributionMinor > 0) {
    breakdown.push({
      label: 'Protected monthly savings target',
      amountMinor: savingsContributionMinor,
      amount: savingsContributionMinor / 100,
      sign: '-',
    });
  }

  if (safetyBufferMinor > 0) {
    breakdown.push({
      label: 'Protected safety buffer',
      amountMinor: safetyBufferMinor,
      amount: safetyBufferMinor / 100,
      sign: '-',
    });
  }

  breakdown.push({
    label: 'Available holiday budget',
    amountMinor: availableHolidayBudgetMinor,
    amount: availableHolidayBudgetMinor / 100,
    sign: '=',
  });

  if (plannedHolidayExpensesMinor > 0) {
    breakdown.push({
      label: 'Planned holiday expenses',
      amountMinor: plannedHolidayExpensesMinor,
      amount: plannedHolidayExpensesMinor / 100,
      sign: '-',
    });
    breakdown.push({
      label: 'Remaining holiday headroom',
      amountMinor: remainingHolidayHeadroomMinor,
      amount: remainingHolidayHeadroomMinor / 100,
      sign: '=',
    });
  }

  return {
    expectedIncomeMinor,
    expectedIncome: expectedIncomeMinor / 100,
    baseFixedCommitmentsMinor,
    baseFixedCommitments: baseFixedCommitmentsMinor / 100,
    travelFixedBillsMinor,
    travelFixedBills: travelFixedBillsMinor / 100,
    totalFixedCommitmentsMinor,
    totalFixedCommitments: totalFixedCommitmentsMinor / 100,
    unreplacedStandardVariableBudgetsMinor,
    unreplacedStandardVariableBudgets:
      unreplacedStandardVariableBudgetsMinor / 100,
    temporaryOverrideExpensesMinor,
    temporaryOverrideExpenses: temporaryOverrideExpensesMinor / 100,
    availableBeforeSavingsAndHolidayMinor,
    availableBeforeSavingsAndHoliday:
      availableBeforeSavingsAndHolidayMinor / 100,
    savingsContributionMinor,
    savingsContribution: savingsContributionMinor / 100,
    safetyBufferMinor,
    safetyBuffer: safetyBufferMinor / 100,
    availableHolidayBudgetMinor,
    availableHolidayBudget: availableHolidayBudgetMinor / 100,
    plannedHolidayExpensesMinor,
    plannedHolidayExpenses: plannedHolidayExpensesMinor / 100,
    remainingHolidayHeadroomMinor,
    remainingHolidayHeadroom: remainingHolidayHeadroomMinor / 100,
    isAffordable,
    replacedCategoryIds: Array.from(replacedCategoryIdSet),
    breakdown,
  };
}
