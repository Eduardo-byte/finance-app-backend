import { Test, TestingModule } from '@nestjs/testing';
import { DashboardSummaryService } from 'src/services/dashboard-summary.service';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/services/ai.service';

describe('DashboardSummaryService', () => {
  let service: DashboardSummaryService;

  const mockSupabaseClient = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    single: jest.fn().mockReturnThis(),
    // To make it awaitable when select() or other methods are the last in the chain
    then: jest.fn().mockImplementation(function (onFulfilled) {
      return Promise.resolve(this._mockData).then(onFulfilled);
    }),
    _mockData: { data: [], error: null },
  };

  const mockSupabaseService = {
    getClient: jest.fn().mockReturnValue(mockSupabaseClient),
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
          provide: AiService,
          useValue: mockAiService,
        },
      ],
    }).compile();

    service = module.get<DashboardSummaryService>(DashboardSummaryService);
    mockSupabaseClient._mockData = { data: [], error: null };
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
      // Setup mock data for consecutive calls
      const mockProfile = {
        data: { payday_day: 25, minimum_safe_buffer: 500 },
        error: null,
      };
      const mockAccounts = {
        data: [
          { balance: 5000, included_in_safe_to_spend: true },
          { balance: 2000, included_in_safe_to_spend: false },
        ],
        error: null,
      };
      const mockIncome = { data: [{ amount: 3000 }], error: null };
      const mockExpense = { data: [{ amount: 1000 }], error: null };
      const mockBudgets = { data: [{ amount: 1500 }], error: null };
      const mockRecurring = {
        data: [{ id: '1', amount: 200, type: 'expense', is_active: true }],
        error: null,
      };
      const mockRecent = { data: [], error: null };

      // We mock then() to return values in sequence
      let callCount = 0;
      const responses = [
        mockProfile,
        mockAccounts,
        mockIncome,
        mockExpense,
        mockBudgets,
        mockRecurring,
        mockRecent,
      ];

      mockSupabaseClient.then.mockImplementation(function (onFulfilled) {
        return Promise.resolve(responses[callCount++]).then(onFulfilled);
      });

      const result = await service.getDashboardSummary(true);

      // Formula: safeToSpendBalance (5000) - totalBudgeted (1500) - totalRecurring (200) - minimumSafeBuffer (500) = 2800
      expect(result.safeToSpend).toBe(2800);
      expect(result.totalBalance).toBe(7000);
      expect(result.safeToSpendBalance).toBe(5000);
      expect(result.daysUntilPayday).toBeDefined();
    });
  });
});
