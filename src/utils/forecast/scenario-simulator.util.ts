import { calculateRequiredMonthlyPaymentMinor } from '../debts/debt-calculations.util';
import {
  calculateCashflowForecast,
  ForecastAssumptionMode,
  ForecastDebtInput,
  ForecastInput,
  ForecastMonthlyOverride,
  ForecastResult,
  ForecastViewMode,
} from './forecast.util';
import { formatUtcDate, parseUtcDate } from '../common/payday-cycle.util';

export type FinancialScenarioType =
  | 'purchase'
  | 'vehicle'
  | 'phone_finance'
  | 'personal_loan'
  | 'credit_payoff'
  | 'balance_transfer'
  | 'asset_sale'
  | 'savings_change'
  | 'holiday'
  | 'salary_change'
  | 'income_loss'
  | 'unexpected_repair'
  | 'debt_consolidation'
  | 'composite';

export const VALID_SCENARIO_TYPES = new Set<string>([
  'purchase',
  'vehicle',
  'phone_finance',
  'personal_loan',
  'credit_payoff',
  'balance_transfer',
  'asset_sale',
  'savings_change',
  'holiday',
  'salary_change',
  'income_loss',
  'unexpected_repair',
  'debt_consolidation',
  'composite',
]);

export type ScenarioOwnerScope = 'personal' | 'household';

export const VALID_SCENARIO_OWNER_SCOPES = new Set<string>([
  'personal',
  'household',
]);

export interface ScenarioParameters extends Record<string, unknown> {
  // Common timing / title
  start_date?: string;
  effective_date?: string;
  event_date?: string;
  sale_date?: string;
  label?: string;
  creditor?: string;

  // Cash / deposit / upfront / savings funding
  total_cost_minor?: number;
  upfront_amount_minor?: number;
  upfront_deposit_minor?: number;
  use_savings_minor?: number;
  from_savings?: boolean;
  trade_in_minor?: number;

  // Financing / loan / debt terms
  financed_amount_minor?: number;
  principal_minor?: number;
  net_cash_proceeds_minor?: number;
  term_months?: number;
  apr_bps?: number;
  monthly_payment_minor?: number;
  payment_day?: number;

  // Ongoing recurring cost / income / savings deltas
  monthly_running_cost_minor?: number;
  monthly_plan_delta_minor?: number;
  monthly_cost_saved_minor?: number;
  monthly_savings_delta_minor?: number;
  new_monthly_savings_minor?: number;
  monthly_net_delta_minor?: number;
  one_off_bonus_minor?: number;

  // Income loss
  monthly_income_reduction_minor?: number;
  reduction_percent_bps?: number;
  duration_months?: number;

  // Credit payoff / balance transfer / consolidation
  debt_id?: string;
  debt_ids?: string[];
  lump_sum_minor?: number;
  extra_monthly_payment_minor?: number;
  transfer_fee_bps?: number;
  new_promo_months?: number;
  new_promo_apr_bps?: number;
  post_promo_apr_bps?: number;
  planned_monthly_payment_minor?: number;
  consolidation_fee_minor?: number;
  new_apr_bps?: number;

  // Asset sale
  sale_proceeds_minor?: number;
  selling_fees_minor?: number;
  route_to_savings?: boolean;
  apply_to_debt_id?: string;

  // Holiday temporary month adjustments
  temporary_groceries_delta_minor?: number;
  temporary_fuel_delta_minor?: number;
  items?: Array<{
    label: string;
    amount_minor: number;
    date?: string;
  }>;

  // Unexpected repair
  repair_cost_minor?: number;

  // Composite scenario sub-steps
  steps?: Array<{
    scenario_type: Exclude<FinancialScenarioType, 'composite'>;
    name?: string;
    parameters: ScenarioParameters;
  }>;
}

export interface ConvertiblePlannedEventAction {
  kind: 'planned_event';
  title: string;
  event_type:
    | 'income'
    | 'bill'
    | 'holiday'
    | 'one_off'
    | 'planned_shopping'
    | 'savings_contribution';
  direction: 'inflow' | 'outflow';
  amount_minor: number;
  due_date: string;
  note: string | null;
}

export interface ConvertibleDebtAction {
  kind: 'debt';
  creditor: string;
  debt_type:
    | 'personal_loan'
    | 'vehicle_finance'
    | 'interest_free_instalment'
    | 'credit_card'
    | 'other';
  repayment_structure: 'fixed_term' | 'revolving';
  original_amount_minor: number;
  outstanding_balance_minor: number;
  apr_bps: number;
  promo_apr_bps: number | null;
  promo_expiry_date: string | null;
  min_monthly_payment_minor: number;
  agreed_monthly_payment_minor: number;
  payment_day: number;
  expected_completion_date: string | null;
  notes: string | null;
}

export type ConvertibleScenarioAction =
  | ConvertiblePlannedEventAction
  | ConvertibleDebtAction;

export interface ScenarioMonthlyDelta {
  month: string;
  baselineClosingSpendableMinor: number;
  baselineClosingSpendable: number;
  scenarioClosingSpendableMinor: number;
  scenarioClosingSpendable: number;
  spendableDeltaMinor: number;
  spendableDelta: number;
  savingsDeltaMinor: number;
  savingsDelta: number;
  debtDeltaMinor: number;
  debtDelta: number;
  netPositionDeltaMinor: number;
  netPositionDelta: number;
  disposableDeltaMinor: number;
  disposableDelta: number;
}

export interface ScenarioSimulationInput {
  scenarioId?: string | null;
  scenarioName: string;
  scenarioType: FinancialScenarioType;
  parameters: ScenarioParameters;
  baselineInput: ForecastInput;
}

export interface ScenarioSimulationResult {
  mutatedRealData: false;
  scenarioId: string | null;
  scenarioName: string;
  scenarioType: FinancialScenarioType;
  viewMode: ForecastViewMode;
  mode: ForecastAssumptionMode;
  monthsCount: number;
  startDate: string;
  endDate: string;
  baseline: ForecastResult;
  scenario: ForecastResult;
  comparison: {
    endingSpendableDeltaMinor: number;
    endingSpendableDelta: number;
    endingSavingsDeltaMinor: number;
    endingSavingsDelta: number;
    endingDebtDeltaMinor: number;
    endingDebtDelta: number;
    endingNetFinancialPositionDeltaMinor: number;
    endingNetFinancialPositionDelta: number;
    totalInterestDeltaMinor: number;
    totalInterestDelta: number;
    firstMonthDisposableDeltaMinor: number;
    firstMonthDisposableDelta: number;
    averageMonthlyDisposableDeltaMinor: number;
    averageMonthlyDisposableDelta: number;
    lowestBalanceBaselineMinor: number;
    lowestBalanceBaseline: number;
    lowestBalanceScenarioMinor: number;
    lowestBalanceScenario: number;
    lowestBalanceDeltaMinor: number;
    lowestBalanceDelta: number;
    baselineShortageMonthsCount: number;
    scenarioShortageMonthsCount: number;
    introducesNewCashShortage: boolean;
    resolvesCashShortage: boolean;
    firstNewShortageDate: string | null;
    monthlyDeltas: ScenarioMonthlyDelta[];
  };
  unconfirmedAssumptions: string[];
  convertibleActionsPreview: ConvertibleScenarioAction[];
}

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function toNonNegInt(raw: unknown, fallback = 0): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.round(num));
}

function toSignedInt(raw: unknown, fallback = 0): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(num);
}

function getMaxDaysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function addMonthsUtc(dateStr: string, months: number): string {
  const parsed = parseUtcDate(dateStr)!;
  const ref = new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth() + months, 1),
  );
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  const day = Math.min(parsed.getUTCDate(), getMaxDaysInUtcMonth(y, m));
  return formatUtcDate(new Date(Date.UTC(y, m, day)));
}

function buildHorizonMonthKeys(
  startDate: string,
  monthsCount: number,
): string[] {
  const parsed = parseUtcDate(startDate)!;
  const startYear = parsed.getUTCFullYear();
  const startMonth = parsed.getUTCMonth();
  const keys: string[] = [];
  for (let i = 0; i < monthsCount; i += 1) {
    const ref = new Date(Date.UTC(startYear, startMonth + i, 1));
    keys.push(
      `${ref.getUTCFullYear()}-${String(ref.getUTCMonth() + 1).padStart(2, '0')}`,
    );
  }
  return keys;
}

function resolveValidDate(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && parseUtcDate(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function cloneForecastInput(src: ForecastInput): ForecastInput {
  return {
    ...src,
    accounts: src.accounts.map((a) => ({ ...a })),
    memberships: src.memberships.map((m) => ({ ...m })),
    pendingTransactions: (src.pendingTransactions || []).map((t) => ({ ...t })),
    incomeSources: src.incomeSources.map((i) => ({ ...i })),
    recurringBills: src.recurringBills.map((r) => ({ ...r })),
    plannedEvents: (src.plannedEvents || []).map((e) => ({ ...e })),
    budgets: (src.budgets || []).map((b) => ({ ...b })),
    temporaryBudgetPlans: (src.temporaryBudgetPlans || []).map((p) => ({
      ...p,
      items: (p.items || []).map((item) => ({ ...item })),
    })),
    savingGoals: (src.savingGoals || []).map((g) => ({ ...g })),
    debts: (src.debts || []).map((d) => ({ ...d })),
    historicalTransactions: (src.historicalTransactions || []).map((t) => ({
      ...t,
    })),
    assumptionsOverride: src.assumptionsOverride
      ? {
          ...src.assumptionsOverride,
          monthlyOverrides: src.assumptionsOverride.monthlyOverrides
            ? Object.fromEntries(
                Object.entries(src.assumptionsOverride.monthlyOverrides).map(
                  ([k, v]) => [k, { ...v }],
                ),
              )
            : {},
          oneOffCashflowAdjustments: (
            src.assumptionsOverride.oneOffCashflowAdjustments || []
          ).map((a) => ({ ...a })),
        }
      : {
          monthlyOverrides: {},
          oneOffCashflowAdjustments: [],
        },
    extraHolidays: src.extraHolidays ? new Set(src.extraHolidays) : undefined,
  };
}

function ensureMonthlyOverride(
  cloned: ForecastInput,
  monthKey: string,
): ForecastMonthlyOverride {
  if (!cloned.assumptionsOverride) {
    cloned.assumptionsOverride = {
      monthlyOverrides: {},
      oneOffCashflowAdjustments: [],
    };
  }
  if (!cloned.assumptionsOverride.monthlyOverrides) {
    cloned.assumptionsOverride.monthlyOverrides = {};
  }
  if (!cloned.assumptionsOverride.monthlyOverrides[monthKey]) {
    cloned.assumptionsOverride.monthlyOverrides[monthKey] = {};
  }
  return cloned.assumptionsOverride.monthlyOverrides[monthKey];
}

function pushOneOffCashflow(
  cloned: ForecastInput,
  date: string,
  title: string,
  direction: 'inflow' | 'outflow',
  amountMinor: number,
): void {
  if (amountMinor <= 0) return;
  if (!cloned.assumptionsOverride) {
    cloned.assumptionsOverride = {
      monthlyOverrides: {},
      oneOffCashflowAdjustments: [],
    };
  }
  if (!cloned.assumptionsOverride.oneOffCashflowAdjustments) {
    cloned.assumptionsOverride.oneOffCashflowAdjustments = [];
  }
  cloned.assumptionsOverride.oneOffCashflowAdjustments.push({
    date,
    title,
    direction,
    amountMinor,
  });
}

function applySavingsDirectDelta(
  cloned: ForecastInput,
  monthKey: string,
  deltaMinor: number,
  assumptions: string[],
  baselineSavingsStartingMinor: number,
  fallbackCashDate: string,
  label: string,
): void {
  if (deltaMinor === 0) return;

  if (deltaMinor < 0) {
    const requestedDraw = Math.abs(deltaMinor);
    const drawableFromSavings = Math.min(
      baselineSavingsStartingMinor,
      requestedDraw,
    );
    if (drawableFromSavings > 0) {
      const mo = ensureMonthlyOverride(cloned, monthKey);
      mo.savingsDirectDeltaMinor =
        (mo.savingsDirectDeltaMinor || 0) - drawableFromSavings;
    }

    const uncovered = requestedDraw - drawableFromSavings;
    if (uncovered > 0) {
      pushOneOffCashflow(
        cloned,
        fallbackCashDate,
        `${label} (uncovered by savings)`,
        'outflow',
        uncovered,
      );
      assumptions.push(
        `Requested £${toMajor(requestedDraw).toFixed(2)} from savings exceeds current savings balance; £${toMajor(uncovered).toFixed(2)} is modelled from spendable cash.`,
      );
    }

    // Warn clearly if protected emergency fund may be eroded
    const hasProtectedSavings =
      cloned.accounts.some(
        (a) => (a.account_purpose || '').toLowerCase() === 'emergency_fund',
      ) ||
      (cloned.savingGoals || []).some(
        (g) =>
          g.is_protected === true ||
          (g.goal_type || '').toLowerCase() === 'emergency_fund',
      );
    if (hasProtectedSavings && drawableFromSavings > 0) {
      assumptions.push(
        `Using £${toMajor(drawableFromSavings).toFixed(2)} from savings may reduce protected emergency fund reserves.`,
      );
    }
    return;
  }

  // Positive direct savings inflow (e.g. asset sale routed directly to savings)
  const mo = ensureMonthlyOverride(cloned, monthKey);
  mo.savingsDirectDeltaMinor = (mo.savingsDirectDeltaMinor || 0) + deltaMinor;
}

function addSimulatedFixedTermDebt(
  cloned: ForecastInput,
  params: {
    idSuffix: string;
    creditor: string;
    debtType:
      | 'personal_loan'
      | 'vehicle_finance'
      | 'interest_free_instalment'
      | 'other';
    principalMinor: number;
    aprBps: number;
    termMonths: number;
    explicitMonthlyPaymentMinor?: number;
    startDate: string;
    paymentDay?: number;
    ownerScope: ScenarioOwnerScope;
  },
  convertibleActions: ConvertibleScenarioAction[],
): number {
  const {
    idSuffix,
    creditor,
    debtType,
    principalMinor,
    aprBps,
    termMonths,
    explicitMonthlyPaymentMinor,
    startDate,
    ownerScope,
  } = params;

  if (principalMinor <= 0) return 0;
  const safeMonths = Math.max(1, Math.min(360, Math.round(termMonths || 12)));
  const monthlyPaymentMinor =
    explicitMonthlyPaymentMinor && explicitMonthlyPaymentMinor > 0
      ? explicitMonthlyPaymentMinor
      : calculateRequiredMonthlyPaymentMinor(
          principalMinor,
          aprBps,
          safeMonths,
        );

  const startParsed = parseUtcDate(startDate)!;
  const paymentDay = Math.max(
    1,
    Math.min(28, params.paymentDay || startParsed.getUTCDate()),
  );
  const completionDate = addMonthsUtc(startDate, safeMonths - 1);

  const newDebt: ForecastDebtInput = {
    id: `scenario-debt-${idSuffix}`,
    user_id: cloned.currentUserId,
    creditor,
    debt_type: debtType,
    repayment_structure: 'fixed_term',
    owner_scope: ownerScope,
    outstanding_balance_minor: principalMinor,
    apr_bps: aprBps,
    promo_apr_bps: aprBps === 0 ? 0 : null,
    promo_expiry_date: null,
    min_monthly_payment_minor: monthlyPaymentMinor,
    agreed_monthly_payment_minor: monthlyPaymentMinor,
    payment_day: paymentDay,
    start_date: startDate,
    expected_completion_date: completionDate,
    status: 'active',
  };

  cloned.debts = [...(cloned.debts || []), newDebt];

  convertibleActions.push({
    kind: 'debt',
    creditor,
    debt_type: debtType,
    repayment_structure: 'fixed_term',
    original_amount_minor: principalMinor,
    outstanding_balance_minor: principalMinor,
    apr_bps: aprBps,
    promo_apr_bps: aprBps === 0 ? 0 : null,
    promo_expiry_date: null,
    min_monthly_payment_minor: monthlyPaymentMinor,
    agreed_monthly_payment_minor: monthlyPaymentMinor,
    payment_day: paymentDay,
    expected_completion_date: completionDate,
    notes: `Converted from What-If scenario (${safeMonths} months)`,
  });

  return monthlyPaymentMinor;
}

function findTargetDebt(
  debts: ForecastDebtInput[],
  currentUserId: string,
  viewMode: ForecastViewMode,
  debtId?: string,
): ForecastDebtInput | null {
  const scoped = debts.filter((d) => {
    if ((d.status || 'active').toLowerCase() !== 'active') return false;
    if (toNonNegInt(d.outstanding_balance_minor) <= 0) return false;
    if (viewMode === 'personal') return d.user_id === currentUserId;
    return (
      d.user_id === currentUserId ||
      (d.owner_scope || 'personal').toLowerCase() === 'household'
    );
  });

  if (debtId) {
    return scoped.find((d) => d.id === debtId) ?? null;
  }

  // Fallback to highest APR active debt in scope
  if (scoped.length === 0) return null;
  return [...scoped].sort(
    (a, b) => toNonNegInt(b.apr_bps) - toNonNegInt(a.apr_bps),
  )[0];
}

function applySingleScenarioStep(
  scenarioType: Exclude<FinancialScenarioType, 'composite'>,
  scenarioName: string,
  params: ScenarioParameters,
  cloned: ForecastInput,
  baselineResult: ForecastResult,
  horizonMonths: string[],
  assumptions: string[],
  convertibleActions: ConvertibleScenarioAction[],
  stepIndex: number,
): void {
  const defaultDate = cloned.startDate;
  const startDate = resolveValidDate(
    params.start_date ??
      params.effective_date ??
      params.event_date ??
      params.sale_date,
    defaultDate,
  );
  const startMonthKey = startDate.slice(0, 7);
  const ownerScope: ScenarioOwnerScope =
    cloned.viewMode === 'household' ? 'household' : 'personal';
  const label =
    typeof params.label === 'string' && params.label.trim().length > 0
      ? params.label.trim()
      : scenarioName;

  switch (scenarioType) {
    case 'purchase': {
      const totalCost = toNonNegInt(params.total_cost_minor);
      const explicitUpfront = toNonNegInt(
        params.upfront_amount_minor ?? params.upfront_deposit_minor,
      );
      const explicitFinanced = toNonNegInt(params.financed_amount_minor);
      const useSavings = toNonNegInt(params.use_savings_minor);
      const termMonths = toNonNegInt(params.term_months);
      const aprBps = toNonNegInt(params.apr_bps);

      const financedMinor =
        explicitFinanced > 0
          ? explicitFinanced
          : termMonths > 0 && totalCost > explicitUpfront
            ? totalCost - explicitUpfront
            : 0;
      const upfrontMinor =
        explicitUpfront > 0
          ? explicitUpfront
          : financedMinor === 0 && totalCost > 0
            ? totalCost
            : 0;

      const cashOutflowMinor = Math.max(0, upfrontMinor - useSavings);
      if (useSavings > 0) {
        applySavingsDirectDelta(
          cloned,
          startMonthKey,
          -useSavings,
          assumptions,
          baselineResult.startingSnapshot.savingsBalanceMinor,
          startDate,
          label,
        );
      }
      if (cashOutflowMinor > 0) {
        pushOneOffCashflow(
          cloned,
          startDate,
          label,
          'outflow',
          cashOutflowMinor,
        );
        convertibleActions.push({
          kind: 'planned_event',
          title: label,
          event_type: 'planned_shopping',
          direction: 'outflow',
          amount_minor: cashOutflowMinor,
          due_date: startDate,
          note: 'Converted from purchase What-If scenario',
        });
      }
      if (financedMinor > 0) {
        addSimulatedFixedTermDebt(
          cloned,
          {
            idSuffix: `purchase-${stepIndex}`,
            creditor: params.creditor || label,
            debtType: aprBps === 0 ? 'interest_free_instalment' : 'other',
            principalMinor: financedMinor,
            aprBps,
            termMonths: termMonths || 12,
            explicitMonthlyPaymentMinor: toNonNegInt(
              params.monthly_payment_minor,
            ),
            startDate,
            paymentDay: params.payment_day,
            ownerScope,
          },
          convertibleActions,
        );
        assumptions.push(
          `Retail finance approval and ${aprBps === 0 ? '0% APR' : `${(aprBps / 100).toFixed(2)}% APR`} terms for ${label} are unconfirmed until granted by the provider.`,
        );
      }
      return;
    }

    case 'vehicle': {
      const depositMinor = toNonNegInt(
        params.upfront_deposit_minor ?? params.upfront_amount_minor,
      );
      const tradeInMinor = toNonNegInt(params.trade_in_minor);
      const useSavings = toNonNegInt(params.use_savings_minor);
      const totalCost = toNonNegInt(params.total_cost_minor);
      const financedMinor =
        toNonNegInt(params.financed_amount_minor) ||
        Math.max(0, totalCost - depositMinor - tradeInMinor);
      const termMonths = toNonNegInt(params.term_months, 36);
      const aprBps = toNonNegInt(params.apr_bps, 790);
      const runningCostMinor = toNonNegInt(params.monthly_running_cost_minor);

      const netDepositNeeded = Math.max(0, depositMinor - tradeInMinor);
      const savingsUsed = Math.min(useSavings, netDepositNeeded);
      const cashDeposit = Math.max(0, netDepositNeeded - savingsUsed);

      if (savingsUsed > 0) {
        applySavingsDirectDelta(
          cloned,
          startMonthKey,
          -savingsUsed,
          assumptions,
          baselineResult.startingSnapshot.savingsBalanceMinor,
          startDate,
          `${label} deposit`,
        );
      }
      if (cashDeposit > 0) {
        pushOneOffCashflow(
          cloned,
          startDate,
          `${label} deposit`,
          'outflow',
          cashDeposit,
        );
        convertibleActions.push({
          kind: 'planned_event',
          title: `${label} deposit`,
          event_type: 'one_off',
          direction: 'outflow',
          amount_minor: cashDeposit,
          due_date: startDate,
          note: 'Converted from vehicle What-If scenario',
        });
      }
      if (tradeInMinor > depositMinor) {
        const surplusTradeIn = tradeInMinor - depositMinor;
        pushOneOffCashflow(
          cloned,
          startDate,
          `${label} trade-in surplus`,
          'inflow',
          surplusTradeIn,
        );
      }
      if (financedMinor > 0) {
        addSimulatedFixedTermDebt(
          cloned,
          {
            idSuffix: `vehicle-${stepIndex}`,
            creditor: params.creditor || `${label} Finance`,
            debtType: 'vehicle_finance',
            principalMinor: financedMinor,
            aprBps,
            termMonths,
            explicitMonthlyPaymentMinor: toNonNegInt(
              params.monthly_payment_minor,
            ),
            startDate,
            paymentDay: params.payment_day,
            ownerScope,
          },
          convertibleActions,
        );
        assumptions.push(
          `Vehicle finance APR (${(aprBps / 100).toFixed(2)}%) and credit approval are unconfirmed until lender underwriting completes.`,
        );
      }
      if (runningCostMinor > 0) {
        for (const mKey of horizonMonths) {
          if (mKey < startMonthKey) continue;
          const mo = ensureMonthlyOverride(cloned, mKey);
          mo.fixedExpenseDeltaMinor =
            (mo.fixedExpenseDeltaMinor || 0) + runningCostMinor;
        }
        assumptions.push(
          `Estimated £${toMajor(runningCostMinor).toFixed(2)}/mo vehicle running costs (insurance, tax, fuel) are estimates and may vary.`,
        );
      }
      return;
    }

    case 'phone_finance': {
      const upfrontMinor = toNonNegInt(
        params.upfront_amount_minor ?? params.upfront_deposit_minor,
      );
      const financedMinor =
        toNonNegInt(params.financed_amount_minor) ||
        Math.max(0, toNonNegInt(params.total_cost_minor) - upfrontMinor);
      const termMonths = toNonNegInt(params.term_months, 24);
      const aprBps = toNonNegInt(params.apr_bps, 0);
      const planDeltaMinor = toSignedInt(params.monthly_plan_delta_minor);

      if (upfrontMinor > 0) {
        pushOneOffCashflow(
          cloned,
          startDate,
          `${label} upfront`,
          'outflow',
          upfrontMinor,
        );
        convertibleActions.push({
          kind: 'planned_event',
          title: `${label} upfront`,
          event_type: 'one_off',
          direction: 'outflow',
          amount_minor: upfrontMinor,
          due_date: startDate,
          note: 'Converted from mobile finance What-If scenario',
        });
      }
      if (financedMinor > 0) {
        addSimulatedFixedTermDebt(
          cloned,
          {
            idSuffix: `phone-${stepIndex}`,
            creditor: params.creditor || `${label} Handset`,
            debtType: 'interest_free_instalment',
            principalMinor: financedMinor,
            aprBps,
            termMonths,
            explicitMonthlyPaymentMinor: toNonNegInt(
              params.monthly_payment_minor,
            ),
            startDate,
            paymentDay: params.payment_day,
            ownerScope,
          },
          convertibleActions,
        );
      }
      if (planDeltaMinor !== 0) {
        for (const mKey of horizonMonths) {
          if (mKey < startMonthKey) continue;
          const mo = ensureMonthlyOverride(cloned, mKey);
          mo.fixedExpenseDeltaMinor =
            (mo.fixedExpenseDeltaMinor || 0) + planDeltaMinor;
        }
      }
      assumptions.push(
        'Mobile airtime annual CPI/RPI mid-contract increases are not included unless specified.',
      );
      return;
    }

    case 'personal_loan': {
      const principalMinor = toNonNegInt(
        params.principal_minor ?? params.financed_amount_minor,
      );
      const netCashProceeds = toNonNegInt(params.net_cash_proceeds_minor);
      const termMonths = toNonNegInt(params.term_months, 24);
      const aprBps = toNonNegInt(params.apr_bps, 690);

      if (netCashProceeds > 0) {
        pushOneOffCashflow(
          cloned,
          startDate,
          `${label} proceeds`,
          'inflow',
          netCashProceeds,
        );
      }
      if (principalMinor > 0) {
        addSimulatedFixedTermDebt(
          cloned,
          {
            idSuffix: `loan-${stepIndex}`,
            creditor: params.creditor || label,
            debtType: 'personal_loan',
            principalMinor,
            aprBps,
            termMonths,
            explicitMonthlyPaymentMinor: toNonNegInt(
              params.monthly_payment_minor,
            ),
            startDate,
            paymentDay: params.payment_day,
            ownerScope,
          },
          convertibleActions,
        );
      }
      assumptions.push(
        `Personal loan approval and quoted ${(aprBps / 100).toFixed(2)}% APR are not guaranteed until formal lender offer.`,
      );
      return;
    }

    case 'credit_payoff': {
      const targetDebt = findTargetDebt(
        cloned.debts || [],
        cloned.currentUserId,
        cloned.viewMode,
        typeof params.debt_id === 'string' ? params.debt_id : undefined,
      );

      if (!targetDebt) {
        assumptions.push(
          'No matching active debt was found in scope; credit payoff simulation made zero balance changes.',
        );
        return;
      }

      const currentBalance = toNonNegInt(targetDebt.outstanding_balance_minor);
      const lumpSumMinor = Math.min(
        currentBalance,
        toNonNegInt(params.lump_sum_minor),
      );
      const extraMonthlyMinor = toNonNegInt(params.extra_monthly_payment_minor);
      const fromSavings = params.from_savings === true;

      if (lumpSumMinor > 0) {
        targetDebt.outstanding_balance_minor = currentBalance - lumpSumMinor;
        if (targetDebt.outstanding_balance_minor === 0) {
          targetDebt.status = 'paid_off';
        }

        if (fromSavings) {
          applySavingsDirectDelta(
            cloned,
            startMonthKey,
            -lumpSumMinor,
            assumptions,
            baselineResult.startingSnapshot.savingsBalanceMinor,
            startDate,
            `${targetDebt.creditor} lump-sum payoff`,
          );
        } else {
          pushOneOffCashflow(
            cloned,
            startDate,
            `${targetDebt.creditor} lump-sum payoff`,
            'outflow',
            lumpSumMinor,
          );
          convertibleActions.push({
            kind: 'planned_event',
            title: `${targetDebt.creditor} payoff`,
            event_type: 'one_off',
            direction: 'outflow',
            amount_minor: lumpSumMinor,
            due_date: startDate,
            note: 'Converted from credit payoff What-If scenario',
          });
        }
      }

      if (extraMonthlyMinor > 0 && targetDebt.status === 'active') {
        const currentAgreed = toNonNegInt(
          targetDebt.agreed_monthly_payment_minor ||
            targetDebt.min_monthly_payment_minor,
        );
        targetDebt.agreed_monthly_payment_minor =
          currentAgreed + extraMonthlyMinor;
      }

      assumptions.push(
        `Assumes ${targetDebt.creditor} accepts lump-sum or overpayment without early settlement penalty fees.`,
      );
      return;
    }

    case 'balance_transfer': {
      const targetDebt = findTargetDebt(
        cloned.debts || [],
        cloned.currentUserId,
        cloned.viewMode,
        typeof params.debt_id === 'string' ? params.debt_id : undefined,
      );

      const feeBps = toNonNegInt(params.transfer_fee_bps, 290);
      const newPromoMonths = Math.max(
        1,
        Math.min(60, toNonNegInt(params.new_promo_months, 18)),
      );
      const newPromoAprBps = toNonNegInt(params.new_promo_apr_bps, 0);
      const postPromoAprBps = toNonNegInt(params.post_promo_apr_bps, 2490);
      const newPromoExpiryDate = addMonthsUtc(startDate, newPromoMonths);

      if (targetDebt) {
        const origBalance = toNonNegInt(targetDebt.outstanding_balance_minor);
        const feeMinor = Math.round((origBalance * feeBps) / 10000);
        const newBalance = origBalance + feeMinor;
        const requiredMonthly = calculateRequiredMonthlyPaymentMinor(
          newBalance,
          newPromoAprBps,
          newPromoMonths,
        );
        const plannedMonthly =
          toNonNegInt(params.planned_monthly_payment_minor) || requiredMonthly;

        targetDebt.outstanding_balance_minor = newBalance;
        targetDebt.promo_apr_bps = newPromoAprBps;
        targetDebt.promo_expiry_date = newPromoExpiryDate;
        targetDebt.apr_bps =
          params.post_promo_apr_bps !== undefined
            ? postPromoAprBps
            : toNonNegInt(targetDebt.apr_bps, 2490);
        targetDebt.agreed_monthly_payment_minor = plannedMonthly;
      } else {
        const standaloneBalance = toNonNegInt(params.principal_minor);
        if (standaloneBalance > 0) {
          const feeMinor = Math.round((standaloneBalance * feeBps) / 10000);
          const newBalance = standaloneBalance + feeMinor;
          const requiredMonthly = calculateRequiredMonthlyPaymentMinor(
            newBalance,
            newPromoAprBps,
            newPromoMonths,
          );
          const plannedMonthly =
            toNonNegInt(params.planned_monthly_payment_minor) ||
            requiredMonthly;
          cloned.debts = [
            ...(cloned.debts || []),
            {
              id: `scenario-bt-${stepIndex}`,
              user_id: cloned.currentUserId,
              creditor: params.creditor || `${label} Balance Transfer`,
              debt_type: 'credit_card',
              repayment_structure: 'revolving',
              owner_scope: ownerScope,
              outstanding_balance_minor: newBalance,
              apr_bps: postPromoAprBps,
              promo_apr_bps: newPromoAprBps,
              promo_expiry_date: newPromoExpiryDate,
              min_monthly_payment_minor: Math.min(plannedMonthly, 2500),
              agreed_monthly_payment_minor: plannedMonthly,
              payment_day: 20,
              start_date: startDate,
              expected_completion_date: null,
              status: 'active',
            },
          ];
        }
      }

      assumptions.push(
        `Balance transfer card approval, granted credit limit, and ${(feeBps / 100).toFixed(2)}% transfer fee are unconfirmed assumptions until formally approved by the card issuer.`,
      );
      return;
    }

    case 'asset_sale': {
      const saleProceeds = toNonNegInt(params.sale_proceeds_minor);
      const sellingFees = toNonNegInt(params.selling_fees_minor);
      const netProceeds = Math.max(0, saleProceeds - sellingFees);
      const routeToSavings = params.route_to_savings === true;
      const monthlyCostSaved = toNonNegInt(params.monthly_cost_saved_minor);

      if (netProceeds > 0) {
        if (typeof params.apply_to_debt_id === 'string') {
          const targetDebt = findTargetDebt(
            cloned.debts || [],
            cloned.currentUserId,
            cloned.viewMode,
            params.apply_to_debt_id,
          );
          if (targetDebt) {
            const bal = toNonNegInt(targetDebt.outstanding_balance_minor);
            const applied = Math.min(bal, netProceeds);
            targetDebt.outstanding_balance_minor = bal - applied;
            if (targetDebt.outstanding_balance_minor === 0) {
              targetDebt.status = 'paid_off';
            }
            const leftover = netProceeds - applied;
            if (leftover > 0) {
              if (routeToSavings) {
                applySavingsDirectDelta(
                  cloned,
                  startMonthKey,
                  leftover,
                  assumptions,
                  baselineResult.startingSnapshot.savingsBalanceMinor,
                  startDate,
                  label,
                );
              } else {
                pushOneOffCashflow(
                  cloned,
                  startDate,
                  `${label} remaining proceeds`,
                  'inflow',
                  leftover,
                );
              }
            }
          } else {
            pushOneOffCashflow(cloned, startDate, label, 'inflow', netProceeds);
          }
        } else if (routeToSavings) {
          applySavingsDirectDelta(
            cloned,
            startMonthKey,
            netProceeds,
            assumptions,
            baselineResult.startingSnapshot.savingsBalanceMinor,
            startDate,
            label,
          );
        } else {
          pushOneOffCashflow(cloned, startDate, label, 'inflow', netProceeds);
          convertibleActions.push({
            kind: 'planned_event',
            title: label,
            event_type: 'income',
            direction: 'inflow',
            amount_minor: netProceeds,
            due_date: startDate,
            note: 'Converted from asset sale What-If scenario',
          });
        }
      }

      if (monthlyCostSaved > 0) {
        for (const mKey of horizonMonths) {
          if (mKey < startMonthKey) continue;
          const mo = ensureMonthlyOverride(cloned, mKey);
          mo.fixedExpenseDeltaMinor =
            (mo.fixedExpenseDeltaMinor || 0) - monthlyCostSaved;
        }
      }

      assumptions.push(
        `Estimated asset sale proceeds (£${toMajor(netProceeds).toFixed(2)}) and timing are unconfirmed until the buyer completes payment.`,
      );
      return;
    }

    case 'savings_change': {
      const baselineMonthlySavings =
        baselineResult.months[0]?.savingsContributionsMinor || 0;
      const deltaMinor =
        params.new_monthly_savings_minor !== undefined
          ? toNonNegInt(params.new_monthly_savings_minor) -
            baselineMonthlySavings
          : toSignedInt(params.monthly_savings_delta_minor);

      if (deltaMinor !== 0) {
        for (const mKey of horizonMonths) {
          if (mKey < startMonthKey) continue;
          const mo = ensureMonthlyOverride(cloned, mKey);
          mo.savingsDeltaMinor = (mo.savingsDeltaMinor || 0) + deltaMinor;
        }
      }

      assumptions.push(
        `Models an ongoing ${deltaMinor >= 0 ? '+' : '-'}£${toMajor(Math.abs(deltaMinor)).toFixed(2)}/mo change to monthly savings transfers starting ${startMonthKey}.`,
      );
      return;
    }

    case 'holiday': {
      const items = Array.isArray(params.items) ? params.items : [];
      const totalCost = toNonNegInt(params.total_cost_minor);
      const useSavings = toNonNegInt(params.use_savings_minor);
      const tempGroceriesDelta = toSignedInt(
        params.temporary_groceries_delta_minor,
      );
      const tempFuelDelta = toSignedInt(params.temporary_fuel_delta_minor);

      let totalHolidayMinor = 0;
      if (items.length > 0) {
        for (const item of items) {
          const amt = toNonNegInt(item.amount_minor);
          if (amt <= 0) continue;
          totalHolidayMinor += amt;
          const itemDate = resolveValidDate(item.date, startDate);
          pushOneOffCashflow(
            cloned,
            itemDate,
            `${label}: ${item.label || 'Holiday cost'}`,
            'outflow',
            amt,
          );
          convertibleActions.push({
            kind: 'planned_event',
            title: `${label}: ${item.label || 'Holiday cost'}`,
            event_type: 'holiday',
            direction: 'outflow',
            amount_minor: amt,
            due_date: itemDate,
            note: 'Converted from holiday What-If scenario',
          });
        }
      } else if (totalCost > 0) {
        totalHolidayMinor = totalCost;
        const cashPortion = Math.max(0, totalCost - useSavings);
        if (useSavings > 0) {
          applySavingsDirectDelta(
            cloned,
            startMonthKey,
            -Math.min(useSavings, totalCost),
            assumptions,
            baselineResult.startingSnapshot.savingsBalanceMinor,
            startDate,
            label,
          );
        }
        if (cashPortion > 0) {
          pushOneOffCashflow(cloned, startDate, label, 'outflow', cashPortion);
          convertibleActions.push({
            kind: 'planned_event',
            title: label,
            event_type: 'holiday',
            direction: 'outflow',
            amount_minor: cashPortion,
            due_date: startDate,
            note: 'Converted from holiday What-If scenario',
          });
        }
      }

      if (items.length > 0 && useSavings > 0 && totalHolidayMinor > 0) {
        const covered = Math.min(useSavings, totalHolidayMinor);
        applySavingsDirectDelta(
          cloned,
          startMonthKey,
          -covered,
          assumptions,
          baselineResult.startingSnapshot.savingsBalanceMinor,
          startDate,
          label,
        );
        pushOneOffCashflow(
          cloned,
          startDate,
          `${label} funded from savings`,
          'inflow',
          covered,
        );
      }

      const variableDelta = tempGroceriesDelta + tempFuelDelta;
      if (variableDelta !== 0) {
        const mo = ensureMonthlyOverride(cloned, startMonthKey);
        mo.variableExpenseDeltaMinor =
          (mo.variableExpenseDeltaMinor || 0) + variableDelta;
      }

      assumptions.push(
        `Temporary holiday adjustments apply strictly to ${startMonthKey}; standard monthly budgets remain untouched in all other months.`,
      );
      return;
    }

    case 'salary_change': {
      const monthlyNetDelta = toSignedInt(params.monthly_net_delta_minor);
      const oneOffBonus = toNonNegInt(params.one_off_bonus_minor);

      if (monthlyNetDelta !== 0) {
        for (const mKey of horizonMonths) {
          if (mKey < startMonthKey) continue;
          const mo = ensureMonthlyOverride(cloned, mKey);
          mo.incomeDeltaMinor = (mo.incomeDeltaMinor || 0) + monthlyNetDelta;
        }
      }
      if (oneOffBonus > 0) {
        pushOneOffCashflow(
          cloned,
          startDate,
          `${label} bonus`,
          'inflow',
          oneOffBonus,
        );
        convertibleActions.push({
          kind: 'planned_event',
          title: `${label} bonus`,
          event_type: 'income',
          direction: 'inflow',
          amount_minor: oneOffBonus,
          due_date: startDate,
          note: 'Converted from salary change What-If scenario',
        });
      }

      assumptions.push(
        'Net pay change is assumed to be post-tax (after Income Tax, National Insurance, pension, and student loan deductions) and unconfirmed until confirmed in writing.',
      );
      return;
    }

    case 'income_loss': {
      const durationMonths = Math.max(
        1,
        Math.min(36, toNonNegInt(params.duration_months, 3)),
      );
      const explicitReduction = toNonNegInt(
        params.monthly_income_reduction_minor,
      );
      const reductionBps = toNonNegInt(params.reduction_percent_bps);

      const startIdx = Math.max(0, horizonMonths.indexOf(startMonthKey));
      for (
        let i = startIdx;
        i < Math.min(horizonMonths.length, startIdx + durationMonths);
        i += 1
      ) {
        const mKey = horizonMonths[i];
        const baselineIncome =
          baselineResult.months[i]?.expectedIncomeMinor || 0;
        const monthlyCut =
          explicitReduction > 0
            ? explicitReduction
            : reductionBps > 0
              ? Math.round(
                  (baselineIncome * Math.min(10000, reductionBps)) / 10000,
                )
              : baselineIncome;

        if (monthlyCut > 0) {
          const mo = ensureMonthlyOverride(cloned, mKey);
          mo.incomeDeltaMinor = (mo.incomeDeltaMinor || 0) - monthlyCut;
        }
      }

      assumptions.push(
        `Stress-tests an income disruption lasting ${durationMonths} month(s) starting ${startMonthKey}; assumes no unconfirmed severance, state benefits, or insurance payouts unless explicitly added.`,
      );
      return;
    }

    case 'unexpected_repair': {
      const repairCost = toNonNegInt(
        params.repair_cost_minor ?? params.total_cost_minor,
      );
      const useSavings = toNonNegInt(params.use_savings_minor);
      const termMonths = toNonNegInt(params.term_months);
      const aprBps = toNonNegInt(params.apr_bps);

      const savingsCovered = Math.min(useSavings, repairCost);
      const remaining = Math.max(0, repairCost - savingsCovered);

      if (savingsCovered > 0) {
        applySavingsDirectDelta(
          cloned,
          startMonthKey,
          -savingsCovered,
          assumptions,
          baselineResult.startingSnapshot.savingsBalanceMinor,
          startDate,
          label,
        );
      }

      if (remaining > 0) {
        if (termMonths > 0) {
          addSimulatedFixedTermDebt(
            cloned,
            {
              idSuffix: `repair-${stepIndex}`,
              creditor: params.creditor || `${label} Payment Plan`,
              debtType: aprBps === 0 ? 'interest_free_instalment' : 'other',
              principalMinor: remaining,
              aprBps,
              termMonths,
              explicitMonthlyPaymentMinor: toNonNegInt(
                params.monthly_payment_minor,
              ),
              startDate,
              paymentDay: params.payment_day,
              ownerScope,
            },
            convertibleActions,
          );
        } else {
          pushOneOffCashflow(cloned, startDate, label, 'outflow', remaining);
          convertibleActions.push({
            kind: 'planned_event',
            title: label,
            event_type: 'one_off',
            direction: 'outflow',
            amount_minor: remaining,
            due_date: startDate,
            note: 'Converted from unexpected repair What-If scenario',
          });
        }
      }

      assumptions.push(
        `Repair estimate (£${toMajor(repairCost).toFixed(2)}) may change upon final contractor or garage invoice.`,
      );
      return;
    }

    case 'debt_consolidation': {
      const requestedIds = Array.isArray(params.debt_ids)
        ? new Set(params.debt_ids.filter((id) => typeof id === 'string'))
        : null;

      const consolidatedDebts: ForecastDebtInput[] = [];
      const keptDebts: ForecastDebtInput[] = [];

      for (const debt of cloned.debts || []) {
        const isActive =
          (debt.status || 'active').toLowerCase() === 'active' &&
          toNonNegInt(debt.outstanding_balance_minor) > 0;
        const inScope =
          cloned.viewMode === 'personal'
            ? debt.user_id === cloned.currentUserId
            : debt.user_id === cloned.currentUserId ||
              (debt.owner_scope || 'personal').toLowerCase() === 'household';

        const shouldConsolidate =
          isActive &&
          inScope &&
          (requestedIds ? requestedIds.has(debt.id) : true);

        if (shouldConsolidate) {
          consolidatedDebts.push(debt);
        } else {
          keptDebts.push(debt);
        }
      }

      const summedBalances = consolidatedDebts.reduce(
        (sum, d) => sum + toNonNegInt(d.outstanding_balance_minor),
        0,
      );
      const feeMinor = toNonNegInt(params.consolidation_fee_minor);
      const newPrincipal =
        summedBalances > 0
          ? summedBalances + feeMinor
          : toNonNegInt(params.principal_minor) + feeMinor;

      if (newPrincipal <= 0) {
        assumptions.push(
          'No active debts matched consolidation criteria; scenario produced zero changes.',
        );
        return;
      }

      const newAprBps = toNonNegInt(params.new_apr_bps ?? params.apr_bps, 790);
      const termMonths = toNonNegInt(params.term_months, 36);

      cloned.debts = keptDebts;
      addSimulatedFixedTermDebt(
        cloned,
        {
          idSuffix: `consolidation-${stepIndex}`,
          creditor: params.creditor || `${label} Consolidated Loan`,
          debtType: 'personal_loan',
          principalMinor: newPrincipal,
          aprBps: newAprBps,
          termMonths,
          explicitMonthlyPaymentMinor: toNonNegInt(
            params.monthly_payment_minor,
          ),
          startDate,
          paymentDay: params.payment_day,
          ownerScope,
        },
        convertibleActions,
      );

      assumptions.push(
        `Consolidating ${consolidatedDebts.length} debt(s) into a single ${(newAprBps / 100).toFixed(2)}% APR loan over ${termMonths} months requires formal lender approval and assumes existing credit lines are not re-borrowed.`,
      );
      return;
    }
  }
}

/**
 * Isolated What-If Scenario Simulator (PRD Milestone 7.3 & Rule F11).
 * Runs baseline and scenario projections side-by-side over 24+ months without
 * ever mutating real financial records or caller inputs.
 */
export function simulateWhatIfScenario(
  input: ScenarioSimulationInput,
): ScenarioSimulationResult {
  // Run unchanged baseline forecast first
  const baseline = calculateCashflowForecast(input.baselineInput);

  // Deep-clone baseline input so caller data is strictly immutable
  const scenarioInput = cloneForecastInput(input.baselineInput);
  const horizonMonths = buildHorizonMonthKeys(
    scenarioInput.startDate,
    scenarioInput.months,
  );
  const unconfirmedAssumptions: string[] = [];
  const convertibleActionsPreview: ConvertibleScenarioAction[] = [];

  if (input.scenarioType === 'composite') {
    const steps = Array.isArray(input.parameters.steps)
      ? input.parameters.steps
      : [];
    if (steps.length === 0) {
      unconfirmedAssumptions.push(
        'Composite scenario contained no sub-steps; scenario matches baseline exactly.',
      );
    }
    steps.forEach((step, idx) => {
      applySingleScenarioStep(
        step.scenario_type,
        step.name || `${input.scenarioName} #${idx + 1}`,
        step.parameters || {},
        scenarioInput,
        baseline,
        horizonMonths,
        unconfirmedAssumptions,
        convertibleActionsPreview,
        idx + 1,
      );
    });
  } else {
    applySingleScenarioStep(
      input.scenarioType,
      input.scenarioName,
      input.parameters || {},
      scenarioInput,
      baseline,
      horizonMonths,
      unconfirmedAssumptions,
      convertibleActionsPreview,
      1,
    );
  }

  unconfirmedAssumptions.push(
    'This What-If simulation is completely isolated and has not modified any real accounts, debts, budgets, or planned events.',
  );

  const scenario = calculateCashflowForecast(scenarioInput);

  // Build per-month side-by-side deltas
  const monthlyDeltas: ScenarioMonthlyDelta[] = baseline.months.map(
    (b, idx) => {
      const s = scenario.months[idx];
      const spendableDeltaMinor =
        s.closingSpendableBalanceMinor - b.closingSpendableBalanceMinor;
      const savingsDeltaMinor =
        s.closingSavingsBalanceMinor - b.closingSavingsBalanceMinor;
      const debtDeltaMinor =
        s.closingDebtBalanceMinor - b.closingDebtBalanceMinor;
      const netPositionDeltaMinor =
        s.netFinancialPositionMinor - b.netFinancialPositionMinor;
      const disposableDeltaMinor =
        s.monthlyDisposableIncomeMinor - b.monthlyDisposableIncomeMinor;

      return {
        month: b.month,
        baselineClosingSpendableMinor: b.closingSpendableBalanceMinor,
        baselineClosingSpendable: b.closingSpendableBalance,
        scenarioClosingSpendableMinor: s.closingSpendableBalanceMinor,
        scenarioClosingSpendable: s.closingSpendableBalance,
        spendableDeltaMinor,
        spendableDelta: toMajor(spendableDeltaMinor),
        savingsDeltaMinor,
        savingsDelta: toMajor(savingsDeltaMinor),
        debtDeltaMinor,
        debtDelta: toMajor(debtDeltaMinor),
        netPositionDeltaMinor,
        netPositionDelta: toMajor(netPositionDeltaMinor),
        disposableDeltaMinor,
        disposableDelta: toMajor(disposableDeltaMinor),
      };
    },
  );

  const endingSpendableDeltaMinor =
    scenario.endingSnapshot.spendableBalanceMinor -
    baseline.endingSnapshot.spendableBalanceMinor;
  const endingSavingsDeltaMinor =
    scenario.endingSnapshot.savingsBalanceMinor -
    baseline.endingSnapshot.savingsBalanceMinor;
  const endingDebtDeltaMinor =
    scenario.endingSnapshot.debtBalanceMinor -
    baseline.endingSnapshot.debtBalanceMinor;
  const endingNetFinancialPositionDeltaMinor =
    scenario.endingSnapshot.netFinancialPositionMinor -
    baseline.endingSnapshot.netFinancialPositionMinor;
  const totalInterestDeltaMinor =
    scenario.summary.totalDebtInterestPaidMinor -
    baseline.summary.totalDebtInterestPaidMinor;

  const firstMonthDisposableDeltaMinor =
    monthlyDeltas[0]?.disposableDeltaMinor ?? 0;
  const averageMonthlyDisposableDeltaMinor =
    monthlyDeltas.length > 0
      ? Math.round(
          monthlyDeltas.reduce((sum, d) => sum + d.disposableDeltaMinor, 0) /
            monthlyDeltas.length,
        )
      : 0;

  const lowestBalanceDeltaMinor =
    scenario.summary.lowestProjectedBalanceMinor -
    baseline.summary.lowestProjectedBalanceMinor;

  const baselineShortageMonthsCount = baseline.summary.shortageMonthsCount;
  const scenarioShortageMonthsCount = scenario.summary.shortageMonthsCount;
  const introducesNewCashShortage =
    scenarioShortageMonthsCount > baselineShortageMonthsCount;
  const resolvesCashShortage =
    baselineShortageMonthsCount > 0 && scenarioShortageMonthsCount === 0;

  const baselineShortageMonths = new Set(
    baseline.cashShortages.map((c) => c.month),
  );
  const firstNewShortage = scenario.cashShortages.find(
    (c) => !baselineShortageMonths.has(c.month),
  );

  return {
    mutatedRealData: false,
    scenarioId: input.scenarioId ?? null,
    scenarioName: input.scenarioName,
    scenarioType: input.scenarioType,
    viewMode: scenario.viewMode,
    mode: scenario.mode,
    monthsCount: scenario.monthsCount,
    startDate: scenario.startDate,
    endDate: scenario.endDate,
    baseline,
    scenario,
    comparison: {
      endingSpendableDeltaMinor,
      endingSpendableDelta: toMajor(endingSpendableDeltaMinor),
      endingSavingsDeltaMinor,
      endingSavingsDelta: toMajor(endingSavingsDeltaMinor),
      endingDebtDeltaMinor,
      endingDebtDelta: toMajor(endingDebtDeltaMinor),
      endingNetFinancialPositionDeltaMinor,
      endingNetFinancialPositionDelta: toMajor(
        endingNetFinancialPositionDeltaMinor,
      ),
      totalInterestDeltaMinor,
      totalInterestDelta: toMajor(totalInterestDeltaMinor),
      firstMonthDisposableDeltaMinor,
      firstMonthDisposableDelta: toMajor(firstMonthDisposableDeltaMinor),
      averageMonthlyDisposableDeltaMinor,
      averageMonthlyDisposableDelta: toMajor(
        averageMonthlyDisposableDeltaMinor,
      ),
      lowestBalanceBaselineMinor: baseline.summary.lowestProjectedBalanceMinor,
      lowestBalanceBaseline: baseline.summary.lowestProjectedBalance,
      lowestBalanceScenarioMinor: scenario.summary.lowestProjectedBalanceMinor,
      lowestBalanceScenario: scenario.summary.lowestProjectedBalance,
      lowestBalanceDeltaMinor,
      lowestBalanceDelta: toMajor(lowestBalanceDeltaMinor),
      baselineShortageMonthsCount,
      scenarioShortageMonthsCount,
      introducesNewCashShortage,
      resolvesCashShortage,
      firstNewShortageDate: firstNewShortage?.date ?? null,
      monthlyDeltas,
    },
    unconfirmedAssumptions,
    convertibleActionsPreview,
  };
}
