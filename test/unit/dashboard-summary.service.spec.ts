import { Test, TestingModule } from '@nestjs/testing';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/ai/services/ai.service';
import { UserRepository } from 'src/repositories/user/user.repository';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import { getUtcMonthBounds } from 'src/utils/common/date.util';

interface PaydayMetricsResult {
  daysUntilPayday: number;
  paydayProgress: number;
  nextPaydayDate: Date;
}

interface DashboardSummaryTestResult {
  totalBalance: number;
  safeToSpendBalance: number;
  safeToSpend: number;
  monthlyExpenses: number;
  daysUntilPayday: number;
  paydayProgress: number;
  nextPaydayDate: string;
  partnerDebt: {
    netOwedToMe: number;
    partnerName: string | null;
  };
}

describe('DashboardSummaryService & UTC/BST Date Boundaries', () => {
  let service: DashboardSummaryService;

  const mockSupabaseClient = {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: { id: 'test-user-id' } },
        error: null,
      }),
    },
  };

  const mockSupabaseService = {
    getClient: jest.fn().mockReturnValue(mockSupabaseClient),
  };

  const mockUserRepository = {
    fetchHouseholdId: jest.fn().mockResolvedValue('test-household-id'),
    fetchHouseholdMembers: jest
      .fn()
      .mockResolvedValue(['test-user-id', 'test-partner-id']),
    fetchPartnerProfile: jest
      .fn()
      .mockResolvedValue({ first_name: 'Monica', email: 'monica@test.com' }),
    fetchUserProfile: jest
      .fn()
      .mockResolvedValue({ payday_day: 25, minimum_safe_buffer: 500 }),
  };

  const mockAccountsRepository = {
    fetchAccountsWithBalances: jest.fn().mockResolvedValue([
      {
        id: 'acc-1',
        user_id: 'test-user-id',
        name: 'HSBC',
        balance_minor: 500000,
        included_in_safe_to_spend: true,
      },
    ]),
    fetchAccountMemberships: jest.fn().mockResolvedValue([
      {
        account_id: 'acc-1',
        user_id: 'test-user-id',
        ownership_percentage: 100,
      },
    ]),
  };

  const mockTransactionsRepository = {
    getAll: jest.fn().mockResolvedValue([]),
    fetchAllocations: jest.fn().mockResolvedValue([]),
    fetchActiveRecurring: jest
      .fn()
      .mockResolvedValue([
        { id: '1', amount: 200, type: 'expense', is_active: true },
      ]),
    fetchSettlements: jest.fn().mockResolvedValue([]),
  };

  const mockBudgetsRepository = {
    fetchActiveBudgets: jest
      .fn()
      .mockResolvedValue([{ amount: 1500, category_id: 'cat-1' }]),
  };

  const mockAiService = {
    getAiCompletion: jest.fn(),
  };

  const invokePaydayMetrics = (
    now: Date,
    paydayDay: number,
  ): PaydayMetricsResult =>
    (
      service as unknown as {
        calculatePaydayMetrics: (
          currentDate: Date,
          targetDay: number,
        ) => PaydayMetricsResult;
      }
    ).calculatePaydayMetrics(now, paydayDay);

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardSummaryService,
        {
          provide: SupabaseService,
          useValue: mockSupabaseService,
        },
        {
          provide: UserRepository,
          useValue: mockUserRepository,
        },
        {
          provide: AccountsRepository,
          useValue: mockAccountsRepository,
        },
        {
          provide: TransactionsRepository,
          useValue: mockTransactionsRepository,
        },
        {
          provide: BudgetsRepository,
          useValue: mockBudgetsRepository,
        },
        {
          provide: AiService,
          useValue: mockAiService,
        },
      ],
    }).compile();

    service = module.get<DashboardSummaryService>(DashboardSummaryService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('calculatePaydayMetrics', () => {
    it('calculates payday metrics correctly when payday is in the future this month', () => {
      const now = new Date('2026-07-10T12:00:00Z');
      const result = invokePaydayMetrics(now, 25);

      expect(result.daysUntilPayday).toBe(15);
      expect(result.paydayProgress).toBeCloseTo(15 / 30, 5);
      expect(result.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2026-07-25',
      );
      expect(result.nextPaydayDate.getUTCDate()).toBe(25);
      expect(result.nextPaydayDate.getUTCMonth()).toBe(6); // July
    });

    it('returns daysUntilPayday = 0 and paydayProgress = 1 on payday itself', () => {
      const now = new Date('2026-07-25T09:30:00Z');
      const result = invokePaydayMetrics(now, 25);

      expect(result.daysUntilPayday).toBe(0);
      expect(result.paydayProgress).toBe(1);
      expect(result.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2026-07-25',
      );
    });

    it('rolls forward to next month when today is past the payday day', () => {
      const now = new Date('2026-07-26T12:00:00Z');
      const result = invokePaydayMetrics(now, 25);

      expect(result.daysUntilPayday).toBe(30);
      expect(result.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2026-08-25',
      );
      expect(result.nextPaydayDate.getUTCMonth()).toBe(7); // August
      expect(result.nextPaydayDate.getUTCDate()).toBe(25);
    });

    it('clamps payday to month length and returns 0 days left on Feb 28 for payday 31', () => {
      const now = new Date('2026-02-28T15:00:00Z');
      const result = invokePaydayMetrics(now, 31);

      expect(result.daysUntilPayday).toBe(0);
      expect(result.paydayProgress).toBe(1);
      expect(result.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2026-02-28',
      );
    });

    it('handles year rollover cleanly on Jan 1 payday and past Dec payday', () => {
      const jan1 = invokePaydayMetrics(new Date('2026-01-01T00:05:00Z'), 1);
      expect(jan1.daysUntilPayday).toBe(0);
      expect(jan1.paydayProgress).toBe(1);
      expect(jan1.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2026-01-01',
      );

      const dec26 = invokePaydayMetrics(new Date('2026-12-26T18:00:00Z'), 25);
      expect(dec26.daysUntilPayday).toBe(30);
      expect(dec26.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2027-01-25',
      );
    });

    it('remains exact across UK BST/DST clock-change boundaries (March and October)', () => {
      // UK clocks spring forward on 2026-03-29 (23h local day)
      const beforeSpringDst = invokePaydayMetrics(
        new Date('2026-03-28T12:00:00Z'),
        30,
      );
      expect(beforeSpringDst.daysUntilPayday).toBe(2);
      expect(beforeSpringDst.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2026-03-30',
      );

      // UK clocks fall back on 2026-10-25 (25h local day)
      const onAutumnDstPayday = invokePaydayMetrics(
        new Date('2026-10-25T12:00:00Z'),
        25,
      );
      expect(onAutumnDstPayday.daysUntilPayday).toBe(0);
      expect(onAutumnDstPayday.paydayProgress).toBe(1);
      expect(onAutumnDstPayday.nextPaydayDate.toISOString().split('T')[0]).toBe(
        '2026-10-25',
      );
    });
  });

  describe('getDashboardSummary', () => {
    it('calculates Safe to Spend and returns linked partnerName', async () => {
      const result = (await service.getDashboardSummary(
        true,
      )) as DashboardSummaryTestResult;

      // Formula: safeToSpendBalance (5000) - totalBudgeted (1500) - totalRecurring (200) - minimumSafeBuffer (500) = 2800
      expect(result.safeToSpend).toBe(2800);
      expect(result.totalBalance).toBe(5000);
      expect(result.safeToSpendBalance).toBe(5000);
      expect(result.daysUntilPayday).toBeDefined();
      expect(result.partnerDebt.partnerName).toBe('Monica');
    });

    it('returns partnerName: null when no partner is linked (unlinked single-user state)', async () => {
      mockUserRepository.fetchHouseholdId.mockResolvedValueOnce(null);

      const result = (await service.getDashboardSummary(
        true,
      )) as DashboardSummaryTestResult;

      expect(result.partnerDebt).toEqual({
        netOwedToMe: 0,
        partnerName: null,
      });
      expect(mockUserRepository.fetchPartnerProfile).not.toHaveBeenCalled();
    });

    it('returns partnerName: null when household contains only the current user', async () => {
      mockUserRepository.fetchHouseholdMembers.mockResolvedValueOnce([
        'test-user-id',
      ]);

      const result = (await service.getDashboardSummary(
        true,
      )) as DashboardSummaryTestResult;

      expect(result.partnerDebt).toEqual({
        netOwedToMe: 0,
        partnerName: null,
      });
      expect(mockUserRepository.fetchPartnerProfile).not.toHaveBeenCalled();
    });

    it('uses UTC month boundaries during BST so June 30 is excluded from July expenses', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-07-15T12:00:00.000Z'));

      mockTransactionsRepository.getAll
        .mockResolvedValueOnce([
          {
            id: 'tx-june-30',
            user_id: 'test-user-id',
            account_id: 'acc-1',
            category_id: 'cat-1',
            amount_minor: 9900,
            type: 'expense',
            date: '2026-06-30',
            note: 'End of June',
            paid_by_id: 'test-user-id',
          },
          {
            id: 'tx-july-1',
            user_id: 'test-user-id',
            account_id: 'acc-1',
            category_id: 'cat-1',
            amount_minor: 4500,
            type: 'expense',
            date: '2026-07-01',
            note: 'First of July',
            paid_by_id: 'test-user-id',
          },
        ])
        .mockResolvedValueOnce([]);

      mockTransactionsRepository.fetchAllocations.mockResolvedValueOnce([
        {
          transaction_id: 'tx-june-30',
          user_id: 'test-user-id',
          amount_minor: 9900,
        },
        {
          transaction_id: 'tx-july-1',
          user_id: 'test-user-id',
          amount_minor: 4500,
        },
      ]);

      const result = (await service.getDashboardSummary(
        true,
      )) as DashboardSummaryTestResult;

      // Only the 2026-07-01 expense (£45) counts toward July; 2026-06-30 (£99) is excluded even under BST
      expect(result.monthlyExpenses).toBe(45);
      expect(result.nextPaydayDate).toBe('2026-07-25');
      expect(result.daysUntilPayday).toBe(10);
    });
  });

  describe('UTC/BST Month Boundaries (date.util, TransactionsRepository, AnalyticsService)', () => {
    it('computes exact UTC bounds for BST months and December rollover', () => {
      expect(getUtcMonthBounds(2026, 7)).toEqual({
        startIso: '2026-07-01T00:00:00.000Z',
        endIso: '2026-08-01T00:00:00.000Z',
        startDate: '2026-07-01',
        endDate: '2026-08-01',
      });

      expect(getUtcMonthBounds(2026, 12)).toEqual({
        startIso: '2026-12-01T00:00:00.000Z',
        endIso: '2027-01-01T00:00:00.000Z',
        startDate: '2026-12-01',
        endDate: '2027-01-01',
      });
    });

    it('passes exact UTC ISO bounds in TransactionsRepository.getAll during BST', async () => {
      const queryBuilder = {
        select: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockReturnThis(),
        order: jest.fn().mockResolvedValue({ data: [], error: null }),
      };
      const supabaseSvc = {
        getClient: jest.fn(() => ({
          from: jest.fn(() => queryBuilder),
        })),
      } as unknown as SupabaseService;

      const repo = new TransactionsRepository(supabaseSvc);
      await repo.getAll({ month: '07', year: '2026' });

      expect(queryBuilder.gte).toHaveBeenCalledWith(
        'date',
        '2026-07-01T00:00:00.000Z',
      );
      expect(queryBuilder.lt).toHaveBeenCalledWith(
        'date',
        '2026-08-01T00:00:00.000Z',
      );
    });

    it('passes exact UTC YYYY-MM-DD bounds in AnalyticsService.getAnalytics during BST', async () => {
      const queryBuilder = {
        select: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lt: jest.fn().mockResolvedValue({ data: [], error: null }),
      };
      const supabaseSvc = {
        getClient: jest.fn(() => ({
          auth: {
            getUser: jest.fn().mockResolvedValue({
              data: { user: { id: 'test-user-id' } },
            }),
          },
          from: jest.fn(() => queryBuilder),
        })),
      } as unknown as SupabaseService;

      const analyticsService = new AnalyticsService(
        supabaseSvc,
        mockUserRepository as unknown as UserRepository,
        mockTransactionsRepository as unknown as TransactionsRepository,
      );

      await analyticsService.getAnalytics('07', '2026', 'combined');

      expect(queryBuilder.gte).toHaveBeenCalledWith('date', '2026-07-01');
      expect(queryBuilder.lt).toHaveBeenCalledWith('date', '2026-08-01');
    });
  });
});
