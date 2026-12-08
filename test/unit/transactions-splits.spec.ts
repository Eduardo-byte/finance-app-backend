import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SupabaseService } from 'src/db/supabase.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { AiService } from 'src/ai/services/ai.service';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import {
  computeTransactionAllocations,
  resolvePaidById,
  scaleExistingAllocations,
} from 'src/utils/transactions/transaction-splits.util';

describe('Transactions Splits, Payer Defaults & Refund Netting (Milestone 2.3)', () => {
  const EDUARDO_ID = 'eduardo-uuid';
  const MONICA_ID = 'monica-uuid';
  const PERSONAL_ACC_ID = 'acc-hsbc';
  const JOINT_ACC_ID = 'acc-lloyds-joint';

  describe('Pure Split & Payer Utilities (Rules F1, F2, F3, F5)', () => {
    it('resolves paid_by_id: null on joint accounts, owner on personal accounts, validated overrides', () => {
      expect(
        resolvePaidById({
          hasExplicitPaidById: false,
          accountIsJoint: true,
          accountOwnerId: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toBeNull();

      expect(
        resolvePaidById({
          hasExplicitPaidById: false,
          accountIsJoint: false,
          accountOwnerId: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toBe(EDUARDO_ID);

      expect(
        resolvePaidById({
          hasExplicitPaidById: true,
          explicitPaidById: MONICA_ID,
          accountIsJoint: true,
          accountOwnerId: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toBe(MONICA_ID);

      expect(() =>
        resolvePaidById({
          hasExplicitPaidById: true,
          explicitPaidById: 'outsider-uuid',
          accountIsJoint: false,
          accountOwnerId: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toThrow(BadRequestException);
    });

    it('computes 100% mine, 50/50 equal_split (even & deterministic odd-penny), partner, and custom modes', () => {
      // 100% mine
      expect(
        computeTransactionAllocations({
          amountMinor: 2500,
          type: 'expense',
          allocationMode: 'mine',
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toEqual([{ user_id: EDUARDO_ID, amount_minor: 2500 }]);

      // 50/50 odd penny £10.01 (1001p) paid by Eduardo -> 501p Eduardo, 500p Monica
      expect(
        computeTransactionAllocations({
          amountMinor: 1001,
          type: 'expense',
          allocationMode: 'equal_split',
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toEqual([
        { user_id: EDUARDO_ID, amount_minor: 501 },
        { user_id: MONICA_ID, amount_minor: 500 },
      ]);

      // 50/50 odd penny £10.01 (1001p) paid by Monica -> 501p Monica, 500p Eduardo
      expect(
        computeTransactionAllocations({
          amountMinor: 1001,
          type: 'expense',
          allocationMode: 'equal_split',
          accountIsJoint: false,
          paidById: MONICA_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toEqual([
        { user_id: MONICA_ID, amount_minor: 501 },
        { user_id: EDUARDO_ID, amount_minor: 500 },
      ]);

      // 50/50 odd penny on joint account (paidById = null) -> extra 1p goes to creator Eduardo
      expect(
        computeTransactionAllocations({
          amountMinor: 1001,
          type: 'expense',
          allocationMode: 'equal_split',
          accountIsJoint: true,
          paidById: null,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toEqual([
        { user_id: EDUARDO_ID, amount_minor: 501 },
        { user_id: MONICA_ID, amount_minor: 500 },
      ]);

      // 100% partner
      expect(
        computeTransactionAllocations({
          amountMinor: 4000,
          type: 'expense',
          allocationMode: 'partner',
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toEqual([{ user_id: MONICA_ID, amount_minor: 4000 }]);

      // Custom split (supports amount £ decimals and strips 0p rows)
      expect(
        computeTransactionAllocations({
          amountMinor: 10000,
          type: 'expense',
          allocationMode: 'custom',
          customAllocations: [
            { user_id: EDUARDO_ID, amount: 70 },
            { user_id: MONICA_ID, amount: 30 },
          ],
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toEqual([
        { user_id: EDUARDO_ID, amount_minor: 7000 },
        { user_id: MONICA_ID, amount_minor: 3000 },
      ]);

      // Income yields empty allocations
      expect(
        computeTransactionAllocations({
          amountMinor: 300000,
          type: 'income',
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toEqual([]);
    });

    it('rejects private splits, invalid custom sums, duplicate users, and unlinked splits', () => {
      // Private cannot split with partner
      expect(() =>
        computeTransactionAllocations({
          amountMinor: 1000,
          type: 'expense',
          scope: 'private',
          allocationMode: 'equal_split',
          accountIsJoint: true,
          paidById: null,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toThrow(BadRequestException);

      // Sum mismatch
      expect(() =>
        computeTransactionAllocations({
          amountMinor: 1000,
          type: 'expense',
          allocationMode: 'custom',
          customAllocations: [
            { user_id: EDUARDO_ID, amount_minor: 600 },
            { user_id: MONICA_ID, amount_minor: 300 },
          ],
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toThrow(BadRequestException);

      // Duplicate user_id
      expect(() =>
        computeTransactionAllocations({
          amountMinor: 1000,
          type: 'expense',
          allocationMode: 'custom',
          customAllocations: [
            { user_id: EDUARDO_ID, amount_minor: 500 },
            { user_id: EDUARDO_ID, amount_minor: 500 },
          ],
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: MONICA_ID,
        }),
      ).toThrow(BadRequestException);

      // No linked partner for equal_split
      expect(() =>
        computeTransactionAllocations({
          amountMinor: 1000,
          type: 'expense',
          allocationMode: 'equal_split',
          accountIsJoint: false,
          paidById: EDUARDO_ID,
          currentUserId: EDUARDO_ID,
          partnerId: null,
        }),
      ).toThrow(BadRequestException);
    });

    it('scales existing custom/split allocations proportionally when amount changes', () => {
      const scaled = scaleExistingAllocations({
        existingAllocations: [
          { user_id: EDUARDO_ID, amount_minor: 500 },
          { user_id: MONICA_ID, amount_minor: 500 },
        ],
        newAmountMinor: 1501,
        oddPennyOwnerId: EDUARDO_ID,
        fallbackUserId: EDUARDO_ID,
      });

      expect(scaled).toEqual([
        { user_id: EDUARDO_ID, amount_minor: 751 },
        { user_id: MONICA_ID, amount_minor: 750 },
      ]);
    });
  });

  describe('TransactionsService Atomic Create & Update Orchestration', () => {
    const mockTxRepo = {
      getAll: jest.fn(),
      findById: jest.fn(),
      findAccountSummaryById: jest.fn(),
      fetchAllocations: jest.fn(),
      replaceTransactionAllocations: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      getRecurring: jest.fn(),
      createRecurring: jest.fn(),
      deleteRecurring: jest.fn(),
    };

    const mockUserRepo = {
      fetchHouseholdId: jest.fn().mockResolvedValue('hh-1'),
      fetchHouseholdMembers: jest
        .fn()
        .mockResolvedValue([EDUARDO_ID, MONICA_ID]),
    };

    let service: TransactionsService;

    beforeEach(async () => {
      jest.clearAllMocks();
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TransactionsService,
          { provide: TransactionsRepository, useValue: mockTxRepo },
          { provide: UserRepository, useValue: mockUserRepo },
        ],
      }).compile();
      service = module.get<TransactionsService>(TransactionsService);
    });

    it('defaults joint account expenses to paid_by_id = null and 50/50 split with odd penny to creator', async () => {
      mockTxRepo.findAccountSummaryById.mockResolvedValue({
        id: JOINT_ACC_ID,
        user_id: EDUARDO_ID,
        is_joint: true,
      });
      mockTxRepo.create.mockResolvedValue({
        id: 'tx-joint-1',
        account_id: JOINT_ACC_ID,
        amount: 10.01,
        type: 'expense',
        paid_by_id: null,
        created_by_id: EDUARDO_ID,
      });
      mockTxRepo.replaceTransactionAllocations.mockResolvedValue(undefined);

      const res = await service.create(
        {
          account_id: JOINT_ACC_ID,
          amount: 10.01,
          type: 'expense',
          date: '2026-11-30',
          note: 'Tesco',
        },
        EDUARDO_ID,
      );

      expect(mockTxRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: JOINT_ACC_ID,
          paid_by_id: null,
          created_by_id: EDUARDO_ID,
        }),
        EDUARDO_ID,
      );
      expect(mockTxRepo.replaceTransactionAllocations).toHaveBeenCalledWith(
        'tx-joint-1',
        [
          { user_id: EDUARDO_ID, amount_minor: 501 },
          { user_id: MONICA_ID, amount_minor: 500 },
        ],
      );
      expect(res.allocations).toHaveLength(2);
    });

    it('defaults personal account paid_by_id to owner even when class-transformer sets paid_by_id: undefined on DTO', async () => {
      mockTxRepo.findAccountSummaryById.mockResolvedValue({
        id: PERSONAL_ACC_ID,
        user_id: EDUARDO_ID,
        is_joint: false,
      });
      mockTxRepo.create.mockResolvedValue({
        id: 'tx-dto-1',
        account_id: PERSONAL_ACC_ID,
        amount: 15,
        type: 'expense',
        paid_by_id: EDUARDO_ID,
        created_by_id: EDUARDO_ID,
      });
      mockTxRepo.replaceTransactionAllocations.mockResolvedValue(undefined);

      await service.create(
        {
          account_id: PERSONAL_ACC_ID,
          amount: 15,
          type: 'expense',
          date: '2026-12-08',
          note: 'Coffee',
          paid_by_id: undefined,
          transfer_to_account_id: undefined,
        },
        EDUARDO_ID,
      );

      expect(mockTxRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: PERSONAL_ACC_ID,
          paid_by_id: EDUARDO_ID,
        }),
        EDUARDO_ID,
      );
    });

    it('rolls back inserted transaction if atomic allocation RPC fails', async () => {
      mockTxRepo.findAccountSummaryById.mockResolvedValue({
        id: PERSONAL_ACC_ID,
        user_id: EDUARDO_ID,
        is_joint: false,
      });
      mockTxRepo.create.mockResolvedValue({ id: 'tx-rollback' });
      mockTxRepo.replaceTransactionAllocations.mockRejectedValue(
        new Error('RPC constraint violation'),
      );
      mockTxRepo.delete.mockResolvedValue({ success: true });

      await expect(
        service.create(
          {
            account_id: PERSONAL_ACC_ID,
            amount: 20,
            type: 'expense',
            allocation_mode: 'equal_split',
          },
          EDUARDO_ID,
        ),
      ).rejects.toThrow('RPC constraint violation');

      expect(mockTxRepo.delete).toHaveBeenCalledWith('tx-rollback', EDUARDO_ID);
    });

    it('preserves allocations on metadata-only update and replaces atomically on split mode change', async () => {
      mockTxRepo.findById.mockResolvedValue({
        id: 'tx-edit',
        user_id: EDUARDO_ID,
        account_id: PERSONAL_ACC_ID,
        amount: 20,
        amount_minor: 2000,
        type: 'expense',
        scope: 'shared',
        is_hidden: false,
        paid_by_id: EDUARDO_ID,
        created_by_id: EDUARDO_ID,
      });
      mockTxRepo.update.mockResolvedValue({ id: 'tx-edit', note: 'Renamed' });

      // Metadata-only update skips allocation RPC
      await service.update('tx-edit', { note: 'Renamed' }, EDUARDO_ID);
      expect(mockTxRepo.replaceTransactionAllocations).not.toHaveBeenCalled();

      // Split mode change triggers atomic replacement via RPC
      mockTxRepo.findAccountSummaryById.mockResolvedValue({
        id: PERSONAL_ACC_ID,
        user_id: EDUARDO_ID,
        is_joint: false,
      });
      mockTxRepo.replaceTransactionAllocations.mockResolvedValue(undefined);

      await service.update(
        'tx-edit',
        { amount: 25, allocation_mode: 'partner' },
        EDUARDO_ID,
      );

      expect(mockTxRepo.replaceTransactionAllocations).toHaveBeenCalledWith(
        'tx-edit',
        [{ user_id: MONICA_ID, amount_minor: 2500 }],
      );
    });

    it('defaults omitted responsibility_type to reimbursable_split on personal-paid partner splits while preserving explicit agreed_responsibility', async () => {
      mockTxRepo.findAccountSummaryById.mockResolvedValue({
        id: PERSONAL_ACC_ID,
        user_id: EDUARDO_ID,
        is_joint: false,
      });
      mockTxRepo.create.mockResolvedValue({ id: 'tx-resp-1' });
      mockTxRepo.replaceTransactionAllocations.mockResolvedValue(undefined);

      // Omitted responsibility_type + equal_split -> auto-defaults to reimbursable_split
      await service.create(
        {
          account_id: PERSONAL_ACC_ID,
          amount: 40,
          type: 'expense',
          allocation_mode: 'equal_split',
        },
        EDUARDO_ID,
      );

      expect(mockTxRepo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          responsibility_type: 'reimbursable_split',
        }),
        EDUARDO_ID,
      );

      // Explicit agreed_responsibility -> preserved untouched
      await service.create(
        {
          account_id: PERSONAL_ACC_ID,
          amount: 710.73,
          type: 'expense',
          responsibility_type: 'agreed_responsibility',
          allocation_mode: 'mine',
        },
        EDUARDO_ID,
      );

      expect(mockTxRepo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          responsibility_type: 'agreed_responsibility',
        }),
        EDUARDO_ID,
      );
    });
  });

  describe('Refund Netting in DashboardSummaryService & AnalyticsService (Rule F4)', () => {
    it('nets refunds off monthlyExpenses, category budget spend, and Couple Ledger debt in DashboardSummaryService', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-11-15T12:00:00Z'));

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

      const mockUserRepository = {
        fetchHouseholdId: jest.fn().mockResolvedValue('hh-1'),
        fetchHouseholdMembers: jest
          .fn()
          .mockResolvedValue([EDUARDO_ID, MONICA_ID]),
        fetchPartnerProfile: jest
          .fn()
          .mockResolvedValue({ first_name: 'Monica', email: 'm@test.com' }),
        fetchUserProfile: jest
          .fn()
          .mockResolvedValue({ payday_day: 25, minimum_safe_buffer: 0 }),
      };

      const mockAccountsRepository = {
        fetchAccountsWithBalances: jest.fn().mockResolvedValue([
          {
            id: PERSONAL_ACC_ID,
            user_id: EDUARDO_ID,
            name: 'HSBC',
            balance_minor: 100000, // £1,000
            included_in_safe_to_spend: true,
          },
        ]),
        fetchAccountMemberships: jest.fn().mockResolvedValue([
          {
            account_id: PERSONAL_ACC_ID,
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
        ]),
      };

      const mockTransactionsRepository = {
        getAll: jest
          .fn()
          .mockResolvedValueOnce([
            // Eduardo paid £100 Groceries split 50/50 -> Eduardo £50 spend, Monica owes £50
            {
              id: 'tx-exp',
              user_id: EDUARDO_ID,
              account_id: PERSONAL_ACC_ID,
              category_id: 'cat-groceries',
              amount_minor: 10000,
              type: 'expense',
              responsibility_type: 'reimbursable_split',
              date: '2026-11-10',
              note: 'Tesco',
              paid_by_id: EDUARDO_ID,
            },
            // £20 Groceries refund back to Eduardo split 50/50 -> nets -£10 Eduardo spend & -£10 Monica debt
            {
              id: 'tx-ref',
              user_id: EDUARDO_ID,
              account_id: PERSONAL_ACC_ID,
              category_id: 'cat-groceries',
              amount_minor: 2000,
              type: 'refund',
              responsibility_type: 'reimbursable_split',
              date: '2026-11-12',
              note: 'Tesco Refund',
              paid_by_id: EDUARDO_ID,
            },
          ])
          .mockResolvedValueOnce([]),
        fetchAllocations: jest.fn().mockResolvedValue([
          { transaction_id: 'tx-exp', user_id: EDUARDO_ID, amount_minor: 5000 },
          { transaction_id: 'tx-exp', user_id: MONICA_ID, amount_minor: 5000 },
          { transaction_id: 'tx-ref', user_id: EDUARDO_ID, amount_minor: 1000 },
          { transaction_id: 'tx-ref', user_id: MONICA_ID, amount_minor: 1000 },
        ]),
        fetchActiveRecurring: jest.fn().mockResolvedValue([]),
        fetchSettlements: jest.fn().mockResolvedValue([]),
      };

      const mockBudgetsRepository = {
        fetchActiveBudgets: jest
          .fn()
          .mockResolvedValue([{ amount: 100, category_id: 'cat-groceries' }]),
      };

      const dashboardService = new DashboardSummaryService(
        mockSupabaseService as unknown as SupabaseService,
        mockUserRepository as unknown as UserRepository,
        mockAccountsRepository as unknown as AccountsRepository,
        mockTransactionsRepository as unknown as TransactionsRepository,
        mockBudgetsRepository as unknown as BudgetsRepository,
        { getAiCompletion: jest.fn() } as unknown as AiService,
      );

      const summary = await dashboardService.getDashboardSummary(true);

      expect(summary.monthlyIncome).toBe(0);
      expect(summary.monthlyExpenses).toBe(40); // £50 - £10
      expect(summary.partnerDebt.netOwedToMe).toBe(40); // £50 - £10
      // Remaining budget = £100 - £40 = £60 => safeToSpend = £1000 - £60 = £940
      expect(summary.safeToSpend).toBe(940);

      jest.useRealTimers();
    });

    it('nets refunds across my_share, household, and combined Analytics modes and excludes transfers', async () => {
      const txs = [
        {
          id: 'tx-1',
          user_id: EDUARDO_ID,
          amount_minor: 10000,
          type: 'expense',
          expense_nature: 'essential',
          category_id: 'cat-1',
          categories: { name: 'Groceries' },
        },
        {
          id: 'tx-2',
          user_id: EDUARDO_ID,
          amount_minor: 2000,
          type: 'refund',
          expense_nature: 'essential',
          category_id: 'cat-1',
          categories: { name: 'Groceries' },
        },
        {
          id: 'tx-3',
          user_id: EDUARDO_ID,
          amount_minor: 50000,
          type: 'transfer',
          expense_nature: null,
          category_id: null,
          categories: null,
        },
        {
          id: 'tx-4',
          user_id: EDUARDO_ID,
          amount_minor: 3000,
          type: 'expense',
          expense_nature: 'one-off',
          category_id: 'cat-2',
          categories: { name: 'Clothes' },
        },
        {
          id: 'tx-5',
          user_id: EDUARDO_ID,
          amount_minor: 3000,
          type: 'refund',
          expense_nature: 'one-off',
          category_id: 'cat-2',
          categories: { name: 'Clothes' },
        },
      ];

      const allocs = [
        { transaction_id: 'tx-1', user_id: EDUARDO_ID, amount_minor: 5000 },
        { transaction_id: 'tx-1', user_id: MONICA_ID, amount_minor: 5000 },
        { transaction_id: 'tx-2', user_id: EDUARDO_ID, amount_minor: 1000 },
        { transaction_id: 'tx-2', user_id: MONICA_ID, amount_minor: 1000 },
        { transaction_id: 'tx-4', user_id: EDUARDO_ID, amount_minor: 3000 },
        { transaction_id: 'tx-5', user_id: EDUARDO_ID, amount_minor: 3000 },
      ];

      const queryBuilder = {
        select: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockResolvedValue({ data: txs, error: null }),
      };

      const supabaseSvc = {
        getClient: jest.fn(() => ({
          auth: {
            getUser: jest.fn().mockResolvedValue({
              data: { user: { id: EDUARDO_ID } },
            }),
          },
          from: jest.fn(() => queryBuilder),
        })),
      } as unknown as SupabaseService;

      const txRepo = {
        fetchAllocations: jest.fn().mockResolvedValue(allocs),
      } as unknown as TransactionsRepository;

      const analytics = new AnalyticsService(
        supabaseSvc,
        {} as unknown as UserRepository,
        txRepo,
      );

      const combined = await analytics.getAnalytics('11', '2026', 'combined');
      expect(combined.summary.totalIncome).toBe(0);
      expect(combined.summary.totalExpense).toBe(80); // £100 - £20; Clothes £30 - £30 = £0 omitted; Transfer ignored
      expect(combined.byCategory).toEqual([
        expect.objectContaining({ name: 'Groceries', value: 80 }),
      ]);

      const myShare = await analytics.getAnalytics('11', '2026', 'my_share');
      expect(myShare.summary.totalExpense).toBe(40); // £50 - £10
      expect(myShare.byCategory).toEqual([
        expect.objectContaining({ name: 'Groceries', value: 40 }),
      ]);

      const household = await analytics.getAnalytics('11', '2026', 'household');
      expect(household.summary.totalExpense).toBe(80);
    });
  });
});
