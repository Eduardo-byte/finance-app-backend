import * as fs from 'fs';
import * as path from 'path';
import {
  defaultRepaymentStructureForDebtType,
  resolveDebtPaymentBreakdown,
  VALID_DEBT_OWNER_SCOPES,
  VALID_DEBT_PAYMENT_KINDS,
  VALID_DEBT_STATUSES,
  VALID_DEBT_TYPES,
  VALID_REPAYMENT_STRUCTURES,
} from 'src/utils/debts/debt-schema.util';

describe('Phase 6 Milestone 6.1 — debts & debt_payments schema migration & helper invariants', () => {
  describe('SQL migration integrity (20261202143000_debts_and_debt_payments.sql)', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/20261202143000_debts_and_debt_payments.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    it('creates public.debts with all 8 debt types, revolving/fixed_term structures, APR/promo bps, and personal/household RLS', () => {
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.debts');
      for (const debtType of VALID_DEBT_TYPES) {
        expect(sql).toContain(`'${debtType}'`);
      }
      for (const structure of VALID_REPAYMENT_STRUCTURES) {
        expect(sql).toContain(`'${structure}'`);
      }
      for (const scope of VALID_DEBT_OWNER_SCOPES) {
        expect(sql).toContain(`'${scope}'`);
      }
      for (const status of VALID_DEBT_STATUSES) {
        expect(sql).toContain(`'${status}'`);
      }
      expect(sql).toContain('original_amount_minor BIGINT NOT NULL');
      expect(sql).toContain('outstanding_balance_minor BIGINT NOT NULL');
      expect(sql).toContain('apr_bps INT NOT NULL');
      expect(sql).toContain('promo_apr_bps INT DEFAULT NULL');
      expect(sql).toContain('promo_expiry_date DATE');
      expect(sql).toContain('min_monthly_payment_minor BIGINT NOT NULL');
      expect(sql).toContain('agreed_monthly_payment_minor BIGINT NOT NULL');
      expect(sql).toContain('expected_completion_date DATE');
      expect(sql).toContain('early_settlement_minor BIGINT');
      expect(sql).toContain('transfer_fee_bps INT');
      expect(sql).toContain(
        'CREATE OR REPLACE FUNCTION public.can_access_debt',
      );
      expect(sql).toContain("owner_scope = 'household'");
      expect(sql).toContain(
        'ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY',
      );
    });

    it('creates public.debt_payments with exact-penny breakdown invariant, RLS, and attaches planned_events.debt_id FK', () => {
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.debt_payments');
      for (const kind of VALID_DEBT_PAYMENT_KINDS) {
        expect(sql).toContain(`'${kind}'`);
      }
      expect(sql).toContain(
        'principal_minor + interest_minor + fee_minor = total_minor',
      );
      expect(sql).toContain(
        'ALTER TABLE public.debt_payments ENABLE ROW LEVEL SECURITY',
      );
      expect(sql).toContain('public.can_access_debt(debt_id, auth.uid())');
      expect(sql).toContain('planned_events_debt_id_fkey');
      expect(sql).toContain(
        'FOREIGN KEY (debt_id) REFERENCES public.debts(id) ON DELETE SET NULL',
      );
    });
  });

  describe('debt-schema.util helpers', () => {
    it('maps credit_card and overdraft to revolving and all fixed liabilities to fixed_term', () => {
      expect(defaultRepaymentStructureForDebtType('credit_card')).toBe(
        'revolving',
      );
      expect(defaultRepaymentStructureForDebtType('overdraft')).toBe(
        'revolving',
      );
      expect(defaultRepaymentStructureForDebtType('personal_loan')).toBe(
        'fixed_term',
      );
      expect(defaultRepaymentStructureForDebtType('vehicle_finance')).toBe(
        'fixed_term',
      );
      expect(
        defaultRepaymentStructureForDebtType('interest_free_instalment'),
      ).toBe('fixed_term');
      expect(defaultRepaymentStructureForDebtType('bnpl')).toBe('fixed_term');
    });

    it('resolves and validates integer-pence payment breakdowns strictly', () => {
      expect(
        resolveDebtPaymentBreakdown({
          totalMinor: 25000,
          interestMinor: 3500,
          feeMinor: 0,
        }),
      ).toEqual({
        totalMinor: 25000,
        principalMinor: 21500,
        interestMinor: 3500,
        feeMinor: 0,
      });

      expect(
        resolveDebtPaymentBreakdown({
          totalMinor: 10000,
          principalMinor: 9700,
          interestMinor: 0,
          feeMinor: 300,
        }),
      ).toEqual({
        totalMinor: 10000,
        principalMinor: 9700,
        interestMinor: 0,
        feeMinor: 300,
      });

      expect(() =>
        resolveDebtPaymentBreakdown({
          totalMinor: 10000,
          principalMinor: 9000,
          interestMinor: 500,
          feeMinor: 0,
        }),
      ).toThrow(/mismatch/i);

      expect(() =>
        resolveDebtPaymentBreakdown({
          totalMinor: 0,
        }),
      ).toThrow(/positive/i);

      expect(() =>
        resolveDebtPaymentBreakdown({
          totalMinor: 1000,
          interestMinor: 1200,
        }),
      ).toThrow(/cannot be negative/i);
    });
  });
});
