import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { DebtsService } from 'src/services/debts/debts.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import {
  calculateDebtMetrics,
  calculateDebtPortfolioSummary,
  calculateUpcomingDebtPaymentsBeforePaydayMinor,
  DebtCalculationInput,
  materializeDebtEventsInRange,
} from 'src/utils/debts/debt-calculations.util';

describe('Phase 6 Milestone 6.2 — DebtsModule Calculations, Payoff Milestones & Repayment Recording', () => {
  describe('calculateDebtMetrics (0% promo cliffs & amortization)', () => {
    it('never assumes minimum payment clears a 0% promo balance and computes exact required monthly payoff', () => {
      const card: DebtCalculationInput = {
        id: 'debt-card-0pct',
        user_id: 'user-1',
        creditor: 'Promo Card',
        debt_type: 'credit_card',
        repayment_structure: 'revolving',
        owner_scope: 'personal',
        original_amount_minor: 150000,
        outstanding_balance_minor: 120000, // £1,200.00
        credit_limit_minor: 400000, // £4,000.00 -> 30% utilization
        apr_bps: 2490, // 24.90% standard APR after promo cliff
        promo_apr_bps: 0, // 0% promotional rate
        promo_expiry_date: '2026-09-20', // 6 payment cycles on day 15 from Apr 1: Apr 15, May 15, Jun 15, Jul 15, Aug 15, Sep 15
        min_monthly_payment_minor: 3000, // £30.00 min
        agreed_monthly_payment_minor: 3000,
        payment_day: 15,
        status: 'active',
      };

      const metrics = calculateDebtMetrics(card, '2026-04-01');

      expect(metrics.utilizationPercent).toBe(30);
      expect(metrics.isPromoActive).toBe(true);
      expect(metrics.monthsUntilPromoExpiry).toBe(6);
      expect(metrics.requiredMonthlyToClearPromoMinor).toBe(20000); // £200.00/mo exact
      expect(metrics.willClearBeforePromoExpiry).toBe(false);
      // 6 payments x £30 = £180 paid during promo -> £1,020.00 left exposed to 24.90% APR!
      expect(metrics.remainingBalanceAtPromoExpiryMinor).toBe(102000);
      expect(metrics.estimatedTotalInterestMinor).toBeGreaterThan(0);

      // Verify 90/60/30/7-day warning windows
      expect(calculateDebtMetrics(card, '2026-06-25').promoWarningWindow).toBe(
        '90d',
      );
      expect(calculateDebtMetrics(card, '2026-07-25').promoWarningWindow).toBe(
        '60d',
      );
      expect(calculateDebtMetrics(card, '2026-08-25').promoWarningWindow).toBe(
        '30d',
      );
      expect(calculateDebtMetrics(card, '2026-09-15').promoWarningWindow).toBe(
        '7d',
      );
    });

    it('detects under-interest revolving payment traps safely without looping', () => {
      const trapCard: DebtCalculationInput = {
        id: 'debt-trap',
        user_id: 'user-1',
        creditor: 'High APR Card',
        debt_type: 'credit_card',
        repayment_structure: 'revolving',
        owner_scope: 'personal',
        original_amount_minor: 500000,
        outstanding_balance_minor: 500000, // £5,000
        apr_bps: 2490, // ~£103.75/mo interest
        min_monthly_payment_minor: 8000, // £80 < £103.75 interest!
        agreed_monthly_payment_minor: 8000,
        status: 'active',
      };

      const metrics = calculateDebtMetrics(trapCard, '2026-04-01');
      expect(metrics.isPaymentInsufficientForInterest).toBe(true);
      expect(metrics.remainingMonths).toBeNull();
      expect(metrics.projectedPayoffDate).toBeNull();
    });
  });

  describe('calculateDebtPortfolioSummary (PRD Section 19 Personal vs Household payoff recovery)', () => {
    const debts: DebtCalculationInput[] = [
      {
        id: 'debt-personal-loan',
        user_id: 'user-1',
        creditor: 'Personal Loan',
        debt_type: 'personal_loan',
        repayment_structure: 'fixed_term',
        owner_scope: 'personal',
        original_amount_minor: 500000,
        outstanding_balance_minor: 190845,
        apr_bps: 0,
        min_monthly_payment_minor: 12723, // £127.23/mo
        agreed_monthly_payment_minor: 12723,
        payment_day: 20,
        expected_completion_date: '2027-07-20',
        status: 'active',
      },
      {
        id: 'debt-partner-credit',
        user_id: 'partner-1',
        creditor: 'Partner Household Credit',
        debt_type: 'interest_free_instalment',
        repayment_structure: 'fixed_term',
        owner_scope: 'household',
        original_amount_minor: 200000,
        outstanding_balance_minor: 150000,
        apr_bps: 0,
        min_monthly_payment_minor: 10000, // £100.00/mo
        agreed_monthly_payment_minor: 10000,
        payment_day: 25,
        expected_completion_date: '2027-07-25',
        status: 'active',
      },
    ];

    it('isolates Personal view (+£127.23/mo recovered) and combines Household view (+£227.23/mo recovered)', () => {
      const personal = calculateDebtPortfolioSummary(
        debts,
        'personal',
        'user-1',
        '2026-04-01',
      );
      expect(personal.activeCount).toBe(1);
      expect(personal.monthlyDebtCommitmentsMinor).toBe(12723);
      expect(personal.upcomingPayoffMilestones).toHaveLength(1);
      expect(
        personal.upcomingPayoffMilestones[0].monthlyDisposableRecoveredMinor,
      ).toBe(12723);
      expect(personal.upcomingPayoffMilestones[0].completionDate).toBe(
        '2027-07-20',
      );

      const household = calculateDebtPortfolioSummary(
        debts,
        'household',
        'user-1',
        '2026-04-01',
      );
      expect(household.activeCount).toBe(2);
      expect(household.monthlyDebtCommitmentsMinor).toBe(22723);
      const totalRecovered = household.upcomingPayoffMilestones.reduce(
        (sum, m) => sum + m.monthlyDisposableRecoveredMinor,
        0,
      );
      expect(totalRecovered).toBe(22723); // +£227.23/mo exact!
    });
  });

  describe('Safe-to-Spend upcoming debt payments & Calendar materialization', () => {
    const sampleDebts: DebtCalculationInput[] = [
      {
        id: 'debt-loan',
        user_id: 'user-1',
        creditor: 'Car Finance',
        debt_type: 'vehicle_finance',
        repayment_structure: 'fixed_term',
        owner_scope: 'personal',
        original_amount_minor: 400000,
        outstanding_balance_minor: 100000,
        apr_bps: 0,
        min_monthly_payment_minor: 15000,
        agreed_monthly_payment_minor: 15000,
        payment_day: 10,
        expected_completion_date: '2026-05-10',
        status: 'active',
      },
      {
        id: 'debt-card',
        user_id: 'user-1',
        creditor: 'Zero Card',
        debt_type: 'credit_card',
        repayment_structure: 'revolving',
        owner_scope: 'personal',
        original_amount_minor: 100000,
        outstanding_balance_minor: 50000,
        apr_bps: 2490,
        promo_apr_bps: 0,
        promo_expiry_date: '2026-05-20',
        min_monthly_payment_minor: 5000,
        agreed_monthly_payment_minor: 5000,
        payment_day: 18,
        status: 'active',
      },
    ];

    it('sums unpaid pre-payday debt obligations and skips debts already paid this cycle (Rule F8)', () => {
      // Payday cycle Apr 4 -> May 4; today Apr 5
      // Both Apr 10 (£150) and Apr 18 (£50) fall before May 4 -> £200 unpaid
      const allUnpaid = calculateUpcomingDebtPaymentsBeforePaydayMinor(
        sampleDebts,
        [],
        '2026-04-04',
        '2026-05-04',
        '2026-04-05',
      );
      expect(allUnpaid).toBe(20000);

      // Once Car Finance is paid on Apr 6, only £50 remains upcoming!
      const afterOnePaid = calculateUpcomingDebtPaymentsBeforePaydayMinor(
        sampleDebts,
        [{ debt_id: 'debt-loan', payment_date: '2026-04-06' }],
        '2026-04-04',
        '2026-05-04',
        '2026-04-07',
      );
      expect(afterOnePaid).toBe(5000);
    });

    it('materializes debt repayments, promo expiry & loan completion milestones and stops fixed-term loans after completion', () => {
      const events = materializeDebtEventsInRange(
        sampleDebts,
        '2026-04-01',
        '2026-06-30',
        [
          {
            debt_id: 'debt-loan',
            due_date: '2026-04-10',
            event_type: 'loan_repayment',
          },
        ],
        '2026-04-01',
      );

      // Car Finance: Apr 10 skipped (already persisted), May 10 included, Jun 10 STOPPED (past completion May 10!)
      const loanPayments = events.filter(
        (e) => e.debt_id === 'debt-loan' && e.event_type === 'loan_repayment',
      );
      expect(loanPayments.map((e) => e.due_date)).toEqual(['2026-05-10']);

      // Loan completion milestone on 2026-05-10 & promo expiry milestone on 2026-05-20
      expect(
        events.some(
          (e) =>
            e.debt_id === 'debt-loan' &&
            e.event_type === 'loan_completion' &&
            e.due_date === '2026-05-10' &&
            e.direction === 'milestone',
        ),
      ).toBe(true);

      expect(
        events.some(
          (e) =>
            e.debt_id === 'debt-card' &&
            e.event_type === 'promo_expiry' &&
            e.due_date === '2026-05-20' &&
            e.direction === 'milestone',
        ),
      ).toBe(true);
    });
  });

  describe('DebtsService (recordPayment non-consumption transfer, rollback & markPaidOff history retention)', () => {
    let service: DebtsService;

    const mockDebtsRepo = {
      getAll: jest.fn(),
      findById: jest.fn(),
      findAccessibleAccount: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      getPaymentsForDebt: jest.fn(),
      getPaymentsSince: jest.fn(),
      createPayment: jest.fn(),
      deletePayment: jest.fn(),
    };

    const mockTransactionsService = {
      create: jest.fn(),
    };

    const mockTransactionsRepo = {
      delete: jest.fn(),
    };

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          DebtsService,
          { provide: DebtsRepository, useValue: mockDebtsRepo },
          { provide: TransactionsService, useValue: mockTransactionsService },
          { provide: TransactionsRepository, useValue: mockTransactionsRepo },
        ],
      }).compile();

      service = module.get<DebtsService>(DebtsService);
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    const baseDebt = {
      id: 'debt-1',
      user_id: 'user-1',
      linked_account_id: 'acc-card',
      creditor: 'Barclaycard 0%',
      debt_type: 'credit_card' as const,
      repayment_structure: 'revolving' as const,
      owner_scope: 'personal' as const,
      original_amount_minor: 200000,
      outstanding_balance_minor: 100000,
      credit_limit_minor: 300000,
      apr_bps: 2490,
      promo_apr_bps: 0,
      promo_expiry_date: '2026-10-01',
      min_monthly_payment_minor: 5000,
      agreed_monthly_payment_minor: 20000,
      payment_day: 15,
      expected_completion_date: null,
      early_settlement_minor: null,
      transfer_fee_bps: 0,
      status: 'active' as const,
      notes: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-04-01T00:00:00Z',
    };

    it('records a payment linking bank cashflow as type=transfer (zero consumption inflation) and reduces balance', async () => {
      mockDebtsRepo.findById.mockResolvedValue(baseDebt);
      mockTransactionsService.create.mockResolvedValue({
        id: 'tx-transfer-1',
        type: 'transfer',
        amount: 200,
      });
      mockDebtsRepo.createPayment.mockResolvedValue({
        id: 'pay-1',
        debt_id: 'debt-1',
        user_id: 'user-1',
        transaction_id: 'tx-transfer-1',
        payment_date: '2026-04-15',
        total_minor: 20000,
        principal_minor: 20000,
        interest_minor: 0,
        fee_minor: 0,
        payment_kind: 'overpayment',
        note: 'Extra repayment',
        created_at: '2026-04-15T10:00:00Z',
      });
      mockDebtsRepo.update.mockResolvedValue({
        ...baseDebt,
        outstanding_balance_minor: 80000,
      });

      const res = await service.recordPayment(
        'debt-1',
        {
          amount: 200,
          payment_kind: 'overpayment',
          payment_date: '2026-04-15',
          from_account_id: 'acc-checking',
          note: 'Extra repayment',
        },
        'user-1',
        new Date('2026-04-15T10:00:00Z'),
      );

      expect(mockTransactionsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: 'acc-checking',
          transfer_to_account_id: 'acc-card',
          amount: 200,
          type: 'transfer',
          status: 'posted',
        }),
        'user-1',
      );
      expect(mockDebtsRepo.update).toHaveBeenCalledWith('debt-1', {
        outstanding_balance_minor: 80000,
        status: 'active',
      });
      expect(res.debt.outstanding_balance).toBe(800);
      expect(res.payment.total).toBe(200);
      expect(res.transaction?.id).toBe('tx-transfer-1');
    });

    it('rolls back both payment row and bank transfer transaction if updating debt balance fails', async () => {
      mockDebtsRepo.findById.mockResolvedValue(baseDebt);
      mockTransactionsService.create.mockResolvedValue({
        id: 'tx-rollback-1',
        type: 'transfer',
      });
      mockDebtsRepo.createPayment.mockResolvedValue({
        id: 'pay-rollback-1',
        debt_id: 'debt-1',
      });
      mockDebtsRepo.update.mockRejectedValue(new Error('Update failed'));
      mockDebtsRepo.deletePayment.mockResolvedValue(undefined);
      mockTransactionsRepo.delete.mockResolvedValue({ success: true });

      await expect(
        service.recordPayment(
          'debt-1',
          { amount: 100, from_account_id: 'acc-checking' },
          'user-1',
        ),
      ).rejects.toThrow('Update failed');

      expect(mockDebtsRepo.deletePayment).toHaveBeenCalledWith(
        'pay-rollback-1',
        'user-1',
      );
      expect(mockTransactionsRepo.delete).toHaveBeenCalledWith(
        'tx-rollback-1',
        'user-1',
      );
    });

    it('marks a debt paid_off while retaining full historical record and rejecting invalid inputs', async () => {
      mockDebtsRepo.findById.mockResolvedValue(baseDebt);
      mockDebtsRepo.update.mockResolvedValue({
        ...baseDebt,
        outstanding_balance_minor: 0,
        status: 'paid_off',
      });

      const paidRes = await service.markPaidOff('debt-1', {}, 'user-1');
      expect(paidRes.debt.status).toBe('paid_off');
      expect(paidRes.debt.outstanding_balance_minor).toBe(0);
      expect(mockDebtsRepo.delete).not.toHaveBeenCalled();

      mockDebtsRepo.findById.mockResolvedValue(null);
      await expect(
        service.markPaidOff('missing', {}, 'user-1'),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.create({ creditor: '', debt_type: 'credit_card' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
