import { Test, TestingModule } from '@nestjs/testing';
import { DashboardSummaryService } from 'src/services/dashboard-summary.service';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/services/ai.service';
import { UserRepository } from 'src/repositories/user.repository';
import { AccountsRepository } from 'src/repositories/accounts.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { BudgetsRepository } from 'src/repositories/budgets.repository';

describe('DashboardSummaryService', () => {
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
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('calculatePaydayMetrics', () => {
    it('should calculate payday metrics correctly when payday is in the future this month', () => {
      const now = new Date('2026-07-10T12:00:00Z');
      const paydayDay = 25;

      const result = (service as any).calculatePaydayMetrics(now, paydayDay);

      expect(result.daysUntilPayday).toBe(15);
      expect(result.nextPaydayDate.getDate()).toBe(25);
      expect(result.nextPaydayDate.getMonth()).toBe(6); // July
    });

    it('should calculate payday metrics correctly when today is past the payday day', () => {
      const now = new Date('2026-07-26T12:00:00Z');
      const paydayDay = 25;

      const result = (service as any).calculatePaydayMetrics(now, paydayDay);

      expect(result.nextPaydayDate.getMonth()).toBe(7); // August
      expect(result.nextPaydayDate.getDate()).toBe(25);
    });
  });

  describe('getDashboardSummary', () => {
    it('should calculate Safe to Spend correctly', async () => {
      const result = await service.getDashboardSummary(true);

      // Formula: safeToSpendBalance (5000) - totalBudgeted (1500) - totalRecurring (200) - minimumSafeBuffer (500) = 2800
      expect(result.safeToSpend).toBe(2800);
      expect(result.totalBalance).toBe(5000);
      expect(result.safeToSpendBalance).toBe(5000);
      expect(result.daysUntilPayday).toBeDefined();
    });
  });
});
