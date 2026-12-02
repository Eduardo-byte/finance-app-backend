export type DebtType =
  | 'credit_card'
  | 'personal_loan'
  | 'vehicle_finance'
  | 'interest_free_instalment'
  | 'bnpl'
  | 'family_loan'
  | 'overdraft'
  | 'other';

export type RepaymentStructure = 'revolving' | 'fixed_term';

export type DebtOwnerScope = 'personal' | 'household';

export type DebtStatus = 'active' | 'paid_off' | 'transferred' | 'closed';

export type DebtPaymentKind =
  | 'scheduled'
  | 'overpayment'
  | 'partial'
  | 'settlement'
  | 'balance_transfer';

export const VALID_DEBT_TYPES = new Set<string>([
  'credit_card',
  'personal_loan',
  'vehicle_finance',
  'interest_free_instalment',
  'bnpl',
  'family_loan',
  'overdraft',
  'other',
]);

export const REVOLVING_DEBT_TYPES = new Set<string>([
  'credit_card',
  'overdraft',
]);

export const VALID_REPAYMENT_STRUCTURES = new Set<string>([
  'revolving',
  'fixed_term',
]);

export const VALID_DEBT_OWNER_SCOPES = new Set<string>([
  'personal',
  'household',
]);

export const VALID_DEBT_STATUSES = new Set<string>([
  'active',
  'paid_off',
  'transferred',
  'closed',
]);

export const VALID_DEBT_PAYMENT_KINDS = new Set<string>([
  'scheduled',
  'overpayment',
  'partial',
  'settlement',
  'balance_transfer',
]);

/**
 * Infers the default repayment structure for a liability type.
 */
export function defaultRepaymentStructureForDebtType(
  debtType: DebtType,
): RepaymentStructure {
  return REVOLVING_DEBT_TYPES.has(debtType) ? 'revolving' : 'fixed_term';
}

export interface DebtPaymentBreakdownInput {
  totalMinor: number;
  principalMinor?: number;
  interestMinor?: number;
  feeMinor?: number;
}

export interface DebtPaymentBreakdownResult {
  totalMinor: number;
  principalMinor: number;
  interestMinor: number;
  feeMinor: number;
}

/**
 * Validates and resolves an integer-pence debt payment breakdown enforcing
 * principalMinor + interestMinor + feeMinor === totalMinor with zero drift.
 */
export function resolveDebtPaymentBreakdown(
  input: DebtPaymentBreakdownInput,
): DebtPaymentBreakdownResult {
  const totalMinor = Math.round(input.totalMinor);
  if (!Number.isInteger(totalMinor) || totalMinor <= 0) {
    throw new Error('totalMinor must be a positive integer in minor units.');
  }

  const interestMinor = Math.round(input.interestMinor ?? 0);
  const feeMinor = Math.round(input.feeMinor ?? 0);

  if (interestMinor < 0 || feeMinor < 0) {
    throw new Error('interestMinor and feeMinor must be non-negative.');
  }

  const principalMinor =
    input.principalMinor !== undefined
      ? Math.round(input.principalMinor)
      : totalMinor - interestMinor - feeMinor;

  if (principalMinor < 0) {
    throw new Error(
      'principalMinor cannot be negative (interest + fee exceed total payment).',
    );
  }

  if (principalMinor + interestMinor + feeMinor !== totalMinor) {
    throw new Error(
      'Payment breakdown mismatch: principalMinor + interestMinor + feeMinor must equal totalMinor.',
    );
  }

  return {
    totalMinor,
    principalMinor,
    interestMinor,
    feeMinor,
  };
}
