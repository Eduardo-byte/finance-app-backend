import { BadRequestException } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { HouseholdRepository } from 'src/repositories/household/household.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { AccountsService } from 'src/services/accounts/accounts.service';
import { AiService } from 'src/ai/services/ai.service';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { HouseholdService } from 'src/services/household/household.service';
import {
  calculateJointTopUpSplit,
  getAllocatedAccountBalanceMinor,
  isAccountEligibleForSafeToSpend,
  normalizeRecurringToMonthlyMinor,
} from 'src/utils/accounts/account-eligibility.util';

describe('Transfers Exclusion, Non-Spendable Protection & Joint Top-Up Calculator (Milestone 3.3)', () => {
  const EDUARDO_ID = 'eduardo-uuid';
  const MONICA_ID = 'monica-uuid';

  describe('Pure Account Eligibility & Joint Split Utilities (Rules F5 & F8)', () => {
    it('protects emergency_fund, credit_card, investment, savings, and excluded accounts from Safe-to-Spend', () => {
      expect(
        isAccountEligibleForSafeToSpend({
          type: 'bank',
          account_purpose: 'spending',
          included_in_safe_to_spend: true,
        }),
      ).toBe(true);

      expect(
        isAccountEligibleForSafeToSpend({
          type: 'bank',
          account_purpose: 'spending',
          included_in_safe_to_spend: false,
        }),
      ).toBe(false);

      // Even if included_in_safe_to_spend defaulted to true, non-spending purposes MUST be protected
      for (const purpose of [
        'emergency_fund',
        'credit_card',
        'investment',
        'savings',
      ]) {
        expect(
          isAccountEligibleForSafeToSpend({
            type: 'bank',
            account_purpose: purpose,
            included_in_safe_to_spend: true,
          }),
        ).toBe(false);
      }

      // Legacy credit_card type is NEVER spendable cash even if account_purpose stayed default 'spending'
      expect(
        isAccountEligibleForSafeToSpend({
          type: 'credit_card',
          account_purpose: 'spending',
          included_in_safe_to_spend: true,
        }),
      ).toBe(false);
    });

    it('scales actual balance_minor including negative overdrafts without adding limits', () => {
      expect(getAllocatedAccountBalanceMinor(300000, 50)).toBe(150000);
      expect(getAllocatedAccountBalanceMinor(-20000, 100)).toBe(-20000);
    });

    it('normalizes recurring frequencies to monthly minor units', () => {
      expect(normalizeRecurringToMonthlyMinor(10000, 'monthly')).toBe(10000);
      expect(normalizeRecurringToMonthlyMinor(10000, 'weekly')).toBe(43333);
      expect(normalizeRecurringToMonthlyMinor(10000, 'biweekly')).toBe(21667);
      expect(normalizeRecurringToMonthlyMinor(120000, 'yearly')).toBe(10000);
    });

    it('computes equal (odd-penny conserving), percentage, and fixed joint splits accurately', () => {
      const equal = calculateJointTopUpSplit({
        mode: 'equal',
        targetMonthlyMinor: 100001, // £1,000.01
        recommendedTotalTopUpMinor: 50001, // £500.01
      });
      expect(equal.myMonthlyTargetMinor + equal.partnerMonthlyTargetMinor).toBe(
        100001,
      );
      expect(equal.myTopUpMinor + equal.partnerTopUpMinor).toBe(50001);

      const pct = calculateJointTopUpSplit({
        mode: 'percentage',
        targetMonthlyMinor: 200000,
        recommendedTotalTopUpMinor: 100000,
        myPercentage: 60,
      });
      expect(pct.myMonthlyTargetMinor).toBe(120000);
      expect(pct.partnerMonthlyTargetMinor).toBe(80000);
      expect(pct.myTopUpMinor).toBe(60000);
      expect(pct.partnerTopUpMinor).toBe(40000);

      const fixedGap = calculateJointTopUpSplit({
        mode: 'fixed',
        targetMonthlyMinor: 150000,
        recommendedTotalTopUpMinor: 150000,
        myFixedMinor: 70000,
        partnerFixedMinor: 60000,
      });
      expect(fixedGap.fundingGapMinor).toBe(20000);
      expect(fixedGap.surplusMinor).toBe(0);
      expect(fixedGap.myTopUpMinor).toBe(70000);
      expect(fixedGap.partnerTopUpMinor).toBe(60000);

      const fixedSurplusScaled = calculateJointTopUpSplit({
        mode: 'fixed',
        targetMonthlyMinor: 100000,
        recommendedTotalTopUpMinor: 50000,
        myFixedMinor: 80000,
        partnerFixedMinor: 40000,
      });
      expect(fixedSurplusScaled.surplusMinor).toBe(20000);
      expect(
        fixedSurplusScaled.myTopUpMinor + fixedSurplusScaled.partnerTopUpMinor,
      ).toBe(50000);
    });
  });

  describe('AccountsService Guardrails', () => {
    it('validates account_purpose, limits, and institution and auto-excludes non-spending purposes', async () => {
      const mockRepo = {
        getAll: jest.fn(),
        create: jest
          .fn()
          .mockImplementation((body: Record<string, unknown>) =>
            Promise.resolve({ id: 'acc-new', ...body }),
          ),
        update: jest.fn(),
        delete: jest.fn(),
      };
      const accountsService = new AccountsService(
        mockRepo as unknown as AccountsRepository,
      );

      await accountsService.create(
        {
          name: 'Chase Emergency',
          type: 'savings',
          account_purpose: 'emergency_fund',
          institution: 'chase',
          balance: 3800,
        },
        EDUARDO_ID,
      );

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_purpose: 'emergency_fund',
          included_in_safe_to_spend: false,
        }),
        EDUARDO_ID,
      );

      await expect(
        accountsService.create(
          { name: 'Bad', account_purpose: 'crypto_yolo' },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        accountsService.create(
          { name: 'Bad Limit', credit_limit_minor: -100 },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        accountsService.create(
          { name: 'Bad Bank', institution: 'unknown_bank' },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('DashboardSummaryService & AnalyticsService Exclusions (Rule F5 & F8)', () => {
    it('excludes emergency_fund, credit_card, credit/overdraft limits, and transfers from Safe-to-Spend & monthly totals', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-12-01T12:00:00Z'));

      const mockSupabaseService = {
        getClient: jest.fn(() => ({
          auth: {
            getUser: jest.fn().mockResolvedValue({
              data: { user: { id: EDUARDO_ID } },
              error: null,
            }),
          },
        })),
      };

      const mockUserRepo = {
        fetchHouseholdId: jest.fn().mockResolvedValue('hh-1'),
        fetchHouseholdMembers: jest
          .fn()
          .mockResolvedValue([EDUARDO_ID, MONICA_ID]),
        fetchPartnerProfile: jest
          .fn()
          .mockResolvedValue({ first_name: 'Monica', email: 'm@test.com' }),
        fetchUserProfile: jest
          .fn()
          .mockResolvedValue({ payday_day: 4, minimum_safe_buffer: 100 }),
      };

      const mockAccountsRepo = {
        fetchAccountsWithBalances: jest.fn().mockResolvedValue([
          {
            id: 'acc-hsbc',
            user_id: EDUARDO_ID,
            name: 'HSBC Main',
            type: 'bank',
            account_purpose: 'spending',
            balance_minor: 150000, // £1,500 spendable
            credit_limit_minor: 0,
            overdraft_limit_minor: 50000, // £500 overdraft limit MUST NOT be added
            included_in_safe_to_spend: true,
          },
          {
            id: 'acc-emergency',
            user_id: EDUARDO_ID,
            name: 'Chase Emergency',
            type: 'savings',
            account_purpose: 'emergency_fund',
            balance_minor: 380000, // £3,800 protected MUST NOT be counted as disposable cash
            credit_limit_minor: 0,
            overdraft_limit_minor: 0,
            included_in_safe_to_spend: true, // even if true in DB, protected!
          },
          {
            id: 'acc-cc',
            user_id: EDUARDO_ID,
            name: 'Barclaycard 0%',
            type: 'credit_card',
            account_purpose: 'credit_card',
            balance_minor: 0,
            credit_limit_minor: 200000, // £2,000 credit limit MUST NOT be added
            overdraft_limit_minor: 0,
            included_in_safe_to_spend: true,
          },
        ]),
        fetchAccountMemberships: jest.fn().mockResolvedValue([
          {
            account_id: 'acc-hsbc',
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
          {
            account_id: 'acc-emergency',
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
          {
            account_id: 'acc-cc',
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
        ]),
      };

      const mockTxRepo = {
        getAll: jest
          .fn()
          .mockResolvedValueOnce([
            {
              id: 'tx-transfer',
              user_id: EDUARDO_ID,
              account_id: 'acc-hsbc',
              transfer_to_account_id: 'acc-emergency',
              category_id: null,
              amount_minor: 50000, // £500 internal transfer -> £0 income/expense impact
              type: 'transfer',
              responsibility_type: 'personal',
              date: '2026-12-01',
              note: 'Monthly Savings Transfer',
              paid_by_id: EDUARDO_ID,
            },
          ])
          .mockResolvedValueOnce([]),
        fetchAllocations: jest.fn().mockResolvedValue([]),
        fetchActiveRecurring: jest.fn().mockResolvedValue([]),
        fetchSettlements: jest.fn().mockResolvedValue([]),
      };

      const dashboard = new DashboardSummaryService(
        mockSupabaseService as unknown as SupabaseService,
        mockUserRepo as unknown as UserRepository,
        mockAccountsRepo as unknown as AccountsRepository,
        mockTxRepo as unknown as TransactionsRepository,
        {
          fetchActiveBudgets: jest.fn().mockResolvedValue([]),
        } as unknown as BudgetsRepository,
        { getAiCompletion: jest.fn() } as unknown as AiService,
      );

      const summary = (await dashboard.getDashboardSummary(true)) as {
        totalBalance: number;
        safeToSpendBalance: number;
        excludedNonSpendableBalance: number;
        safeToSpend: number;
        monthlyIncome: number;
        monthlyExpenses: number;
      };

      expect(summary.totalBalance).toBe(5300); // £1,500 + £3,800 actual balances
      expect(summary.safeToSpendBalance).toBe(1500); // ONLY HSBC spending cash
      expect(summary.excludedNonSpendableBalance).toBe(3800); // Chase emergency excluded
      expect(summary.safeToSpend).toBe(1400); // £1,500 - £100 buffer
      expect(summary.monthlyIncome).toBe(0);
      expect(summary.monthlyExpenses).toBe(0);

      jest.useRealTimers();
    });

    it('excludes transfers and settlements in Analytics my_share while preserving personal income', async () => {
      const txs = [
        {
          id: 'tx-salary',
          user_id: EDUARDO_ID,
          amount_minor: 244000, // £2,440 salary (no allocation row)
          type: 'income',
          expense_nature: null,
          category_id: null,
          categories: null,
        },
        {
          id: 'tx-tr',
          user_id: EDUARDO_ID,
          amount_minor: 50000, // £500 savings transfer (must be excluded)
          type: 'transfer',
          expense_nature: null,
          category_id: null,
          categories: null,
        },
        {
          id: 'tx-set',
          user_id: EDUARDO_ID,
          amount_minor: 10000, // £100 settlement (must be excluded)
          type: 'settlement',
          expense_nature: null,
          category_id: null,
          categories: null,
        },
      ];

      const queryBuilder = {
        select: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockResolvedValue({ data: txs, error: null }),
      };

      const analytics = new AnalyticsService(
        {
          getClient: jest.fn(() => ({
            auth: {
              getUser: jest
                .fn()
                .mockResolvedValue({ data: { user: { id: EDUARDO_ID } } }),
            },
            from: jest.fn(() => queryBuilder),
          })),
        } as unknown as SupabaseService,
        {} as unknown as UserRepository,
        {
          fetchAllocations: jest.fn().mockResolvedValue([]),
        } as unknown as TransactionsRepository,
      );

      const myShare = await analytics.getAnalytics('12', '2026', 'my_share');
      expect(myShare.summary.totalIncome).toBe(2440);
      expect(myShare.summary.totalExpense).toBe(0);
      expect(myShare.summary.netBalance).toBe(2440);
    });
  });

  describe('HouseholdService.getJointTopUp', () => {
    const mockHouseholdRepo = {
      findHouseholdIdByUser: jest.fn(),
      findHouseholdMembers: jest.fn(),
      findSentShares: jest.fn(),
      findIncomingShares: jest.fn(),
      findProfilesByIds: jest.fn(),
      findHouseholdJointAccounts: jest.fn(),
      findActiveRecurringForAccounts: jest.fn(),
      findVisibleJointTransactionsInRange: jest.fn(),
    };

    let householdService: HouseholdService;

    beforeEach(() => {
      jest.clearAllMocks();
      mockHouseholdRepo.findHouseholdIdByUser.mockResolvedValue('hh-1');
      mockHouseholdRepo.findHouseholdMembers.mockResolvedValue([
        EDUARDO_ID,
        MONICA_ID,
      ]);
      mockHouseholdRepo.findProfilesByIds.mockResolvedValue([
        {
          id: MONICA_ID,
          email: 'monica@test.com',
          first_name: 'Monica',
          last_name: 'Santos',
        },
      ]);
      mockHouseholdRepo.findHouseholdJointAccounts.mockResolvedValue([
        {
          id: 'acc-joint-spend',
          user_id: EDUARDO_ID,
          name: 'Lloyds Joint Current',
          type: 'bank',
          account_purpose: 'spending',
          balance_minor: 40000, // £400 currently in joint account
          included_in_safe_to_spend: true,
          is_joint: true,
        },
        {
          id: 'acc-joint-emergency',
          user_id: EDUARDO_ID,
          name: 'Joint Emergency Pot',
          type: 'savings',
          account_purpose: 'emergency_fund',
          balance_minor: 500000, // £5,000 emergency pot MUST NOT offset monthly joint bills!
          included_in_safe_to_spend: true,
          is_joint: true,
        },
      ]);
      mockHouseholdRepo.findActiveRecurringForAccounts.mockResolvedValue([
        {
          id: 'rec-rent',
          user_id: EDUARDO_ID,
          account_id: 'acc-joint-spend',
          amount: 1200,
          type: 'expense',
          frequency: 'monthly',
          next_run_date: '2026-12-05',
          note: 'Rent',
        },
        {
          id: 'rec-insurance',
          user_id: MONICA_ID,
          account_id: 'acc-joint-spend',
          amount: 2400, // £2,400/yr = £200/mo
          type: 'expense',
          frequency: 'yearly',
          next_run_date: '2027-01-01',
          note: 'Home Insurance',
        },
      ]);
      mockHouseholdRepo.findVisibleJointTransactionsInRange.mockResolvedValue([
        {
          id: 'tx-1',
          account_id: 'acc-joint-spend',
          amount_minor: 15000,
          type: 'expense',
          status: 'posted',
        },
        {
          id: 'tx-2',
          account_id: 'acc-joint-spend',
          amount_minor: 2000,
          type: 'refund',
          status: 'posted',
        },
      ]);

      householdService = new HouseholdService(
        mockHouseholdRepo as unknown as HouseholdRepository,
      );
    });

    it('calculates equal (50/50) top-up deducting spendable joint balance while ignoring joint emergency funds', async () => {
      const res = await householdService.getJointTopUp(
        EDUARDO_ID,
        'eduardo@test.com',
        { mode: 'equal', month: '12', year: '2026' },
      );

      expect(res.hasPartner).toBe(true);
      expect(res.partnerName).toBe('Monica');
      expect(res.jointAccounts).toHaveLength(1); // joint emergency pot excluded
      expect(res.totalJointBalance).toBe(400);
      expect(res.totalJointRecurringMonthly).toBe(1400); // £1,200 + £200/mo
      expect(res.currentMonthJointSpend).toBe(130); // £150 - £20 refund
      expect(res.recommendedTotalTopUp).toBe(1000); // £1,400 - £400 balance
      expect(res.myContribution).toEqual({
        percentage: 50,
        monthlyTarget: 700,
        recommendedTopUp: 500,
      });
      expect(res.partnerContribution).toEqual({
        name: 'Monica',
        percentage: 50,
        monthlyTarget: 700,
        recommendedTopUp: 500,
      });
    });

    it('supports percentage mode (60/40) and includeExistingBalance=false', async () => {
      const res = await householdService.getJointTopUp(
        EDUARDO_ID,
        'eduardo@test.com',
        {
          mode: 'percentage',
          myPercentage: '60',
          includeExistingBalance: 'false',
          month: '12',
          year: '2026',
        },
      );

      expect(res.recommendedTotalTopUp).toBe(1400);
      expect(res.myContribution).toEqual({
        percentage: 60,
        monthlyTarget: 840,
        recommendedTopUp: 840,
      });
      expect(res.partnerContribution).toEqual({
        name: 'Monica',
        percentage: 40,
        monthlyTarget: 560,
        recommendedTopUp: 560,
      });
    });

    it('supports fixed £ contribution mode with explicit gap reporting', async () => {
      const res = await householdService.getJointTopUp(
        EDUARDO_ID,
        'eduardo@test.com',
        {
          mode: 'fixed',
          myFixedAmount: '700',
          partnerFixedAmount: '500',
          includeExistingBalance: 'false',
          month: '12',
          year: '2026',
        },
      );

      expect(res.myContribution.monthlyTarget).toBe(700);
      expect(res.partnerContribution.monthlyTarget).toBe(500);
      expect(res.fundingGap).toBe(200); // £1,400 - £1,200
      expect(res.surplus).toBe(0);
    });

    it('returns clean empty state when unlinked and rejects invalid query params', async () => {
      mockHouseholdRepo.findHouseholdMembers.mockResolvedValueOnce([
        EDUARDO_ID,
      ]);
      mockHouseholdRepo.findSentShares.mockResolvedValueOnce([]);
      mockHouseholdRepo.findIncomingShares.mockResolvedValueOnce([]);

      const unlinked = await householdService.getJointTopUp(
        EDUARDO_ID,
        'eduardo@test.com',
      );
      expect(unlinked.hasPartner).toBe(false);
      expect(unlinked.recommendedTotalTopUp).toBe(0);

      await expect(
        householdService.getJointTopUp(EDUARDO_ID, 'eduardo@test.com', {
          mode: 'invalid',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        householdService.getJointTopUp(EDUARDO_ID, 'eduardo@test.com', {
          mode: 'percentage',
          myPercentage: '150',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        householdService.getJointTopUp(EDUARDO_ID, 'eduardo@test.com', {
          mode: 'fixed',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
