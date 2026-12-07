export type AccountPurpose =
  | 'spending'
  | 'savings'
  | 'emergency_fund'
  | 'credit_card'
  | 'investment';

export type AccountInstitution =
  | 'hsbc'
  | 'chase'
  | 'revolut'
  | 'lloyds'
  | 'monzo'
  | 'other';

export type JointContributionMode = 'equal' | 'percentage' | 'fixed';

export const VALID_ACCOUNT_PURPOSES = new Set<string>([
  'spending',
  'savings',
  'emergency_fund',
  'credit_card',
  'investment',
]);

export const NON_SPENDABLE_ACCOUNT_PURPOSES = new Set<string>([
  'savings',
  'emergency_fund',
  'credit_card',
  'investment',
]);

const NON_SPENDABLE_LEGACY_TYPES = new Set<string>([
  'credit',
  'credit_card',
  'savings',
  'investment',
  'isa',
]);

export const VALID_ACCOUNT_INSTITUTIONS = new Set<string>([
  'hsbc',
  'chase',
  'revolut',
  'lloyds',
  'monzo',
  'other',
]);

export interface AccountEligibilityInput {
  type?: string | null;
  account_purpose?: string | null;
  included_in_safe_to_spend?: boolean | null;
}

/**
 * Determines whether an account's cash balance may be counted as Safe-to-Spend disposable cash (Rules F5 & F8).
 * Emergency funds, credit cards, investments, savings pots, and explicitly excluded accounts are NEVER counted.
 */
export function isAccountEligibleForSafeToSpend(
  account: AccountEligibilityInput,
): boolean {
  if (account.included_in_safe_to_spend === false) {
    return false;
  }

  const normalizedType =
    typeof account.type === 'string' ? account.type.trim().toLowerCase() : '';
  if (normalizedType === 'credit' || normalizedType === 'credit_card') {
    return false;
  }

  const normalizedPurpose =
    typeof account.account_purpose === 'string'
      ? account.account_purpose.trim().toLowerCase()
      : null;

  if (normalizedPurpose) {
    return normalizedPurpose === 'spending';
  }

  if (NON_SPENDABLE_LEGACY_TYPES.has(normalizedType)) {
    return false;
  }

  return true;
}

/**
 * Scales an account's actual cash balance_minor by ownership percentage in integer pence.
 * Never adds credit_limit_minor or overdraft_limit_minor headroom as disposable cash.
 */
export function getAllocatedAccountBalanceMinor(
  balanceMinor: number | string | null | undefined,
  ownershipPercentage = 100,
): number {
  return Math.round((Number(balanceMinor || 0) * ownershipPercentage) / 100);
}

/**
 * Normalizes a recurring bill amount in integer pence into its monthly equivalent.
 */
export function normalizeRecurringToMonthlyMinor(
  amountMinor: number,
  frequency: string | null | undefined,
): number {
  const normalized = (frequency || 'monthly').trim().toLowerCase();
  if (normalized === 'daily') {
    return Math.round((amountMinor * 365) / 12);
  }
  if (normalized === 'weekly') {
    return Math.round((amountMinor * 52) / 12);
  }
  if (normalized === 'biweekly' || normalized === 'fortnightly') {
    return Math.round((amountMinor * 26) / 12);
  }
  if (normalized === 'yearly' || normalized === 'annual') {
    return Math.round(amountMinor / 12);
  }
  return Math.round(amountMinor);
}

export interface JointTopUpSplitInput {
  mode: JointContributionMode;
  targetMonthlyMinor: number;
  recommendedTotalTopUpMinor: number;
  myPercentage?: number;
  myFixedMinor?: number;
  partnerFixedMinor?: number | null;
}

export interface JointTopUpSplitResult {
  myMonthlyTargetMinor: number;
  partnerMonthlyTargetMinor: number;
  myTopUpMinor: number;
  partnerTopUpMinor: number;
  myPercentage: number;
  partnerPercentage: number;
  fundingGapMinor: number;
  surplusMinor: number;
}

export function calculateJointTopUpSplit(
  input: JointTopUpSplitInput,
): JointTopUpSplitResult {
  const targetMonthlyMinor = Math.max(0, Math.round(input.targetMonthlyMinor));
  const recommendedTotalTopUpMinor = Math.max(
    0,
    Math.round(input.recommendedTotalTopUpMinor),
  );

  if (input.mode === 'equal') {
    const myMonthlyTargetMinor = Math.ceil(targetMonthlyMinor / 2);
    const partnerMonthlyTargetMinor = targetMonthlyMinor - myMonthlyTargetMinor;
    const myTopUpMinor = Math.ceil(recommendedTotalTopUpMinor / 2);
    const partnerTopUpMinor = recommendedTotalTopUpMinor - myTopUpMinor;

    return {
      myMonthlyTargetMinor,
      partnerMonthlyTargetMinor,
      myTopUpMinor,
      partnerTopUpMinor,
      myPercentage: 50,
      partnerPercentage: 50,
      fundingGapMinor: 0,
      surplusMinor: 0,
    };
  }

  if (input.mode === 'percentage') {
    const myPct = Number(input.myPercentage ?? 50);
    const partnerPct = Math.round((100 - myPct) * 100) / 100;
    const myMonthlyTargetMinor = Math.round((targetMonthlyMinor * myPct) / 100);
    const partnerMonthlyTargetMinor = targetMonthlyMinor - myMonthlyTargetMinor;
    const myTopUpMinor = Math.round((recommendedTotalTopUpMinor * myPct) / 100);
    const partnerTopUpMinor = recommendedTotalTopUpMinor - myTopUpMinor;

    return {
      myMonthlyTargetMinor,
      partnerMonthlyTargetMinor,
      myTopUpMinor,
      partnerTopUpMinor,
      myPercentage: myPct,
      partnerPercentage: partnerPct,
      fundingGapMinor: 0,
      surplusMinor: 0,
    };
  }

  // Fixed £ contribution mode
  const myMonthlyTargetMinor = Math.max(0, Math.round(input.myFixedMinor ?? 0));
  const partnerMonthlyTargetMinor =
    input.partnerFixedMinor !== undefined && input.partnerFixedMinor !== null
      ? Math.max(0, Math.round(input.partnerFixedMinor))
      : Math.max(0, targetMonthlyMinor - myMonthlyTargetMinor);

  const totalFixedMinor = myMonthlyTargetMinor + partnerMonthlyTargetMinor;
  const fundingGapMinor = Math.max(0, targetMonthlyMinor - totalFixedMinor);
  const surplusMinor = Math.max(0, totalFixedMinor - targetMonthlyMinor);

  let myTopUpMinor = 0;
  let partnerTopUpMinor = 0;
  if (totalFixedMinor > 0 && recommendedTotalTopUpMinor > 0) {
    if (recommendedTotalTopUpMinor >= totalFixedMinor) {
      myTopUpMinor = myMonthlyTargetMinor;
      partnerTopUpMinor = partnerMonthlyTargetMinor;
    } else {
      myTopUpMinor = Math.round(
        (recommendedTotalTopUpMinor * myMonthlyTargetMinor) / totalFixedMinor,
      );
      partnerTopUpMinor = recommendedTotalTopUpMinor - myTopUpMinor;
    }
  }

  const myPercentage =
    totalFixedMinor > 0
      ? Math.round((myMonthlyTargetMinor / totalFixedMinor) * 10000) / 100
      : 0;
  const partnerPercentage =
    totalFixedMinor > 0 ? Math.round((100 - myPercentage) * 100) / 100 : 0;

  return {
    myMonthlyTargetMinor,
    partnerMonthlyTargetMinor,
    myTopUpMinor,
    partnerTopUpMinor,
    myPercentage,
    partnerPercentage,
    fundingGapMinor,
    surplusMinor,
  };
}
