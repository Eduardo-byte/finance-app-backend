import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { CalendarRepository } from 'src/repositories/calendar/calendar.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { CalendarService } from 'src/services/calendar/calendar.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import { calculateDailyCalendarProjection } from 'src/utils/calendar/calendar-projection.util';

describe('Phase 5 Milestone 5.3 — Daily Projected Balance Engine & CalendarService.getProjection', () => {
  describe('calculateDailyCalendarProjection (pure integer-pence UTC math)', () => {
    it('tracks day-by-day projected balances, low-buffer warnings, negative dips, and payday recovery', () => {
      const projection = calculateDailyCalendarProjection({
        viewMode: 'personal',
        from: '2026-04-01',
        to: '2026-04-05',
        todayDate: '2026-04-01',
        startingBalanceMinor: 50000, // £500.00
        minimumSafeBufferMinor: 20000, // £200.00
        events: [
          {
            id: 'ev-paid-ignored',
            isVirtual: false,
            title: 'Already Paid Rent',
            event_type: 'direct_debit',
            direction: 'outflow',
            amount_minor: 70000,
            amount: 700,
            due_date: '2026-04-01',
            status: 'paid',
            scope: 'shared',
            responsibility_type: 'agreed_responsibility',
            account_id: 'acc-1',
            reconciled_transaction_id: 'tx-1',
          },
          {
            id: 'ev-bill-1',
            isVirtual: true,
            title: 'Car Insurance',
            event_type: 'direct_debit',
            direction: 'outflow',
            amount_minor: 35000, // -£350.00 -> £150.00 (below £200 buffer!)
            amount: 350,
            due_date: '2026-04-02',
            status: 'planned',
            scope: 'private',
            responsibility_type: 'personal',
            account_id: 'acc-1',
            reconciled_transaction_id: null,
          },
          {
            id: 'ev-bill-2',
            isVirtual: false,
            title: 'Annual Service',
            event_type: 'one_off',
            direction: 'outflow',
            amount_minor: 20000, // -£200.00 -> -£50.00 (negative!)
            amount: 200,
            due_date: '2026-04-03',
            status: 'planned',
            scope: 'private',
            responsibility_type: 'personal',
            account_id: 'acc-1',
            reconciled_transaction_id: null,
          },
          {
            id: 'ev-milestone',
            isVirtual: false,
            title: '0% Promo Notice',
            event_type: 'promo_expiry',
            direction: 'milestone',
            amount_minor: 100000, // milestone -> 0 cash impact
            amount: 1000,
            due_date: '2026-04-03',
            status: 'planned',
            scope: 'private',
            responsibility_type: 'personal',
            account_id: null,
            reconciled_transaction_id: null,
          },
          {
            id: 'ev-skipped',
            isVirtual: false,
            title: 'Skipped Subscription',
            event_type: 'bill',
            direction: 'outflow',
            amount_minor: 1500,
            amount: 15,
            due_date: '2026-04-03',
            status: 'skipped',
            scope: 'private',
            responsibility_type: 'personal',
            account_id: 'acc-1',
            reconciled_transaction_id: null,
          },
          {
            id: 'ev-salary',
            isVirtual: true,
            title: 'Primary Salary',
            event_type: 'income',
            direction: 'inflow',
            amount_minor: 244000, // +£2,440.00 -> £2,390.00 (recovered!)
            amount: 2440,
            due_date: '2026-04-04',
            status: 'planned',
            scope: 'private',
            responsibility_type: 'personal',
            account_id: 'acc-1',
            reconciled_transaction_id: null,
          },
        ],
      });

      expect(projection.days).toHaveLength(5);

      // Day 1 (Apr 1): paid rent has 0 impact -> still £500.00
      expect(projection.days[0]).toMatchObject({
        date: '2026-04-01',
        isToday: true,
        projectedBalanceMinor: 50000,
        belowBuffer: false,
        isNegative: false,
      });

      // Day 2 (Apr 2): £500 - £350 = £150 (below £200 buffer, not negative)
      expect(projection.days[1]).toMatchObject({
        date: '2026-04-02',
        outflowMinor: 35000,
        projectedBalanceMinor: 15000,
        belowBuffer: true,
        isNegative: false,
      });

      // Day 3 (Apr 3): £150 - £200 = -£50 (below buffer AND negative; milestone & skipped ignored)
      expect(projection.days[2]).toMatchObject({
        date: '2026-04-03',
        outflowMinor: 20000,
        projectedBalanceMinor: -5000,
        belowBuffer: true,
        isNegative: true,
      });

      // Day 4 (Apr 4): -£50 + £2,440 = £2,390 (recovered!)
      expect(projection.days[3]).toMatchObject({
        date: '2026-04-04',
        inflowMinor: 244000,
        projectedBalanceMinor: 239000,
        belowBuffer: false,
        isNegative: false,
      });

      expect(projection).toMatchObject({
        startingBalanceMinor: 50000,
        openingBalanceMinor: 50000,
        endingBalanceMinor: 239000,
        lowestBalanceMinor: -5000,
        lowestBalanceDate: '2026-04-03',
        belowBufferDaysCount: 2,
        firstBelowBufferDate: '2026-04-02',
        negativeBalanceDaysCount: 1,
        firstNegativeBalanceDate: '2026-04-03',
        totalScheduledInflowMinor: 244000,
        totalScheduledOutflowMinor: 55000,
      });
    });

    it('carries forward open cashflows between today and a future from date and tracks overdue unpaid items', () => {
      const projection = calculateDailyCalendarProjection({
        viewMode: 'personal',
        from: '2026-04-10',
        to: '2026-04-12',
        todayDate: '2026-04-05',
        startingBalanceMinor: 100000, // £1,000.00 on Apr 5
        minimumSafeBufferMinor: 20000,
        events: [
          {
            id: 'ev-overdue',
            isVirtual: false,
            title: 'Overdue Water Bill',
            event_type: 'bill',
            direction: 'outflow',
            amount_minor: 4500,
            amount: 45,
            due_date: '2026-04-02',
            status: 'overdue',
            scope: 'private',
            responsibility_type: 'personal',
            account_id: 'acc-1',
            reconciled_transaction_id: null,
          },
          {
            id: 'ev-between',
            isVirtual: true,
            title: 'Pre-Window Council Tax',
            event_type: 'direct_debit',
            direction: 'outflow',
            amount_minor: 25000, // -£250 on Apr 7 (between today Apr 5 and from Apr 10)
            amount: 250,
            due_date: '2026-04-07',
            status: 'planned',
            scope: 'shared',
            responsibility_type: 'agreed_responsibility',
            account_id: 'acc-1',
            reconciled_transaction_id: null,
          },
          {
            id: 'ev-in-window',
            isVirtual: false,
            title: 'Fuel Stop',
            event_type: 'fuel',
            direction: 'outflow',
            amount_minor: 6000,
            amount: 60,
            due_date: '2026-04-11',
            status: 'planned',
            scope: 'private',
            responsibility_type: 'personal',
            account_id: 'acc-1',
            reconciled_transaction_id: null,
          },
        ],
      });

      expect(projection.openingBalanceMinor).toBe(75000); // £1,000 - £250 pre-window bill
      expect(projection.endingBalanceMinor).toBe(69000); // £750 - £60 fuel
      expect(projection.overdueUnpaidMinor).toBe(4500);
      expect(projection.overdueUnpaidCount).toBe(1);
    });
  });

  describe('CalendarService.getProjection (spendable cash, pending tx, Personal vs Household)', () => {
    let service: CalendarService;

    const mockCalendarRepo = {
      findEventsInRange: jest.fn(),
      findById: jest.fn(),
      findByReconciledTransactionId: jest.fn(),
      findAccessibleAccount: jest.fn(),
      findAccessibleTransaction: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      linkTransactionToPlannedEvent: jest.fn(),
      delete: jest.fn(),
    };

    const mockTransactionsRepo = {
      getAll: jest.fn(),
      getRecurring: jest.fn(),
      findRecurringById: jest.fn(),
      updateRecurring: jest.fn(),
      delete: jest.fn(),
    };

    const mockTransactionsService = {
      create: jest.fn(),
    };

    const mockIncomeSourcesRepo = {
      getAll: jest.fn(),
    };

    const mockAccountsRepo = {
      fetchAccountsWithBalances: jest.fn(),
      fetchAccountMemberships: jest.fn(),
    };

    const mockUserRepo = {
      fetchUserProfile: jest.fn(),
    };

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CalendarService,
          { provide: CalendarRepository, useValue: mockCalendarRepo },
          { provide: TransactionsRepository, useValue: mockTransactionsRepo },
          { provide: TransactionsService, useValue: mockTransactionsService },
          { provide: IncomeSourcesRepository, useValue: mockIncomeSourcesRepo },
          { provide: AccountsRepository, useValue: mockAccountsRepo },
          { provide: UserRepository, useValue: mockUserRepo },
        ],
      }).compile();

      service = module.get<CalendarService>(CalendarService);
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    it('excludes emergency/savings/credit accounts, deducts pending outflows, and isolates Personal vs Household', async () => {
      mockAccountsRepo.fetchAccountsWithBalances.mockResolvedValue([
        {
          id: 'acc-personal',
          user_id: 'user-1',
          name: 'Personal Current',
          type: 'checking',
          account_purpose: 'spending',
          balance_minor: 100000, // £1,000
          included_in_safe_to_spend: true,
          is_joint: false,
        },
        {
          id: 'acc-joint',
          user_id: 'user-1',
          name: 'Joint Current',
          type: 'checking',
          account_purpose: 'spending',
          balance_minor: 60000, // £600 total -> £300 personal share (50%)
          included_in_safe_to_spend: true,
          is_joint: true,
        },
        {
          id: 'acc-emergency',
          user_id: 'user-1',
          name: 'Emergency Fund',
          type: 'savings',
          account_purpose: 'emergency_fund',
          balance_minor: 500000, // £5,000 -> EXCLUDED!
          included_in_safe_to_spend: false,
          is_joint: false,
        },
        {
          id: 'acc-partner',
          user_id: 'partner-1',
          name: 'Partner Current',
          type: 'checking',
          account_purpose: 'spending',
          balance_minor: 80000, // £800 -> household only!
          included_in_safe_to_spend: true,
          is_joint: false,
        },
      ]);

      mockAccountsRepo.fetchAccountMemberships.mockResolvedValue([
        {
          account_id: 'acc-personal',
          user_id: 'user-1',
          ownership_percentage: 100,
        },
        {
          account_id: 'acc-joint',
          user_id: 'user-1',
          ownership_percentage: 50,
        },
        {
          account_id: 'acc-emergency',
          user_id: 'user-1',
          ownership_percentage: 100,
        },
        {
          account_id: 'acc-partner',
          user_id: 'partner-1',
          ownership_percentage: 100,
        },
      ]);

      mockTransactionsRepo.getAll.mockResolvedValue([
        {
          id: 'tx-pending-1',
          user_id: 'user-1',
          account_id: 'acc-personal',
          amount_minor: 5000, // -£50 pending
          type: 'expense',
          status: 'pending',
          date: '2026-04-01',
          paid_by_id: 'user-1',
        },
      ]);

      mockUserRepo.fetchUserProfile.mockResolvedValue({
        id: 'user-1',
        minimum_safe_buffer: 300, // £300 buffer
      });

      mockCalendarRepo.findEventsInRange.mockResolvedValue([]);
      mockTransactionsRepo.getRecurring.mockResolvedValue([
        {
          id: 'rec-own',
          user_id: 'user-1',
          account_id: 'acc-personal',
          amount: 1100, // -£1,100 -> drops personal below £300 buffer!
          type: 'expense',
          note: 'Rent',
          frequency: 'monthly',
          next_run_date: '2026-04-03',
          is_active: true,
          is_shared: true,
        },
      ]);
      mockIncomeSourcesRepo.getAll.mockResolvedValue([]);

      const personalProj = await service.getProjection(
        'user-1',
        { from: '2026-04-01', to: '2026-04-04', view: 'personal' },
        new Date('2026-04-01T08:00:00Z'),
      );

      // Personal starting cash = £1,000 + £300 (50% joint) - £50 pending = £1,250.00 (Emergency £5,000 & Partner £800 excluded!)
      expect(personalProj.startingBalanceMinor).toBe(125000);
      expect(personalProj.minimumSafeBufferMinor).toBe(30000);
      // Apr 3: £1,250 - £1,100 = £150 -> below £300 buffer!
      expect(personalProj.endingBalanceMinor).toBe(15000);
      expect(personalProj.belowBufferDaysCount).toBe(2); // Apr 3 & Apr 4
      expect(personalProj.firstBelowBufferDate).toBe('2026-04-03');
      expect(personalProj.negativeBalanceDaysCount).toBe(0);

      const householdProj = await service.getProjection(
        'user-1',
        { from: '2026-04-01', to: '2026-04-04', view: 'household' },
        new Date('2026-04-01T08:00:00Z'),
      );

      // Household starting cash = £1,000 + £600 (100% joint) + £800 (partner) - £50 pending = £2,350.00 (Emergency £5,000 still excluded!)
      expect(householdProj.startingBalanceMinor).toBe(235000);
      expect(householdProj.endingBalanceMinor).toBe(125000);
      expect(householdProj.belowBufferDaysCount).toBe(0);
    });

    it('rejects invalid date ranges, spans exceeding 366 days, and invalid view parameters', async () => {
      await expect(
        service.getProjection('user-1', {
          from: '2026-05-10',
          to: '2026-05-01',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.getProjection('user-1', {
          from: '2026-01-01',
          to: '2027-06-01',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.getProjection('user-1', {
          view: 'invalid',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
