import {
  calculateDebtMetrics,
  calculateRequiredMonthlyPaymentMinor,
} from './debt-calculations.util';
import { formatUtcDate, parseUtcDate } from '../common/payday-cycle.util';

export const DEFAULT_POST_PROMO_APR_BPS = 2490; // 24.90% typical UK card revert rate
const MAX_PROMO_MONTHS = 60;
const MAX_SIM_MONTHS = 360;

export interface BalanceTransferSimulationInput {
  debtId?: string | null;
  creditor?: string;
  outstandingBalanceMinor: number;
  currentAprBps: number;
  currentPromoAprBps?: number | null;
  currentPromoExpiryDate?: string | null;
  currentMonthlyPaymentMinor: number;
  transferFeeBps: number;
  newPromoAprBps?: number;
  newPromoMonths: number;
  postPromoAprBps?: number | null;
  plannedMonthlyPaymentMinor?: number | null;
  availableSavingsMinor?: number | null;
  protectedEmergencySavingsMinor?: number | null;
  monthlyDisposableIncomeMinor?: number | null;
  todayDate?: string;
}

export interface BalanceTransferOfferSummary {
  originalBalanceMinor: number;
  originalBalance: number;
  transferFeeBps: number;
  transferFeePercent: number;
  transferFeeMinor: number;
  transferFee: number;
  newOutstandingBalanceMinor: number;
  newOutstandingBalance: number;
  newPromoAprBps: number;
  newPromoAprPercent: number;
  newPromoMonths: number;
  newPromoExpiryDate: string;
  postPromoAprBps: number;
  postPromoAprPercent: number;
  requiredMonthlyToClearPromoMinor: number;
  requiredMonthlyToClearPromo: number;
  plannedMonthlyPaymentMinor: number;
  plannedMonthlyPayment: number;
  willClearBeforeNewPromoExpiry: boolean;
  remainingBalanceAtNewPromoExpiryMinor: number;
  remainingBalanceAtNewPromoExpiry: number;
  isPaymentInsufficientPostPromo: boolean;
  projectedPayoffMonths: number | null;
  projectedPayoffDate: string | null;
  estimatedTotalInterestMinor: number | null;
  estimatedTotalInterest: number | null;
  totalEstimatedCostMinor: number | null;
  totalEstimatedCost: number | null;
  netCostAbovePrincipalMinor: number | null;
  netCostAbovePrincipal: number | null;
  monthlyCashflowDeltaMinor: number;
  monthlyCashflowDelta: number;
  savingsImpactMinor: number;
  savingsImpact: number;
}

export interface BalanceTransferSimulationResult {
  mutatedRealData: false;
  asOfDate: string;
  sourceDebtId: string | null;
  creditor: string;
  transferOffer: BalanceTransferOfferSummary;
  comparisons: {
    keepCurrentPath: {
      currentMonthlyPaymentMinor: number;
      currentMonthlyPayment: number;
      remainingMonths: number | null;
      projectedPayoffDate: string | null;
      isPaymentInsufficientForInterest: boolean;
      estimatedTotalInterestMinor: number | null;
      estimatedTotalInterest: number | null;
      totalEstimatedCostMinor: number | null;
      totalEstimatedCost: number | null;
      netSavingsByTransferringMinor: number | null;
      netSavingsByTransferring: number | null;
    };
    balanceTransfer: {
      transferFeeMinor: number;
      transferFee: number;
      estimatedPostPromoInterestMinor: number | null;
      estimatedPostPromoInterest: number | null;
      netCostAbovePrincipalMinor: number | null;
      netCostAbovePrincipal: number | null;
      totalEstimatedCostMinor: number | null;
      totalEstimatedCost: number | null;
      requiredMonthlyPaymentMinor: number;
      requiredMonthlyPayment: number;
      plannedMonthlyPaymentMinor: number;
      plannedMonthlyPayment: number;
      monthlyCashflowDeltaMinor: number;
      monthlyCashflowDelta: number;
      savingsImpactMinor: number;
      savingsImpact: number;
      willClearBeforeNewPromoExpiry: boolean;
    };
    payOffFromSavings: {
      upfrontCashRequiredMinor: number;
      upfrontCashRequired: number;
      availableSavingsMinor: number;
      availableSavings: number;
      protectedEmergencySavingsMinor: number;
      protectedEmergencySavings: number;
      nonEmergencySavingsMinor: number;
      nonEmergencySavings: number;
      canAffordFromTotalSavings: boolean;
      canAffordWithoutTouchingEmergencyFund: boolean;
      remainingSavingsAfterPayoffMinor: number;
      remainingSavingsAfterPayoff: number;
      emergencyFundShortfallMinor: number;
      emergencyFundShortfall: number;
      totalInterestAndFeeCostMinor: number;
      totalInterestAndFeeCost: number;
      monthlyCashflowFreedMinor: number;
      monthlyCashflowFreed: number;
      costSavedVsTransferMinor: number | null;
      costSavedVsTransfer: number | null;
    };
    payOffFromMonthlyIncome: {
      targetMonths: number;
      requiredMonthlyPaymentMinor: number;
      requiredMonthlyPayment: number;
      estimatedTotalInterestMinor: number;
      estimatedTotalInterest: number;
      totalEstimatedCostMinor: number;
      totalEstimatedCost: number;
      monthlyCashflowDeltaMinor: number;
      monthlyCashflowDelta: number;
      isAffordableWithinDisposable: boolean | null;
      costDeltaVsTransferMinor: number | null;
      costDeltaVsTransfer: number | null;
    };
  };
  unconfirmedAssumptions: string[];
}

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function getMaxDaysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function addMonthsUtc(dateStr: string, months: number): string {
  const parsed = parseUtcDate(dateStr)!;
  const ref = new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth() + months, 1),
  );
  const targetYear = ref.getUTCFullYear();
  const targetMonth = ref.getUTCMonth();
  const clampedDay = Math.min(
    parsed.getUTCDate(),
    getMaxDaysInUtcMonth(targetYear, targetMonth),
  );
  return formatUtcDate(new Date(Date.UTC(targetYear, targetMonth, clampedDay)));
}

/**
 * Deterministic 0% balance transfer simulator (PRD Section 8 & Milestone 6.3).
 * Never mutates real accounts, debts, or savings, and always returns explicit
 * unconfirmed assumptions (never assuming credit card approval).
 */
export function simulateBalanceTransfer(
  input: BalanceTransferSimulationInput,
): BalanceTransferSimulationResult {
  const todayDate = input.todayDate ?? formatUtcDate(new Date());
  if (!parseUtcDate(todayDate)) {
    throw new Error('Invalid todayDate. Expected YYYY-MM-DD.');
  }

  const originalBalanceMinor = Math.round(input.outstandingBalanceMinor);
  if (!Number.isInteger(originalBalanceMinor) || originalBalanceMinor <= 0) {
    throw new Error('outstandingBalanceMinor must be a positive integer.');
  }

  const newPromoMonths = Math.round(input.newPromoMonths);
  if (
    !Number.isInteger(newPromoMonths) ||
    newPromoMonths < 1 ||
    newPromoMonths > MAX_PROMO_MONTHS
  ) {
    throw new Error(
      `newPromoMonths must be an integer between 1 and ${MAX_PROMO_MONTHS}.`,
    );
  }

  const transferFeeBps = Math.max(0, Math.round(input.transferFeeBps));
  const currentAprBps = Math.max(0, Math.round(input.currentAprBps));
  const newPromoAprBps = Math.max(0, Math.round(input.newPromoAprBps ?? 0));
  const usedDefaultPostPromoApr =
    input.postPromoAprBps === undefined || input.postPromoAprBps === null;
  const postPromoAprBps = Math.max(
    0,
    Math.round(
      input.postPromoAprBps ??
        (currentAprBps > 0 ? currentAprBps : DEFAULT_POST_PROMO_APR_BPS),
    ),
  );
  const currentMonthlyPaymentMinor = Math.max(
    0,
    Math.round(input.currentMonthlyPaymentMinor || 0),
  );

  // 1. Balance transfer offer math
  const transferFeeMinor = Math.round(
    (originalBalanceMinor * transferFeeBps) / 10000,
  );
  const newOutstandingBalanceMinor = originalBalanceMinor + transferFeeMinor;
  const newPromoExpiryDate = addMonthsUtc(todayDate, newPromoMonths);

  const requiredMonthlyToClearPromoMinor = calculateRequiredMonthlyPaymentMinor(
    newOutstandingBalanceMinor,
    newPromoAprBps,
    newPromoMonths,
  );

  const plannedMonthlyPaymentMinor =
    input.plannedMonthlyPaymentMinor !== undefined &&
    input.plannedMonthlyPaymentMinor !== null &&
    input.plannedMonthlyPaymentMinor > 0
      ? Math.round(input.plannedMonthlyPaymentMinor)
      : requiredMonthlyToClearPromoMinor;

  // Simulate month-by-month across new promo period and post-promo revert APR
  let simBalance = newOutstandingBalanceMinor;
  let totalTransferInterest = 0;
  let monthsElapsed = 0;
  let remainingBalanceAtNewPromoExpiryMinor = 0;
  let isPaymentInsufficientPostPromo = false;

  for (let m = 1; m <= newPromoMonths; m += 1) {
    if (simBalance <= 0) break;
    monthsElapsed = m;
    const interest = Math.round((simBalance * newPromoAprBps) / 120000);
    const payment = Math.min(simBalance + interest, plannedMonthlyPaymentMinor);
    simBalance = Math.max(0, simBalance + interest - payment);
    totalTransferInterest += interest;
  }

  remainingBalanceAtNewPromoExpiryMinor = simBalance;
  const willClearBeforeNewPromoExpiry =
    remainingBalanceAtNewPromoExpiryMinor === 0;

  while (simBalance > 0 && monthsElapsed < MAX_SIM_MONTHS) {
    monthsElapsed += 1;
    const interest = Math.round((simBalance * postPromoAprBps) / 120000);
    if (plannedMonthlyPaymentMinor <= interest) {
      isPaymentInsufficientPostPromo = true;
      break;
    }
    const principalPaid = Math.min(
      simBalance,
      plannedMonthlyPaymentMinor - interest,
    );
    simBalance -= principalPaid;
    totalTransferInterest += interest;
  }

  const transferCleared = !isPaymentInsufficientPostPromo && simBalance === 0;
  const transferEstimatedInterestMinor = transferCleared
    ? totalTransferInterest
    : null;
  const transferTotalCostMinor =
    transferEstimatedInterestMinor !== null
      ? newOutstandingBalanceMinor + transferEstimatedInterestMinor
      : null;
  const transferNetCostAbovePrincipalMinor =
    transferEstimatedInterestMinor !== null
      ? transferFeeMinor + transferEstimatedInterestMinor
      : null;
  const transferPayoffMonths = transferCleared ? monthsElapsed : null;
  const transferPayoffDate =
    transferPayoffMonths !== null
      ? addMonthsUtc(todayDate, transferPayoffMonths)
      : null;
  const monthlyCashflowDeltaMinor =
    plannedMonthlyPaymentMinor - currentMonthlyPaymentMinor;

  // 2. Comparison A: Keep current debt path unchanged
  const currentPathMetrics = calculateDebtMetrics(
    {
      id: input.debtId || 'simulated-source-debt',
      user_id: 'simulation',
      creditor: input.creditor || 'Current Debt',
      debt_type: 'credit_card',
      repayment_structure: 'revolving',
      owner_scope: 'personal',
      original_amount_minor: originalBalanceMinor,
      outstanding_balance_minor: originalBalanceMinor,
      apr_bps: currentAprBps,
      promo_apr_bps: input.currentPromoAprBps ?? null,
      promo_expiry_date: input.currentPromoExpiryDate ?? null,
      min_monthly_payment_minor: currentMonthlyPaymentMinor,
      agreed_monthly_payment_minor: currentMonthlyPaymentMinor,
      status: 'active',
    },
    todayDate,
  );

  const netSavingsByTransferringMinor =
    currentPathMetrics.estimatedTotalPayoffCostMinor !== null &&
    transferTotalCostMinor !== null
      ? currentPathMetrics.estimatedTotalPayoffCostMinor -
        transferTotalCostMinor
      : null;

  // 3. Comparison B: Pay off directly from savings
  const availableSavingsMinor = Math.max(
    0,
    Math.round(input.availableSavingsMinor ?? 0),
  );
  const protectedEmergencySavingsMinor = Math.min(
    availableSavingsMinor,
    Math.max(0, Math.round(input.protectedEmergencySavingsMinor ?? 0)),
  );
  const nonEmergencySavingsMinor = Math.max(
    0,
    availableSavingsMinor - protectedEmergencySavingsMinor,
  );
  const canAffordFromTotalSavings =
    availableSavingsMinor >= originalBalanceMinor;
  const canAffordWithoutTouchingEmergencyFund =
    nonEmergencySavingsMinor >= originalBalanceMinor;
  const remainingSavingsAfterPayoffMinor =
    availableSavingsMinor - originalBalanceMinor;
  const emergencyFundShortfallMinor = Math.max(
    0,
    protectedEmergencySavingsMinor -
      Math.max(0, remainingSavingsAfterPayoffMinor),
  );

  // 4. Comparison C: Pay off directly from monthly income over the same target horizon (newPromoMonths)
  const effectiveDirectIncomeAprBps =
    input.currentPromoAprBps !== null &&
    input.currentPromoAprBps !== undefined &&
    input.currentPromoExpiryDate &&
    input.currentPromoExpiryDate >= newPromoExpiryDate
      ? Math.max(0, Math.round(input.currentPromoAprBps))
      : currentAprBps;

  const directIncomeMonthlyMinor = calculateRequiredMonthlyPaymentMinor(
    originalBalanceMinor,
    effectiveDirectIncomeAprBps,
    newPromoMonths,
  );

  let directSimBalance = originalBalanceMinor;
  let directTotalInterestMinor = 0;
  for (let m = 1; m <= newPromoMonths && directSimBalance > 0; m += 1) {
    const simDate = addMonthsUtc(todayDate, m);
    const activeApr =
      input.currentPromoAprBps !== null &&
      input.currentPromoAprBps !== undefined &&
      input.currentPromoExpiryDate &&
      simDate <= input.currentPromoExpiryDate
        ? Math.max(0, Math.round(input.currentPromoAprBps))
        : currentAprBps;
    const interest = Math.round((directSimBalance * activeApr) / 120000);
    const payment = Math.min(
      directSimBalance + interest,
      directIncomeMonthlyMinor,
    );
    directSimBalance = Math.max(0, directSimBalance + interest - payment);
    directTotalInterestMinor += interest;
  }
  const directTotalCostMinor = originalBalanceMinor + directTotalInterestMinor;
  const directMonthlyDeltaMinor =
    directIncomeMonthlyMinor - currentMonthlyPaymentMinor;
  const isAffordableWithinDisposable =
    input.monthlyDisposableIncomeMinor !== undefined &&
    input.monthlyDisposableIncomeMinor !== null
      ? Math.round(input.monthlyDisposableIncomeMinor) >=
        Math.max(0, directMonthlyDeltaMinor)
      : null;
  const costDeltaVsTransferMinor =
    transferTotalCostMinor !== null
      ? directTotalCostMinor - transferTotalCostMinor
      : null;

  // 5. Explicit Unconfirmed Assumptions (PRD Section 8 — NEVER assume card approval!)
  const unconfirmedAssumptions: string[] = [
    'New balance transfer credit card approval is not guaranteed and depends on lender eligibility and credit checks.',
    'An approved credit limit is assumed to be high enough to cover the full transferred balance plus the transfer fee.',
    'The promotional rate assumes all monthly minimum payments are made on time and no new purchases invalidate promotional terms.',
  ];

  if (usedDefaultPostPromoApr) {
    unconfirmedAssumptions.push(
      `Post-promotional revert APR was estimated at ${(postPromoAprBps / 100).toFixed(2)}% because no target card standard APR was provided.`,
    );
  }

  if (!willClearBeforeNewPromoExpiry) {
    unconfirmedAssumptions.push(
      `At £${toMajor(plannedMonthlyPaymentMinor).toFixed(2)}/month, £${toMajor(remainingBalanceAtNewPromoExpiryMinor).toFixed(2)} will remain at ${newPromoExpiryDate} and accrue interest at ${(postPromoAprBps / 100).toFixed(2)}% APR.`,
    );
  }

  if (
    canAffordFromTotalSavings &&
    !canAffordWithoutTouchingEmergencyFund &&
    protectedEmergencySavingsMinor > 0
  ) {
    unconfirmedAssumptions.push(
      `Paying off directly from savings would reduce your protected emergency fund by £${toMajor(emergencyFundShortfallMinor).toFixed(2)}.`,
    );
  }

  return {
    mutatedRealData: false,
    asOfDate: todayDate,
    sourceDebtId: input.debtId ?? null,
    creditor: input.creditor || 'Balance Transfer Simulation',
    transferOffer: {
      originalBalanceMinor,
      originalBalance: toMajor(originalBalanceMinor),
      transferFeeBps,
      transferFeePercent: Number((transferFeeBps / 100).toFixed(2)),
      transferFeeMinor,
      transferFee: toMajor(transferFeeMinor),
      newOutstandingBalanceMinor,
      newOutstandingBalance: toMajor(newOutstandingBalanceMinor),
      newPromoAprBps,
      newPromoAprPercent: Number((newPromoAprBps / 100).toFixed(2)),
      newPromoMonths,
      newPromoExpiryDate,
      postPromoAprBps,
      postPromoAprPercent: Number((postPromoAprBps / 100).toFixed(2)),
      requiredMonthlyToClearPromoMinor,
      requiredMonthlyToClearPromo: toMajor(requiredMonthlyToClearPromoMinor),
      plannedMonthlyPaymentMinor,
      plannedMonthlyPayment: toMajor(plannedMonthlyPaymentMinor),
      willClearBeforeNewPromoExpiry,
      remainingBalanceAtNewPromoExpiryMinor,
      remainingBalanceAtNewPromoExpiry: toMajor(
        remainingBalanceAtNewPromoExpiryMinor,
      ),
      isPaymentInsufficientPostPromo,
      projectedPayoffMonths: transferPayoffMonths,
      projectedPayoffDate: transferPayoffDate,
      estimatedTotalInterestMinor: transferEstimatedInterestMinor,
      estimatedTotalInterest:
        transferEstimatedInterestMinor !== null
          ? toMajor(transferEstimatedInterestMinor)
          : null,
      totalEstimatedCostMinor: transferTotalCostMinor,
      totalEstimatedCost:
        transferTotalCostMinor !== null
          ? toMajor(transferTotalCostMinor)
          : null,
      netCostAbovePrincipalMinor: transferNetCostAbovePrincipalMinor,
      netCostAbovePrincipal:
        transferNetCostAbovePrincipalMinor !== null
          ? toMajor(transferNetCostAbovePrincipalMinor)
          : null,
      monthlyCashflowDeltaMinor,
      monthlyCashflowDelta: toMajor(monthlyCashflowDeltaMinor),
      savingsImpactMinor: 0,
      savingsImpact: 0,
    },
    comparisons: {
      keepCurrentPath: {
        currentMonthlyPaymentMinor,
        currentMonthlyPayment: toMajor(currentMonthlyPaymentMinor),
        remainingMonths: currentPathMetrics.remainingMonths,
        projectedPayoffDate: currentPathMetrics.projectedPayoffDate,
        isPaymentInsufficientForInterest:
          currentPathMetrics.isPaymentInsufficientForInterest,
        estimatedTotalInterestMinor:
          currentPathMetrics.estimatedTotalInterestMinor,
        estimatedTotalInterest: currentPathMetrics.estimatedTotalInterest,
        totalEstimatedCostMinor:
          currentPathMetrics.estimatedTotalPayoffCostMinor,
        totalEstimatedCost: currentPathMetrics.estimatedTotalPayoffCost,
        netSavingsByTransferringMinor,
        netSavingsByTransferring:
          netSavingsByTransferringMinor !== null
            ? toMajor(netSavingsByTransferringMinor)
            : null,
      },
      balanceTransfer: {
        transferFeeMinor,
        transferFee: toMajor(transferFeeMinor),
        estimatedPostPromoInterestMinor: transferEstimatedInterestMinor,
        estimatedPostPromoInterest:
          transferEstimatedInterestMinor !== null
            ? toMajor(transferEstimatedInterestMinor)
            : null,
        netCostAbovePrincipalMinor: transferNetCostAbovePrincipalMinor,
        netCostAbovePrincipal:
          transferNetCostAbovePrincipalMinor !== null
            ? toMajor(transferNetCostAbovePrincipalMinor)
            : null,
        totalEstimatedCostMinor: transferTotalCostMinor,
        totalEstimatedCost:
          transferTotalCostMinor !== null
            ? toMajor(transferTotalCostMinor)
            : null,
        requiredMonthlyPaymentMinor: requiredMonthlyToClearPromoMinor,
        requiredMonthlyPayment: toMajor(requiredMonthlyToClearPromoMinor),
        plannedMonthlyPaymentMinor,
        plannedMonthlyPayment: toMajor(plannedMonthlyPaymentMinor),
        monthlyCashflowDeltaMinor,
        monthlyCashflowDelta: toMajor(monthlyCashflowDeltaMinor),
        savingsImpactMinor: 0,
        savingsImpact: 0,
        willClearBeforeNewPromoExpiry,
      },
      payOffFromSavings: {
        upfrontCashRequiredMinor: originalBalanceMinor,
        upfrontCashRequired: toMajor(originalBalanceMinor),
        availableSavingsMinor,
        availableSavings: toMajor(availableSavingsMinor),
        protectedEmergencySavingsMinor,
        protectedEmergencySavings: toMajor(protectedEmergencySavingsMinor),
        nonEmergencySavingsMinor,
        nonEmergencySavings: toMajor(nonEmergencySavingsMinor),
        canAffordFromTotalSavings,
        canAffordWithoutTouchingEmergencyFund,
        remainingSavingsAfterPayoffMinor,
        remainingSavingsAfterPayoff: toMajor(remainingSavingsAfterPayoffMinor),
        emergencyFundShortfallMinor,
        emergencyFundShortfall: toMajor(emergencyFundShortfallMinor),
        totalInterestAndFeeCostMinor: 0,
        totalInterestAndFeeCost: 0,
        monthlyCashflowFreedMinor: currentMonthlyPaymentMinor,
        monthlyCashflowFreed: toMajor(currentMonthlyPaymentMinor),
        costSavedVsTransferMinor: transferNetCostAbovePrincipalMinor,
        costSavedVsTransfer:
          transferNetCostAbovePrincipalMinor !== null
            ? toMajor(transferNetCostAbovePrincipalMinor)
            : null,
      },
      payOffFromMonthlyIncome: {
        targetMonths: newPromoMonths,
        requiredMonthlyPaymentMinor: directIncomeMonthlyMinor,
        requiredMonthlyPayment: toMajor(directIncomeMonthlyMinor),
        estimatedTotalInterestMinor: directTotalInterestMinor,
        estimatedTotalInterest: toMajor(directTotalInterestMinor),
        totalEstimatedCostMinor: directTotalCostMinor,
        totalEstimatedCost: toMajor(directTotalCostMinor),
        monthlyCashflowDeltaMinor: directMonthlyDeltaMinor,
        monthlyCashflowDelta: toMajor(directMonthlyDeltaMinor),
        isAffordableWithinDisposable,
        costDeltaVsTransferMinor,
        costDeltaVsTransfer:
          costDeltaVsTransferMinor !== null
            ? toMajor(costDeltaVsTransferMinor)
            : null,
      },
    },
    unconfirmedAssumptions,
  };
}
