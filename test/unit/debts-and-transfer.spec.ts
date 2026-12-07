import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { DebtsService } from 'src/services/debts/debts.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import { simulateBalanceTransfer } from 'src/utils/debts/balance-transfer-simulator.util';

describe('Phase 6 Milestone 6.3 — Deterministic 0% Balance Transfer Simulator (POST /debts/simulate-balance-transfer)', () => {
  describe('simulateBalanceTransfer (pure integer-pence & basis-point math)', () => {
    it('calculates exact fee, new balance, required monthly payoff, 4-way comparison, and explicit unconfirmed assumptions', () => {
      // £3,000.00 balance at 24.90% APR paying £150/mo -> transfer to 0% for 18 months with 2.90% fee
      // Fee = £3,000 * 2.90% = £87.00 (8,700p)
      // New balance = £3,087.00 (308,700p)
      // Required monthly payment over 18 months = ceil(308,700 / 18) = 17,150p (£171.50/mo exact!)
      const result = simulateBalanceTransfer({
        debtId: 'debt-card-1',
        creditor: 'Existing Card',
        outstandingBalanceMinor: 300000,
        currentAprBps: 2490,
        currentMonthlyPaymentMinor: 15000,
        transferFeeBps: 290,
        newPromoAprBps: 0,
        newPromoMonths: 18,
        postPromoAprBps: 2490,
        availableSavingsMinor: 380000, // £3,800 total savings
        protectedEmergencySavingsMinor: 300000, // £3,000 protected emergency fund -> £800 non-emergency
        monthlyDisposableIncomeMinor: 37327, // £373.27 disposable headroom
        todayDate: '2026-04-01',
      });

      expect(result.mutatedRealData).toBe(false);
      expect(result.transferOffer).toMatchObject({
        originalBalanceMinor: 300000,
        transferFeeMinor: 8700,
        transferFee: 87,
        newOutstandingBalanceMinor: 308700,
        newOutstandingBalance: 3087,
        newPromoExpiryDate: '2027-10-01',
        requiredMonthlyToClearPromoMinor: 17150,
        requiredMonthlyToClearPromo: 171.5,
        plannedMonthlyPaymentMinor: 17150,
        willClearBeforeNewPromoExpiry: true,
        remainingBalanceAtNewPromoExpiryMinor: 0,
        estimatedTotalInterestMinor: 0,
        totalEstimatedCostMinor: 308700,
        netCostAbovePrincipalMinor: 8700,
        monthlyCashflowDeltaMinor: 2150, // £171.50 - £150.00 = +£21.50/mo
        savingsImpactMinor: 0,
      });

      // Keep current path at 24.90% APR pays substantial interest -> transfer saves real money!
      expect(
        result.comparisons.keepCurrentPath.estimatedTotalInterestMinor,
      ).toBeGreaterThan(80000);
      expect(
        result.comparisons.keepCurrentPath.netSavingsByTransferringMinor,
      ).toBeGreaterThan(70000);

      // Pay off from savings: affordable in total (£3,800 >= £3,000), but raids £2,200 of protected emergency fund!
      expect(result.comparisons.payOffFromSavings).toMatchObject({
        upfrontCashRequiredMinor: 300000,
        canAffordFromTotalSavings: true,
        canAffordWithoutTouchingEmergencyFund: false,
        remainingSavingsAfterPayoffMinor: 80000,
        emergencyFundShortfallMinor: 220000,
        totalInterestAndFeeCostMinor: 0,
        monthlyCashflowFreedMinor: 15000,
        costSavedVsTransferMinor: 8700,
      });

      // Pay off from monthly income directly over 18 months at 24.90% APR costs more than 2.9% fee transfer
      expect(
        result.comparisons.payOffFromMonthlyIncome.requiredMonthlyPaymentMinor,
      ).toBeGreaterThan(17150);
      expect(
        result.comparisons.payOffFromMonthlyIncome.costDeltaVsTransferMinor,
      ).toBeGreaterThan(0);
      expect(
        result.comparisons.payOffFromMonthlyIncome.isAffordableWithinDisposable,
      ).toBe(true);

      // Mandatory unconfirmed assumptions: NEVER assume card approval!
      expect(
        result.unconfirmedAssumptions.some((a) =>
          /approval is not guaranteed/i.test(a),
        ),
      ).toBe(true);
      expect(
        result.unconfirmedAssumptions.some((a) =>
          /protected emergency fund/i.test(a),
        ),
      ).toBe(true);
    });

    it('exposes post-promo cliff balance & standard APR interest when planned monthly payment is below required', () => {
      const result = simulateBalanceTransfer({
        outstandingBalanceMinor: 200000, // £2,000
        currentAprBps: 2490,
        currentMonthlyPaymentMinor: 10000,
        transferFeeBps: 300, // £60 fee -> £2,060
        newPromoAprBps: 0,
        newPromoMonths: 12,
        postPromoAprBps: 2490,
        plannedMonthlyPaymentMinor: 10000, // £100/mo -> £1,200 paid during promo, £860 left at expiry!
        todayDate: '2026-04-01',
      });

      expect(result.transferOffer.willClearBeforeNewPromoExpiry).toBe(false);
      expect(result.transferOffer.remainingBalanceAtNewPromoExpiryMinor).toBe(
        86000,
      );
      expect(result.transferOffer.estimatedTotalInterestMinor).toBeGreaterThan(
        0,
      );
      expect(result.transferOffer.projectedPayoffMonths).toBeGreaterThan(12);
      expect(
        result.unconfirmedAssumptions.some((a) =>
          /£860\.00 will remain/i.test(a),
        ),
      ).toBe(true);
    });
  });

  describe('DebtsService.simulateBalanceTransfer (read-only hydration & validation)', () => {
    let service: DebtsService;

    const mockDebtsRepo = {
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      createPayment: jest.fn(),
    };

    const mockAccountsRepo = {
      fetchAccountsWithBalances: jest.fn(),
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
          { provide: AccountsRepository, useValue: mockAccountsRepo },
        ],
      }).compile();

      service = module.get<DebtsService>(DebtsService);
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    it('hydrates an existing debt and live savings snapshot without mutating any DB table', async () => {
      mockDebtsRepo.findById.mockResolvedValue({
        id: 'debt-real-1',
        user_id: 'user-1',
        creditor: 'HSBC Card',
        debt_type: 'credit_card',
        repayment_structure: 'revolving',
        owner_scope: 'personal',
        original_amount_minor: 350000,
        outstanding_balance_minor: 250000, // £2,500
        apr_bps: 2490,
        promo_apr_bps: 0,
        promo_expiry_date: '2026-05-01',
        min_monthly_payment_minor: 7500,
        agreed_monthly_payment_minor: 10000,
        transfer_fee_bps: 0,
        status: 'active',
      });

      mockAccountsRepo.fetchAccountsWithBalances.mockResolvedValue([
        {
          id: 'acc-ef',
          user_id: 'user-1',
          type: 'savings',
          account_purpose: 'emergency_fund',
          balance_minor: 300000, // £3,000 emergency
          is_joint: false,
        },
        {
          id: 'acc-sav',
          user_id: 'user-1',
          type: 'savings',
          account_purpose: 'savings',
          balance_minor: 100000, // £1,000 general savings
          is_joint: false,
        },
        {
          id: 'acc-chk',
          user_id: 'user-1',
          type: 'checking',
          account_purpose: 'spending',
          balance_minor: 150000, // checking excluded from savings comparison
          is_joint: false,
        },
      ]);

      const res = await service.simulateBalanceTransfer(
        {
          debt_id: 'debt-real-1',
          transfer_fee_percent: 3,
          new_promo_months: 20,
        },
        'user-1',
        new Date('2026-04-01T10:00:00Z'),
      );

      expect(res.mutatedRealData).toBe(false);
      expect(res.sourceDebtId).toBe('debt-real-1');
      expect(res.creditor).toBe('HSBC Card');
      expect(res.transferOffer.transferFeeMinor).toBe(7500); // £75.00
      expect(res.transferOffer.newOutstandingBalanceMinor).toBe(257500); // £2,575.00
      expect(res.comparisons.payOffFromSavings.availableSavingsMinor).toBe(
        400000,
      );
      expect(
        res.comparisons.payOffFromSavings.protectedEmergencySavingsMinor,
      ).toBe(300000);

      // Strictly zero writes!
      expect(mockDebtsRepo.update).not.toHaveBeenCalled();
      expect(mockDebtsRepo.createPayment).not.toHaveBeenCalled();
      expect(mockTransactionsService.create).not.toHaveBeenCalled();
    });

    it('supports standalone hypothetical simulations and rejects inaccessible debt_id or invalid promo months', async () => {
      mockAccountsRepo.fetchAccountsWithBalances.mockResolvedValue([]);

      const standalone = await service.simulateBalanceTransfer(
        {
          creditor: 'Hypothetical Card',
          outstanding_balance: 1000,
          current_apr_percent: 22.9,
          current_monthly_payment: 60,
          transfer_fee_percent: 2.5,
          new_promo_months: 12,
        },
        'user-1',
        new Date('2026-04-01T10:00:00Z'),
      );
      expect(standalone.sourceDebtId).toBeNull();
      expect(standalone.transferOffer.transferFee).toBe(25);
      expect(standalone.transferOffer.newOutstandingBalance).toBe(1025);

      mockDebtsRepo.findById.mockResolvedValue(null);
      await expect(
        service.simulateBalanceTransfer(
          { debt_id: 'partner-private-debt', new_promo_months: 12 },
          'user-1',
        ),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.simulateBalanceTransfer(
          { outstanding_balance: 1000, new_promo_months: 0 },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
