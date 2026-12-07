import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SupabaseService } from 'src/db/supabase.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { SettlementsRepository } from 'src/repositories/settlements/settlements.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { AiService } from 'src/ai/services/ai.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { SettlementsService } from 'src/services/settlements/settlements.service';

describe('SettlementsService & Rule F3 Agreed-Responsibility Debt Guard (Milestone 3.2)', () => {
  const EDUARDO_ID = 'eduardo-uuid';
  const MONICA_ID = 'monica-uuid';
  const HSBC_ID = 'acc-eduardo-hsbc';
  const MONZO_ID = 'acc-monica-monzo';

  let service: SettlementsService;

  const mockSettlementsRepo = {
    getAll: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    findAuthorizedAccountForUser: jest.fn(),
    adjustAccountBalanceMinor: jest.fn(),
  };

  const mockUserRepo = {
    fetchHouseholdId: jest.fn().mockResolvedValue('hh-1'),
    fetchHouseholdMembers: jest.fn().mockResolvedValue([EDUARDO_ID, MONICA_ID]),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockUserRepo.fetchHouseholdId.mockResolvedValue('hh-1');
    mockUserRepo.fetchHouseholdMembers.mockResolvedValue([
      EDUARDO_ID,
      MONICA_ID,
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SettlementsService,
        { provide: SettlementsRepository, useValue: mockSettlementsRepo },
        { provide: UserRepository, useValue: mockUserRepo },
      ],
    }).compile();

    service = module.get<SettlementsService>(SettlementsService);
  });

  describe('getAll', () => {
    it('returns settlements with decimal amount derived from amount_minor', async () => {
      mockSettlementsRepo.getAll.mockResolvedValue([
        {
          id: 'set-1',
          from_user_id: MONICA_ID,
          to_user_id: EDUARDO_ID,
          from_account_id: MONZO_ID,
          to_account_id: HSBC_ID,
          amount_minor: 4525,
          settled_at: '2026-12-01T10:00:00Z',
          created_by_id: EDUARDO_ID,
          note: 'Groceries settle up',
        },
      ]);

      const result = await service.getAll();
      expect(result).toEqual([
        expect.objectContaining({
          id: 'set-1',
          amount_minor: 4525,
          amount: 45.25,
          note: 'Groceries settle up',
        }),
      ]);
    });
  });

  describe('create', () => {
    it('creates a ledger-only settlement defaulting to currentUser -> partner', async () => {
      mockSettlementsRepo.create.mockResolvedValue({
        id: 'set-ledger',
        from_user_id: EDUARDO_ID,
        to_user_id: MONICA_ID,
        from_account_id: null,
        to_account_id: null,
        amount_minor: 5000,
        settled_at: '2026-12-01T12:00:00Z',
        created_by_id: EDUARDO_ID,
        note: 'Cash settle',
      });

      const res = await service.create(
        { amount: 50, note: 'Cash settle' },
        EDUARDO_ID,
      );

      expect(mockSettlementsRepo.create).toHaveBeenCalledWith({
        from_user_id: EDUARDO_ID,
        to_user_id: MONICA_ID,
        from_account_id: null,
        to_account_id: null,
        amount_minor: 5000,
        created_by_id: EDUARDO_ID,
        note: 'Cash settle',
      });
      expect(
        mockSettlementsRepo.adjustAccountBalanceMinor,
      ).not.toHaveBeenCalled();
      expect(res.amount).toBe(50);
    });

    it('creates a settlement with verified from_account_id -> to_account_id bank transfer', async () => {
      mockSettlementsRepo.findAuthorizedAccountForUser
        .mockResolvedValueOnce({
          id: MONZO_ID,
          user_id: MONICA_ID,
          balance_minor: 120000,
        })
        .mockResolvedValueOnce({
          id: HSBC_ID,
          user_id: EDUARDO_ID,
          balance_minor: 150000,
        });
      mockSettlementsRepo.create.mockResolvedValue({
        id: 'set-bank',
        from_user_id: MONICA_ID,
        to_user_id: EDUARDO_ID,
        from_account_id: MONZO_ID,
        to_account_id: HSBC_ID,
        amount_minor: 3550,
        settled_at: '2026-12-01T12:00:00Z',
        created_by_id: EDUARDO_ID,
        note: 'Bank transfer',
      });
      mockSettlementsRepo.adjustAccountBalanceMinor.mockResolvedValue(true);

      const res = await service.create(
        {
          from_user_id: MONICA_ID,
          to_user_id: EDUARDO_ID,
          from_account_id: MONZO_ID,
          to_account_id: HSBC_ID,
          amount_minor: 3550,
          note: 'Bank transfer',
        },
        EDUARDO_ID,
      );

      expect(
        mockSettlementsRepo.findAuthorizedAccountForUser,
      ).toHaveBeenNthCalledWith(1, MONZO_ID, MONICA_ID);
      expect(
        mockSettlementsRepo.findAuthorizedAccountForUser,
      ).toHaveBeenNthCalledWith(2, HSBC_ID, EDUARDO_ID);
      expect(
        mockSettlementsRepo.adjustAccountBalanceMinor,
      ).toHaveBeenNthCalledWith(1, MONZO_ID, -3550);
      expect(
        mockSettlementsRepo.adjustAccountBalanceMinor,
      ).toHaveBeenNthCalledWith(2, HSBC_ID, 3550);
      expect(res.amount).toBe(35.5);
    });

    it('rolls back debited source account and settlement row if destination credit fails', async () => {
      mockSettlementsRepo.findAuthorizedAccountForUser
        .mockResolvedValueOnce({
          id: HSBC_ID,
          user_id: EDUARDO_ID,
          balance_minor: 150000,
        })
        .mockResolvedValueOnce({
          id: MONZO_ID,
          user_id: MONICA_ID,
          balance_minor: 120000,
        });
      mockSettlementsRepo.create.mockResolvedValue({
        id: 'set-fail',
        from_user_id: EDUARDO_ID,
        to_user_id: MONICA_ID,
        from_account_id: HSBC_ID,
        to_account_id: MONZO_ID,
        amount_minor: 2000,
        settled_at: '2026-12-01T12:00:00Z',
        created_by_id: EDUARDO_ID,
        note: null,
      });
      mockSettlementsRepo.adjustAccountBalanceMinor
        .mockResolvedValueOnce(true) // debit source succeeds
        .mockRejectedValueOnce(new Error('DB write error')) // credit dest fails
        .mockResolvedValueOnce(true); // rollback credit source
      mockSettlementsRepo.delete.mockResolvedValue(true);

      await expect(
        service.create(
          {
            from_account_id: HSBC_ID,
            to_account_id: MONZO_ID,
            amount: 20,
          },
          EDUARDO_ID,
        ),
      ).rejects.toThrow('DB write error');

      expect(
        mockSettlementsRepo.adjustAccountBalanceMinor,
      ).toHaveBeenNthCalledWith(3, HSBC_ID, 2000);
      expect(mockSettlementsRepo.delete).toHaveBeenCalledWith('set-fail');
    });

    it('rejects unlinked users, outsider participants, self-settlements, bad amounts, and unauthorized accounts', async () => {
      // Unlinked user
      mockUserRepo.fetchHouseholdMembers.mockResolvedValueOnce([EDUARDO_ID]);
      await expect(service.create({ amount: 10 }, EDUARDO_ID)).rejects.toThrow(
        BadRequestException,
      );

      // Outsider participant
      await expect(
        service.create(
          { from_user_id: EDUARDO_ID, to_user_id: 'stranger', amount: 10 },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      // Self-settlement
      await expect(
        service.create(
          { from_user_id: EDUARDO_ID, to_user_id: EDUARDO_ID, amount: 10 },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      // Zero/negative amount_minor
      await expect(
        service.create({ amount_minor: 0 }, EDUARDO_ID),
      ).rejects.toThrow(BadRequestException);

      // Same source and destination account
      await expect(
        service.create(
          {
            from_account_id: HSBC_ID,
            to_account_id: HSBC_ID,
            amount: 10,
          },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      // Source account does not belong to payer
      mockSettlementsRepo.findAuthorizedAccountForUser.mockResolvedValueOnce(
        null,
      );
      await expect(
        service.create({ from_account_id: MONZO_ID, amount: 10 }, EDUARDO_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('delete', () => {
    it('deletes settlement and reverses linked bank account balances', async () => {
      mockSettlementsRepo.findById.mockResolvedValue({
        id: 'set-del',
        from_user_id: MONICA_ID,
        to_user_id: EDUARDO_ID,
        from_account_id: MONZO_ID,
        to_account_id: HSBC_ID,
        amount_minor: 1500,
        settled_at: '2026-12-01T12:00:00Z',
        created_by_id: EDUARDO_ID,
        note: null,
      });
      mockSettlementsRepo.delete.mockResolvedValue(true);
      mockSettlementsRepo.adjustAccountBalanceMinor.mockResolvedValue(true);

      const res = await service.delete('set-del');

      expect(mockSettlementsRepo.delete).toHaveBeenCalledWith('set-del');
      expect(
        mockSettlementsRepo.adjustAccountBalanceMinor,
      ).toHaveBeenNthCalledWith(1, MONZO_ID, 1500);
      expect(
        mockSettlementsRepo.adjustAccountBalanceMinor,
      ).toHaveBeenNthCalledWith(2, HSBC_ID, -1500);
      expect(res).toEqual({ success: true });
    });

    it('rejects empty id and missing settlement', async () => {
      await expect(service.delete('')).rejects.toThrow(BadRequestException);

      mockSettlementsRepo.findById.mockResolvedValueOnce(null);
      await expect(service.delete('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('Rule F3 — Agreed-Responsibility Debt Guard in DashboardSummaryService', () => {
    it('accrues £0 partner debt for agreed_responsibility bills (partner rent £1,200 + user bills £710.73) and tracks only reimbursable_split cleared by settlements', async () => {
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

      const dashboardUserRepo = {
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

      const dashboardAccountsRepo = {
        fetchAccountsWithBalances: jest.fn().mockResolvedValue([
          {
            id: HSBC_ID,
            user_id: EDUARDO_ID,
            name: 'HSBC Main',
            balance_minor: 200000,
            included_in_safe_to_spend: true,
          },
        ]),
        fetchAccountMemberships: jest.fn().mockResolvedValue([
          {
            account_id: HSBC_ID,
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
        ]),
      };

      const txList = [
        // Partner pays £1,200 rent as agreed household responsibility -> £0 debt
        {
          id: 'tx-rent',
          user_id: MONICA_ID,
          account_id: MONZO_ID,
          category_id: 'cat-rent',
          amount_minor: 120000,
          type: 'expense',
          responsibility_type: 'agreed_responsibility',
          date: '2026-12-01',
          note: 'Rent',
          paid_by_id: MONICA_ID,
        },
        // Eduardo pays £710.73 utilities/council tax as agreed responsibility -> £0 debt
        {
          id: 'tx-bills',
          user_id: EDUARDO_ID,
          account_id: HSBC_ID,
          category_id: 'cat-bills',
          amount_minor: 71073,
          type: 'expense',
          responsibility_type: 'agreed_responsibility',
          date: '2026-12-01',
          note: 'Household Bills',
          paid_by_id: EDUARDO_ID,
        },
        // Eduardo pays £100 dinner explicitly marked reimbursable_split (50/50) -> Monica owes £50
        {
          id: 'tx-dinner',
          user_id: EDUARDO_ID,
          account_id: HSBC_ID,
          category_id: 'cat-dining',
          amount_minor: 10000,
          type: 'expense',
          responsibility_type: 'reimbursable_split',
          date: '2026-12-01',
          note: 'Shared Dinner',
          paid_by_id: EDUARDO_ID,
        },
      ];

      const allocations = [
        // Even if agreed_responsibility had cross-user allocations, Rule F3 guarantees £0 partner debt
        { transaction_id: 'tx-rent', user_id: EDUARDO_ID, amount_minor: 60000 },
        { transaction_id: 'tx-rent', user_id: MONICA_ID, amount_minor: 60000 },
        {
          transaction_id: 'tx-bills',
          user_id: EDUARDO_ID,
          amount_minor: 35537,
        },
        {
          transaction_id: 'tx-bills',
          user_id: MONICA_ID,
          amount_minor: 35536,
        },
        {
          transaction_id: 'tx-dinner',
          user_id: EDUARDO_ID,
          amount_minor: 5000,
        },
        {
          transaction_id: 'tx-dinner',
          user_id: MONICA_ID,
          amount_minor: 5000,
        },
      ];

      const mockTxRepo = {
        getAll: jest
          .fn()
          .mockResolvedValueOnce(txList)
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce(txList)
          .mockResolvedValueOnce([]),
        fetchAllocations: jest.fn().mockResolvedValue(allocations),
        fetchActiveRecurring: jest.fn().mockResolvedValue([]),
        fetchSettlements: jest
          .fn()
          // Run 1: Before settlement -> only £50 reimbursable dinner counts (NOT rent or household bills)
          .mockResolvedValueOnce([])
          // Run 2: After Monica settles £50 -> net debt is £0.00
          .mockResolvedValueOnce([
            {
              from_user_id: MONICA_ID,
              to_user_id: EDUARDO_ID,
              amount_minor: 5000,
            },
          ]),
      };

      const dashboardService = new DashboardSummaryService(
        mockSupabaseService as unknown as SupabaseService,
        dashboardUserRepo as unknown as UserRepository,
        dashboardAccountsRepo as unknown as AccountsRepository,
        mockTxRepo as unknown as TransactionsRepository,
        {
          fetchActiveBudgets: jest.fn().mockResolvedValue([]),
        } as unknown as BudgetsRepository,
        { getAiCompletion: jest.fn() } as unknown as AiService,
      );

      const beforeSettlement = (await dashboardService.getDashboardSummary(
        true,
      )) as { partnerDebt: { netOwedToMe: number } };
      expect(beforeSettlement.partnerDebt.netOwedToMe).toBe(50);

      const afterSettlement = (await dashboardService.getDashboardSummary(
        true,
      )) as { partnerDebt: { netOwedToMe: number } };
      expect(afterSettlement.partnerDebt.netOwedToMe).toBe(0);

      jest.useRealTimers();
    });
  });
});
