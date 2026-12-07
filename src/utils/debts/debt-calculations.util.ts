import {
  MaterializedPlannedEvent,
  PlannedEventScope,
  resolveEffectiveEventStatus,
} from '../calendar/calendar-materialization.util';
import {
  DebtOwnerScope,
  DebtStatus,
  DebtType,
  RepaymentStructure,
} from './debt-schema.util';
import { formatUtcDate, parseUtcDate } from '../common/payday-cycle.util';

export interface DebtCalculationInput {
  id: string;
  user_id: string;
  linked_account_id?: string | null;
  creditor: string;
  debt_type: DebtType;
  repayment_structure: RepaymentStructure;
  owner_scope: DebtOwnerScope;
  original_amount_minor: number;
  outstanding_balance_minor: number;
  credit_limit_minor?: number | null;
  apr_bps: number;
  promo_apr_bps?: number | null;
  promo_expiry_date?: string | null;
  min_monthly_payment_minor: number;
  agreed_monthly_payment_minor: number;
  payment_day?: number | null;
  expected_completion_date?: string | null;
  early_settlement_minor?: number | null;
  transfer_fee_bps?: number | null;
  status: DebtStatus;
}

export type PromoWarningWindow = '7d' | '30d' | '60d' | '90d' | null;

export interface DebtComputedMetrics {
  effectiveMonthlyPaymentMinor: number;
  effectiveMonthlyPayment: number;
  nextPaymentDueDate: string | null;
  utilizationPercent: number | null;
  isPromoActive: boolean;
  daysUntilPromoExpiry: number | null;
  monthsUntilPromoExpiry: number | null;
  requiredMonthlyToClearPromoMinor: number | null;
  requiredMonthlyToClearPromo: number | null;
  remainingBalanceAtPromoExpiryMinor: number | null;
  remainingBalanceAtPromoExpiry: number | null;
  willClearBeforePromoExpiry: boolean | null;
  promoWarningWindow: PromoWarningWindow;
  isPaymentInsufficientForInterest: boolean;
  remainingMonths: number | null;
  projectedPayoffDate: string | null;
  estimatedTotalInterestMinor: number | null;
  estimatedTotalInterest: number | null;
  estimatedTotalPayoffCostMinor: number | null;
  estimatedTotalPayoffCost: number | null;
  monthlyDisposableRecoveredMinor: number;
  monthlyDisposableRecovered: number;
}

export interface DebtPromoDeadlineSummary {
  debtId: string;
  creditor: string;
  ownerScope: DebtOwnerScope;
  promoExpiryDate: string;
  daysUntilPromoExpiry: number;
  monthsUntilPromoExpiry: number;
  outstandingBalanceMinor: number;
  outstandingBalance: number;
  currentMonthlyPaymentMinor: number;
  currentMonthlyPayment: number;
  requiredMonthlyToClearPromoMinor: number;
  requiredMonthlyToClearPromo: number;
  remainingBalanceAtPromoExpiryMinor: number;
  remainingBalanceAtPromoExpiry: number;
  willClearBeforePromoExpiry: boolean;
  standardAprBps: number;
  promoWarningWindow: PromoWarningWindow;
}

export interface DebtPayoffMilestone {
  debtId: string;
  creditor: string;
  debtType: DebtType;
  repaymentStructure: RepaymentStructure;
  ownerScope: DebtOwnerScope;
  completionDate: string;
  remainingMonths: number;
  monthlyDisposableRecoveredMinor: number;
  monthlyDisposableRecovered: number;
}

export interface DebtPortfolioSummary<T extends DebtCalculationInput> {
  viewMode: 'personal' | 'household';
  asOfDate: string;
  activeCount: number;
  paidOffCount: number;
  totalOutstandingMinor: number;
  totalOutstanding: number;
  revolvingOutstandingMinor: number;
  revolvingOutstanding: number;
  fixedTermOutstandingMinor: number;
  fixedTermOutstanding: number;
  monthlyDebtCommitmentsMinor: number;
  monthlyDebtCommitments: number;
  totalEstimatedInterestMinor: number;
  totalEstimatedInterest: number;
  upcomingPromoDeadlines: DebtPromoDeadlineSummary[];
  upcomingPayoffMilestones: DebtPayoffMilestone[];
  debts: Array<T & { metrics: DebtComputedMetrics }>;
}

export interface DebtPaymentCycleRef {
  debt_id: string;
  payment_date: string;
}

export interface ExistingDebtPlannedEventKey {
  debt_id?: string | null;
  due_date: string;
  event_type?: string | null;
}

export interface MaterializedDebtPlannedEvent extends Omit<
  MaterializedPlannedEvent,
  'debt_id'
> {
  debt_id: string;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const MAX_AMORTIZATION_MONTHS = 360;

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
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

function diffDaysUtc(fromDateStr: string, toDateStr: string): number {
  const from = parseUtcDate(fromDateStr);
  const to = parseUtcDate(toDateStr);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

/**
 * Computes the next scheduled payment date on or after `todayDate` for an active debt.
 */
export function getNextDebtPaymentDate(
  debt: Pick<
    DebtCalculationInput,
    | 'status'
    | 'outstanding_balance_minor'
    | 'payment_day'
    | 'repayment_structure'
    | 'expected_completion_date'
  >,
  todayDate: string,
): string | null {
  if (debt.status !== 'active' || Number(debt.outstanding_balance_minor) <= 0) {
    return null;
  }
  const paymentDay = debt.payment_day;
  if (!paymentDay || paymentDay < 1 || paymentDay > 31) {
    return null;
  }

  const todayParsed = parseUtcDate(todayDate);
  if (!todayParsed) return null;

  const y = todayParsed.getUTCFullYear();
  const m = todayParsed.getUTCMonth();

  let candidate = buildClampedUtcDate(y, m, paymentDay);
  if (candidate < todayDate) {
    candidate = buildClampedUtcDate(y, m + 1, paymentDay);
  }

  if (
    debt.repayment_structure === 'fixed_term' &&
    debt.expected_completion_date &&
    candidate > debt.expected_completion_date
  ) {
    return null;
  }

  return candidate;
}

/**
 * Counts how many monthly payment dates remain within [todayDate, targetDate] inclusive.
 */
export function countPaymentCyclesUntilDate(
  todayDate: string,
  targetDate: string,
  paymentDay?: number | null,
): number {
  const start = parseUtcDate(todayDate);
  const end = parseUtcDate(targetDate);
  if (!start || !end || targetDate < todayDate) return 0;

  if (paymentDay && paymentDay >= 1 && paymentDay <= 31) {
    let count = 0;
    const startYear = start.getUTCFullYear();
    const startMonth = start.getUTCMonth();
    const maxMonths =
      (end.getUTCFullYear() - startYear) * 12 +
      (end.getUTCMonth() - startMonth) +
      2;

    for (let offset = 0; offset <= Math.min(maxMonths, 480); offset += 1) {
      const due = buildClampedUtcDate(
        startYear,
        startMonth + offset,
        paymentDay,
      );
      if (due < todayDate) continue;
      if (due > targetDate) break;
      count += 1;
    }
    return Math.max(1, count);
  }

  const monthDiff =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth());
  return Math.max(1, monthDiff);
}

/**
 * Computes the exact monthly payment in integer pence required to clear `balanceMinor`
 * over `months` payment cycles at `aprBps` (never under-rounding).
 */
export function calculateRequiredMonthlyPaymentMinor(
  balanceMinor: number,
  aprBps: number,
  months: number,
): number {
  const balance = Math.max(0, Math.round(balanceMinor));
  if (balance === 0) return 0;

  const cycles = Math.max(1, Math.round(months));
  const rateBps = Math.max(0, Math.round(aprBps));

  if (rateBps === 0) {
    return Math.ceil(balance / cycles);
  }

  const monthlyRate = rateBps / 120000;
  if (cycles === 1) {
    return balance + Math.round(balance * monthlyRate);
  }

  const rawPayment =
    (balance * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -cycles));
  return Math.ceil(rawPayment);
}

function classifyPromoWarningWindow(daysUntil: number): PromoWarningWindow {
  if (daysUntil <= 7) return '7d';
  if (daysUntil <= 30) return '30d';
  if (daysUntil <= 60) return '60d';
  if (daysUntil <= 90) return '90d';
  return null;
}

/**
 * Computes deterministic integer-pence metrics for a single debt:
 * - 0% / promotional payoff requirements (never assuming min payment clears promo!)
 * - Remaining balance left exposed at promotional expiry
 * - Month-by-month amortization with promo-to-standard APR transition
 * - Remaining months, projected payoff date, total estimated interest
 * - Monthly disposable income recovered when the debt finishes
 */
export function calculateDebtMetrics(
  debt: DebtCalculationInput,
  todayDate: string = formatUtcDate(new Date()),
): DebtComputedMetrics {
  const balanceMinor = Math.max(
    0,
    Math.round(Number(debt.outstanding_balance_minor || 0)),
  );
  const minMonthlyMinor = Math.max(
    0,
    Math.round(Number(debt.min_monthly_payment_minor || 0)),
  );
  const agreedMonthlyMinor = Math.max(
    0,
    Math.round(Number(debt.agreed_monthly_payment_minor || 0)),
  );
  const effectiveMonthlyPaymentMinor =
    agreedMonthlyMinor > 0 ? agreedMonthlyMinor : minMonthlyMinor;

  const isActive = debt.status === 'active' && balanceMinor > 0;
  const creditLimitMinor =
    debt.credit_limit_minor && Number(debt.credit_limit_minor) > 0
      ? Number(debt.credit_limit_minor)
      : null;
  const utilizationPercent =
    creditLimitMinor !== null
      ? Number(((balanceMinor / creditLimitMinor) * 100).toFixed(2))
      : null;

  const nextPaymentDueDate = getNextDebtPaymentDate(debt, todayDate);

  // Promo analysis
  const hasValidPromoDate = Boolean(
    debt.promo_expiry_date && parseUtcDate(debt.promo_expiry_date),
  );
  const isPromoActive =
    isActive &&
    debt.promo_apr_bps !== null &&
    debt.promo_apr_bps !== undefined &&
    hasValidPromoDate &&
    debt.promo_expiry_date! >= todayDate;

  let daysUntilPromoExpiry: number | null = null;
  let monthsUntilPromoExpiry: number | null = null;
  let requiredMonthlyToClearPromoMinor: number | null = null;
  let remainingBalanceAtPromoExpiryMinor: number | null = null;
  let willClearBeforePromoExpiry: boolean | null = null;
  let promoWarningWindow: PromoWarningWindow = null;

  if (isPromoActive && debt.promo_expiry_date) {
    daysUntilPromoExpiry = Math.max(
      0,
      diffDaysUtc(todayDate, debt.promo_expiry_date),
    );
    monthsUntilPromoExpiry = countPaymentCyclesUntilDate(
      todayDate,
      debt.promo_expiry_date,
      debt.payment_day,
    );
    const promoAprBps = Math.max(
      0,
      Math.round(Number(debt.promo_apr_bps ?? 0)),
    );
    requiredMonthlyToClearPromoMinor = calculateRequiredMonthlyPaymentMinor(
      balanceMinor,
      promoAprBps,
      monthsUntilPromoExpiry,
    );

    // Simulate exact remaining balance at promo expiry under current effective monthly payment
    let promoSimBalance = balanceMinor;
    for (let m = 0; m < monthsUntilPromoExpiry; m += 1) {
      if (promoSimBalance <= 0) break;
      const interest = Math.round((promoSimBalance * promoAprBps) / 120000);
      const payment = Math.min(
        promoSimBalance + interest,
        effectiveMonthlyPaymentMinor,
      );
      promoSimBalance = Math.max(0, promoSimBalance + interest - payment);
    }

    remainingBalanceAtPromoExpiryMinor = promoSimBalance;
    willClearBeforePromoExpiry = promoSimBalance === 0;
    promoWarningWindow = classifyPromoWarningWindow(daysUntilPromoExpiry);
  }

  // Amortization simulation for active debts
  let isPaymentInsufficientForInterest = false;
  let remainingMonths: number | null = isActive ? null : 0;
  let projectedPayoffDate: string | null = isActive
    ? null
    : (debt.expected_completion_date ?? null);
  let estimatedTotalInterestMinor: number | null = isActive ? null : 0;
  let estimatedTotalPayoffCostMinor: number | null = isActive ? null : 0;

  if (isActive) {
    const todayParsed = parseUtcDate(todayDate)!;
    const anchorDay = debt.payment_day ?? todayParsed.getUTCDate();
    const standardAprBps = Math.max(0, Math.round(Number(debt.apr_bps || 0)));

    if (effectiveMonthlyPaymentMinor <= 0) {
      isPaymentInsufficientForInterest = true;
    } else {
      let simBalance = balanceMinor;
      let totalInterest = 0;
      let months = 0;
      let lastSimDate = todayDate;

      while (simBalance > 0 && months < MAX_AMORTIZATION_MONTHS) {
        months += 1;
        lastSimDate = buildClampedUtcDate(
          todayParsed.getUTCFullYear(),
          todayParsed.getUTCMonth() + months,
          anchorDay,
        );

        const inPromoMonth =
          debt.promo_apr_bps !== null &&
          debt.promo_apr_bps !== undefined &&
          Boolean(debt.promo_expiry_date) &&
          lastSimDate <= debt.promo_expiry_date!;
        const activeAprBps = inPromoMonth
          ? Math.max(0, Math.round(Number(debt.promo_apr_bps ?? 0)))
          : standardAprBps;

        const monthlyInterest = Math.round(
          (simBalance * activeAprBps) / 120000,
        );

        if (effectiveMonthlyPaymentMinor <= monthlyInterest) {
          isPaymentInsufficientForInterest = true;
          break;
        }

        const principalPaid = Math.min(
          simBalance,
          effectiveMonthlyPaymentMinor - monthlyInterest,
        );
        simBalance -= principalPaid;
        totalInterest += monthlyInterest;
      }

      if (!isPaymentInsufficientForInterest && simBalance === 0) {
        remainingMonths = months;
        projectedPayoffDate =
          debt.repayment_structure === 'fixed_term' &&
          debt.expected_completion_date &&
          debt.expected_completion_date >= todayDate
            ? debt.expected_completion_date
            : lastSimDate;
        estimatedTotalInterestMinor = totalInterest;
        estimatedTotalPayoffCostMinor = balanceMinor + totalInterest;
      } else if (
        debt.repayment_structure === 'fixed_term' &&
        debt.expected_completion_date &&
        debt.expected_completion_date >= todayDate
      ) {
        projectedPayoffDate = debt.expected_completion_date;
        remainingMonths = countPaymentCyclesUntilDate(
          todayDate,
          debt.expected_completion_date,
          debt.payment_day,
        );
      }
    }
  }

  const monthlyDisposableRecoveredMinor = isActive
    ? effectiveMonthlyPaymentMinor
    : 0;

  return {
    effectiveMonthlyPaymentMinor,
    effectiveMonthlyPayment: toMajor(effectiveMonthlyPaymentMinor),
    nextPaymentDueDate,
    utilizationPercent,
    isPromoActive,
    daysUntilPromoExpiry,
    monthsUntilPromoExpiry,
    requiredMonthlyToClearPromoMinor,
    requiredMonthlyToClearPromo:
      requiredMonthlyToClearPromoMinor !== null
        ? toMajor(requiredMonthlyToClearPromoMinor)
        : null,
    remainingBalanceAtPromoExpiryMinor,
    remainingBalanceAtPromoExpiry:
      remainingBalanceAtPromoExpiryMinor !== null
        ? toMajor(remainingBalanceAtPromoExpiryMinor)
        : null,
    willClearBeforePromoExpiry,
    promoWarningWindow,
    isPaymentInsufficientForInterest,
    remainingMonths,
    projectedPayoffDate,
    estimatedTotalInterestMinor,
    estimatedTotalInterest:
      estimatedTotalInterestMinor !== null
        ? toMajor(estimatedTotalInterestMinor)
        : null,
    estimatedTotalPayoffCostMinor,
    estimatedTotalPayoffCost:
      estimatedTotalPayoffCostMinor !== null
        ? toMajor(estimatedTotalPayoffCostMinor)
        : null,
    monthlyDisposableRecoveredMinor,
    monthlyDisposableRecovered: toMajor(monthlyDisposableRecoveredMinor),
  };
}

/**
 * Aggregates active/historical debt portfolio metrics strictly respecting
 * Personal (caller's own debts only) vs Household (all RLS-visible debts) view isolation.
 */
export function calculateDebtPortfolioSummary<T extends DebtCalculationInput>(
  debts: T[],
  viewMode: 'personal' | 'household',
  currentUserId: string,
  todayDate: string = formatUtcDate(new Date()),
): DebtPortfolioSummary<T> {
  const scopedDebts =
    viewMode === 'personal'
      ? debts.filter((d) => d.user_id === currentUserId)
      : debts;

  let activeCount = 0;
  let paidOffCount = 0;
  let totalOutstandingMinor = 0;
  let revolvingOutstandingMinor = 0;
  let fixedTermOutstandingMinor = 0;
  let monthlyDebtCommitmentsMinor = 0;
  let totalEstimatedInterestMinor = 0;

  const upcomingPromoDeadlines: DebtPromoDeadlineSummary[] = [];
  const upcomingPayoffMilestones: DebtPayoffMilestone[] = [];
  const enriched: Array<T & { metrics: DebtComputedMetrics }> = [];

  for (const debt of scopedDebts) {
    const metrics = calculateDebtMetrics(debt, todayDate);
    enriched.push({ ...debt, metrics });

    if (debt.status === 'paid_off') {
      paidOffCount += 1;
      continue;
    }

    if (debt.status !== 'active') {
      continue;
    }

    activeCount += 1;
    const balanceMinor = Math.max(
      0,
      Math.round(Number(debt.outstanding_balance_minor || 0)),
    );
    totalOutstandingMinor += balanceMinor;

    if (debt.repayment_structure === 'revolving') {
      revolvingOutstandingMinor += balanceMinor;
    } else {
      fixedTermOutstandingMinor += balanceMinor;
    }

    monthlyDebtCommitmentsMinor += metrics.effectiveMonthlyPaymentMinor;
    if (metrics.estimatedTotalInterestMinor !== null) {
      totalEstimatedInterestMinor += metrics.estimatedTotalInterestMinor;
    }

    if (
      metrics.isPromoActive &&
      debt.promo_expiry_date &&
      metrics.daysUntilPromoExpiry !== null &&
      metrics.monthsUntilPromoExpiry !== null &&
      metrics.requiredMonthlyToClearPromoMinor !== null &&
      metrics.remainingBalanceAtPromoExpiryMinor !== null &&
      metrics.willClearBeforePromoExpiry !== null
    ) {
      upcomingPromoDeadlines.push({
        debtId: debt.id,
        creditor: debt.creditor,
        ownerScope: debt.owner_scope,
        promoExpiryDate: debt.promo_expiry_date,
        daysUntilPromoExpiry: metrics.daysUntilPromoExpiry,
        monthsUntilPromoExpiry: metrics.monthsUntilPromoExpiry,
        outstandingBalanceMinor: balanceMinor,
        outstandingBalance: toMajor(balanceMinor),
        currentMonthlyPaymentMinor: metrics.effectiveMonthlyPaymentMinor,
        currentMonthlyPayment: metrics.effectiveMonthlyPayment,
        requiredMonthlyToClearPromoMinor:
          metrics.requiredMonthlyToClearPromoMinor,
        requiredMonthlyToClearPromo: toMajor(
          metrics.requiredMonthlyToClearPromoMinor,
        ),
        remainingBalanceAtPromoExpiryMinor:
          metrics.remainingBalanceAtPromoExpiryMinor,
        remainingBalanceAtPromoExpiry: toMajor(
          metrics.remainingBalanceAtPromoExpiryMinor,
        ),
        willClearBeforePromoExpiry: metrics.willClearBeforePromoExpiry,
        standardAprBps: debt.apr_bps,
        promoWarningWindow: metrics.promoWarningWindow,
      });
    }

    if (metrics.projectedPayoffDate && metrics.remainingMonths !== null) {
      upcomingPayoffMilestones.push({
        debtId: debt.id,
        creditor: debt.creditor,
        debtType: debt.debt_type,
        repaymentStructure: debt.repayment_structure,
        ownerScope: debt.owner_scope,
        completionDate: metrics.projectedPayoffDate,
        remainingMonths: metrics.remainingMonths,
        monthlyDisposableRecoveredMinor:
          metrics.monthlyDisposableRecoveredMinor,
        monthlyDisposableRecovered: metrics.monthlyDisposableRecovered,
      });
    }
  }

  upcomingPromoDeadlines.sort((a, b) =>
    a.promoExpiryDate.localeCompare(b.promoExpiryDate),
  );
  upcomingPayoffMilestones.sort((a, b) =>
    a.completionDate.localeCompare(b.completionDate),
  );

  return {
    viewMode,
    asOfDate: todayDate,
    activeCount,
    paidOffCount,
    totalOutstandingMinor,
    totalOutstanding: toMajor(totalOutstandingMinor),
    revolvingOutstandingMinor,
    revolvingOutstanding: toMajor(revolvingOutstandingMinor),
    fixedTermOutstandingMinor,
    fixedTermOutstanding: toMajor(fixedTermOutstandingMinor),
    monthlyDebtCommitmentsMinor,
    monthlyDebtCommitments: toMajor(monthlyDebtCommitmentsMinor),
    totalEstimatedInterestMinor,
    totalEstimatedInterest: toMajor(totalEstimatedInterestMinor),
    upcomingPromoDeadlines,
    upcomingPayoffMilestones,
    debts: enriched,
  };
}

/**
 * Computes unpaid active debt payments due in [todayDate, nextPaydayDate) for
 * Safe-to-Spend v2, excluding debts already paid in the current cycle (Rule F8).
 */
export function calculateUpcomingDebtPaymentsBeforePaydayMinor(
  debts: DebtCalculationInput[],
  cyclePayments: DebtPaymentCycleRef[],
  cycleStartDate: string,
  nextPaydayDate: string,
  todayDate: string,
): number {
  const paidDebtIdsInCycle = new Set<string>();
  for (const payment of cyclePayments) {
    if (
      payment.payment_date >= cycleStartDate &&
      payment.payment_date < nextPaydayDate
    ) {
      paidDebtIdsInCycle.add(payment.debt_id);
    }
  }

  let upcomingMinor = 0;

  for (const debt of debts) {
    if (debt.status !== 'active') continue;
    const balanceMinor = Math.max(
      0,
      Math.round(Number(debt.outstanding_balance_minor || 0)),
    );
    if (balanceMinor <= 0) continue;
    if (paidDebtIdsInCycle.has(debt.id)) continue;

    const effectivePaymentMinor =
      Number(debt.agreed_monthly_payment_minor || 0) > 0
        ? Math.round(Number(debt.agreed_monthly_payment_minor))
        : Math.round(Number(debt.min_monthly_payment_minor || 0));
    if (effectivePaymentMinor <= 0) continue;

    const nextDueDate = getNextDebtPaymentDate(debt, todayDate);
    if (!nextDueDate) continue;

    if (nextDueDate >= todayDate && nextDueDate < nextPaydayDate) {
      upcomingMinor += Math.min(balanceMinor, effectivePaymentMinor);
    }
  }

  return upcomingMinor;
}

/**
 * Materializes virtual Financial Calendar events for active debts across [rangeStart, rangeEnd]:
 * - Monthly credit_card_payment / loan_repayment outflows (stopping fixed-term loans after expected_completion_date)
 * - Promotional expiry milestones (promo_expiry)
 * - Loan completion milestones (loan_completion)
 * Skips any (debt_id, due_date, event_type) already persisted in planned_events (Rule F8).
 */
export function materializeDebtEventsInRange(
  debts: DebtCalculationInput[],
  rangeStart: string,
  rangeEnd: string,
  existingEvents: ExistingDebtPlannedEventKey[] = [],
  todayDate: string = formatUtcDate(new Date()),
): MaterializedDebtPlannedEvent[] {
  const start = parseUtcDate(rangeStart);
  const end = parseUtcDate(rangeEnd);
  if (!start || !end || rangeStart > rangeEnd) return [];

  const persistedKeys = new Set<string>();
  for (const ev of existingEvents) {
    if (ev.debt_id && ev.due_date) {
      persistedKeys.add(`${ev.debt_id}:${ev.due_date}:${ev.event_type || '*'}`);
      persistedKeys.add(`${ev.debt_id}:${ev.due_date}:*`);
    }
  }

  const events: MaterializedDebtPlannedEvent[] = [];

  for (const debt of debts) {
    if (debt.status !== 'active') continue;
    const balanceMinor = Math.max(
      0,
      Math.round(Number(debt.outstanding_balance_minor || 0)),
    );
    if (balanceMinor <= 0) continue;

    const scope: PlannedEventScope =
      debt.owner_scope === 'household' ? 'shared' : 'private';
    const effectivePaymentMinor =
      Number(debt.agreed_monthly_payment_minor || 0) > 0
        ? Math.round(Number(debt.agreed_monthly_payment_minor))
        : Math.round(Number(debt.min_monthly_payment_minor || 0));

    // 1. Scheduled monthly repayments
    if (
      debt.payment_day &&
      debt.payment_day >= 1 &&
      debt.payment_day <= 31 &&
      effectivePaymentMinor > 0
    ) {
      const paymentEventType =
        debt.repayment_structure === 'revolving'
          ? 'credit_card_payment'
          : 'loan_repayment';
      const totalMonths =
        (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
        (end.getUTCMonth() - start.getUTCMonth()) +
        1;

      for (let offset = 0; offset <= Math.min(totalMonths, 120); offset += 1) {
        const dueDate = buildClampedUtcDate(
          start.getUTCFullYear(),
          start.getUTCMonth() + offset,
          debt.payment_day,
        );
        if (dueDate < rangeStart || dueDate > rangeEnd) continue;
        if (
          debt.repayment_structure === 'fixed_term' &&
          debt.expected_completion_date &&
          dueDate > debt.expected_completion_date
        ) {
          break;
        }

        if (
          persistedKeys.has(`${debt.id}:${dueDate}:${paymentEventType}`) ||
          persistedKeys.has(`${debt.id}:${dueDate}:*`)
        ) {
          continue;
        }

        events.push({
          id: `virtual-debt-pay-${debt.id}-${dueDate}`,
          isVirtual: true,
          user_id: debt.user_id,
          account_id: debt.linked_account_id ?? null,
          category_id: null,
          recurring_id: null,
          income_source_id: null,
          debt_id: debt.id,
          reconciled_transaction_id: null,
          title: `${debt.creditor} Payment`,
          event_type: paymentEventType,
          direction: 'outflow',
          amount_minor: Math.min(balanceMinor, effectivePaymentMinor),
          due_date: dueDate,
          status: resolveEffectiveEventStatus('planned', dueDate, todayDate),
          responsibility_type:
            debt.owner_scope === 'household'
              ? 'agreed_responsibility'
              : 'personal',
          scope,
          note: null,
        });
      }
    }

    // 2. Promotional APR expiry milestone
    if (
      debt.promo_expiry_date &&
      debt.promo_expiry_date >= rangeStart &&
      debt.promo_expiry_date <= rangeEnd &&
      !persistedKeys.has(`${debt.id}:${debt.promo_expiry_date}:promo_expiry`)
    ) {
      events.push({
        id: `virtual-debt-promo-${debt.id}-${debt.promo_expiry_date}`,
        isVirtual: true,
        user_id: debt.user_id,
        account_id: debt.linked_account_id ?? null,
        category_id: null,
        recurring_id: null,
        income_source_id: null,
        debt_id: debt.id,
        reconciled_transaction_id: null,
        title: `${debt.creditor} Promo Rate Ends`,
        event_type: 'promo_expiry',
        direction: 'milestone',
        amount_minor: 0,
        due_date: debt.promo_expiry_date,
        status: resolveEffectiveEventStatus(
          'planned',
          debt.promo_expiry_date,
          todayDate,
        ),
        responsibility_type:
          debt.owner_scope === 'household'
            ? 'agreed_responsibility'
            : 'personal',
        scope,
        note: null,
      });
    }

    // 3. Fixed-term loan completion milestone
    if (
      debt.expected_completion_date &&
      debt.expected_completion_date >= rangeStart &&
      debt.expected_completion_date <= rangeEnd &&
      !persistedKeys.has(
        `${debt.id}:${debt.expected_completion_date}:loan_completion`,
      )
    ) {
      events.push({
        id: `virtual-debt-complete-${debt.id}-${debt.expected_completion_date}`,
        isVirtual: true,
        user_id: debt.user_id,
        account_id: debt.linked_account_id ?? null,
        category_id: null,
        recurring_id: null,
        income_source_id: null,
        debt_id: debt.id,
        reconciled_transaction_id: null,
        title: `${debt.creditor} Payoff Complete`,
        event_type: 'loan_completion',
        direction: 'milestone',
        amount_minor: 0,
        due_date: debt.expected_completion_date,
        status: resolveEffectiveEventStatus(
          'planned',
          debt.expected_completion_date,
          todayDate,
        ),
        responsibility_type:
          debt.owner_scope === 'household'
            ? 'agreed_responsibility'
            : 'personal',
        scope,
        note: null,
      });
    }
  }

  return events.sort((a, b) => a.due_date.localeCompare(b.due_date));
}
