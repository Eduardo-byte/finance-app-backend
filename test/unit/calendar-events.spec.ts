import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CalendarRepository } from 'src/repositories/calendar/calendar.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { CalendarService } from 'src/services/calendar/calendar.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';

describe('Phase 5 Milestone 5.2 — CalendarService CRUD, Status Lifecycle & 1-to-1 Reconciliation', () => {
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

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CalendarService,
        { provide: CalendarRepository, useValue: mockCalendarRepo },
        { provide: TransactionsRepository, useValue: mockTransactionsRepo },
        { provide: TransactionsService, useValue: mockTransactionsService },
        { provide: IncomeSourcesRepository, useValue: mockIncomeSourcesRepo },
      ],
    }).compile();

    service = module.get<CalendarService>(CalendarService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createEvent', () => {
    it('creates a future planned expense without prematurely creating any posted transaction', async () => {
      mockCalendarRepo.findAccessibleAccount.mockResolvedValue({
        id: 'acc-1',
        name: 'Current Account',
      });
      mockCalendarRepo.create.mockResolvedValue({
        id: 'pe-1',
        user_id: 'user-1',
        account_id: 'acc-1',
        category_id: null,
        recurring_id: null,
        income_source_id: null,
        debt_id: null,
        reconciled_transaction_id: null,
        title: 'Annual Car MOT',
        event_type: 'one_off',
        direction: 'outflow',
        amount_minor: 5485,
        due_date: '2026-05-15',
        status: 'planned',
        responsibility_type: 'personal',
        scope: 'private',
        note: 'Garage booking',
        created_at: '2026-04-01T10:00:00Z',
        accounts: { name: 'Current Account' },
        categories: null,
      });

      const created = await service.createEvent(
        {
          title: 'Annual Car MOT',
          event_type: 'one_off',
          amount: 54.85,
          due_date: '2026-05-15',
          account_id: 'acc-1',
          scope: 'private',
          note: 'Garage booking',
        },
        'user-1',
        new Date('2026-04-01T12:00:00Z'),
      );

      expect(mockTransactionsService.create).not.toHaveBeenCalled();
      expect(mockCalendarRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'user-1',
          title: 'Annual Car MOT',
          event_type: 'one_off',
          direction: 'outflow',
          amount_minor: 5485,
          due_date: '2026-05-15',
          status: 'planned',
          scope: 'private',
        }),
      );
      expect(created.amount).toBe(54.85);
      expect(created.account_name).toBe('Current Account');
      expect(created.isVirtual).toBe(false);
    });

    it('defaults income events to inflow + private scope and promo_expiry to milestone', async () => {
      mockCalendarRepo.create.mockImplementation((payload) =>
        Promise.resolve({
          id: 'pe-auto',
          ...payload,
          reconciled_transaction_id: null,
          created_at: '2026-04-01T00:00:00Z',
        }),
      );

      const incomeEv = await service.createEvent(
        {
          title: 'Bonus Payout',
          event_type: 'income',
          amount_minor: 50000,
          due_date: '2026-05-01',
        },
        'user-1',
      );
      expect(incomeEv.direction).toBe('inflow');
      expect(incomeEv.scope).toBe('private');

      const milestoneEv = await service.createEvent(
        {
          title: '0% Card Promo Expiry',
          event_type: 'promo_expiry',
          due_date: '2026-09-01',
        },
        'user-1',
      );
      expect(milestoneEv.direction).toBe('milestone');
      expect(milestoneEv.amount_minor).toBe(0);
    });

    it('rejects invalid title, event_type, negative amount, or missing account', async () => {
      await expect(
        service.createEvent(
          { title: '   ', event_type: 'bill', due_date: '2026-05-01' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createEvent(
          { title: 'Bad Type', event_type: 'unknown', due_date: '2026-05-01' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createEvent(
          {
            title: 'Negative',
            event_type: 'bill',
            amount: -10,
            due_date: '2026-05-01',
          },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);

      mockCalendarRepo.findAccessibleAccount.mockResolvedValue(null);
      await expect(
        service.createEvent(
          {
            title: 'No Access',
            event_type: 'bill',
            account_id: 'acc-hidden',
            due_date: '2026-05-01',
          },
          'user-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getEvents (merged materialization, deduplication & view isolation)', () => {
    it('merges persisted events with virtual recurring/income occurrences without double-counting and isolates Personal view', async () => {
      mockCalendarRepo.findEventsInRange.mockResolvedValue([
        {
          id: 'pe-paid-rent',
          user_id: 'user-1',
          account_id: 'acc-1',
          category_id: null,
          recurring_id: 'rec-rent',
          income_source_id: null,
          debt_id: null,
          reconciled_transaction_id: 'tx-rent-apr',
          title: 'Rent',
          event_type: 'direct_debit',
          direction: 'outflow',
          amount_minor: 71073,
          due_date: '2026-04-01',
          status: 'paid',
          responsibility_type: 'agreed_responsibility',
          scope: 'shared',
          note: null,
          created_at: '2026-03-25T00:00:00Z',
        },
        {
          id: 'pe-overdue',
          user_id: 'user-1',
          account_id: 'acc-1',
          category_id: null,
          recurring_id: null,
          income_source_id: null,
          debt_id: null,
          reconciled_transaction_id: null,
          title: 'Water Bill',
          event_type: 'bill',
          direction: 'outflow',
          amount_minor: 3500,
          due_date: '2026-04-02',
          status: 'planned',
          responsibility_type: 'personal',
          scope: 'private',
          note: null,
          created_at: '2026-03-25T00:00:00Z',
        },
      ]);

      mockTransactionsRepo.getRecurring.mockResolvedValue([
        {
          id: 'rec-rent',
          user_id: 'user-1',
          account_id: 'acc-1',
          amount: 710.73,
          type: 'expense',
          note: 'Rent',
          frequency: 'monthly',
          next_run_date: '2026-04-01',
          is_active: true,
          is_shared: true,
        },
        {
          id: 'rec-partner-only',
          user_id: 'partner-1',
          account_id: 'acc-partner',
          amount: 45,
          type: 'expense',
          note: 'Partner Shared Gym',
          frequency: 'monthly',
          next_run_date: '2026-04-12',
          is_active: true,
          is_shared: true,
        },
      ]);

      mockIncomeSourcesRepo.getAll.mockResolvedValue([
        {
          id: 'inc-1',
          user_id: 'user-1',
          account_id: 'acc-1',
          name: 'Main Salary',
          expected_amount_minor: 244000,
          frequency: 'monthly',
          payday_day: 4,
          weekend_adjustment: 'previous_working_day',
          next_expected_date: '2026-04-02',
          is_household_visible: false,
          is_active: true,
        },
      ]);

      const events = await service.getEvents(
        'user-1',
        { from: '2026-04-01', to: '2026-05-05', view: 'personal' },
        new Date('2026-04-03T10:00:00Z'),
      );

      // Personal view excludes partner-1 recurring bill
      expect(events.some((e) => e.recurring_id === 'rec-partner-only')).toBe(
        false,
      );

      // April 1 Rent is persisted as paid -> virtual April 1 Rent is skipped (only May 1 virtual Rent appears)
      const rentEvents = events.filter((e) => e.recurring_id === 'rec-rent');
      expect(rentEvents).toHaveLength(2);
      expect(rentEvents[0]).toMatchObject({
        id: 'pe-paid-rent',
        isVirtual: false,
        due_date: '2026-04-01',
        status: 'paid',
      });
      expect(rentEvents[1]).toMatchObject({
        isVirtual: true,
        due_date: '2026-05-01',
        status: 'planned',
      });

      // April 2 unpaid Water Bill resolves to 'overdue' when today is April 3
      const water = events.find((e) => e.id === 'pe-overdue');
      expect(water?.status).toBe('overdue');

      // UK Bank holiday salary projects April 2 and May 1 (Early May Mon May 4 -> Fri May 1)
      const salaryDates = events
        .filter((e) => e.income_source_id === 'inc-1')
        .map((e) => e.due_date);
      expect(salaryDates).toEqual(['2026-04-02', '2026-05-01']);
    });
  });

  describe('updateEvent & deleteEvent', () => {
    it('unlinks reconciled transaction when a paid event is reverted to planned or skipped', async () => {
      mockCalendarRepo.findById.mockResolvedValue({
        id: 'pe-1',
        user_id: 'user-1',
        account_id: 'acc-1',
        category_id: null,
        recurring_id: null,
        income_source_id: null,
        debt_id: null,
        reconciled_transaction_id: 'tx-1',
        title: 'Electricity',
        event_type: 'bill',
        direction: 'outflow',
        amount_minor: 8000,
        due_date: '2026-04-20',
        status: 'paid',
        responsibility_type: 'personal',
        scope: 'private',
        note: null,
        created_at: '2026-04-01T00:00:00Z',
      });
      mockCalendarRepo.update.mockResolvedValue({
        id: 'pe-1',
        user_id: 'user-1',
        account_id: 'acc-1',
        category_id: null,
        recurring_id: null,
        income_source_id: null,
        debt_id: null,
        reconciled_transaction_id: null,
        title: 'Electricity',
        event_type: 'bill',
        direction: 'outflow',
        amount_minor: 8000,
        due_date: '2026-04-20',
        status: 'skipped',
        responsibility_type: 'personal',
        scope: 'private',
        note: null,
        created_at: '2026-04-01T00:00:00Z',
      });

      const updated = await service.updateEvent(
        'pe-1',
        { status: 'skipped' },
        new Date('2026-04-10T00:00:00Z'),
      );

      expect(mockCalendarRepo.update).toHaveBeenCalledWith('pe-1', {
        status: 'skipped',
        reconciled_transaction_id: null,
      });
      expect(
        mockCalendarRepo.linkTransactionToPlannedEvent,
      ).toHaveBeenCalledWith('tx-1', null);
      expect(updated.status).toBe('skipped');
      expect(updated.reconciled_transaction_id).toBeNull();
    });

    it('clears transaction link when deleting a reconciled event', async () => {
      mockCalendarRepo.findById.mockResolvedValue({
        id: 'pe-del',
        reconciled_transaction_id: 'tx-linked',
      });
      mockCalendarRepo.delete.mockResolvedValue({ success: true });
      mockCalendarRepo.linkTransactionToPlannedEvent.mockResolvedValue(
        undefined,
      );

      const res = await service.deleteEvent('pe-del', 'user-1');
      expect(res).toEqual({ success: true });
      expect(
        mockCalendarRepo.linkTransactionToPlannedEvent,
      ).toHaveBeenCalledWith('tx-linked', null);
    });
  });

  describe('reconcileEvent (strict 1-to-1 reconciliation)', () => {
    const baseEvent = {
      id: 'pe-1',
      user_id: 'user-1',
      account_id: 'acc-1',
      category_id: 'cat-1',
      recurring_id: 'rec-1',
      income_source_id: null,
      debt_id: null,
      reconciled_transaction_id: null,
      title: 'Council Tax',
      event_type: 'direct_debit',
      direction: 'outflow',
      amount_minor: 15000,
      due_date: '2026-04-01',
      status: 'planned',
      responsibility_type: 'agreed_responsibility',
      scope: 'shared',
      note: null,
      created_at: '2026-03-20T00:00:00Z',
    };

    it('links an existing posted transaction 1-to-1, marks event paid, and advances matching recurring bill', async () => {
      mockCalendarRepo.findById.mockResolvedValue(baseEvent);
      mockCalendarRepo.findAccessibleTransaction.mockResolvedValue({
        id: 'tx-100',
        user_id: 'user-1',
        account_id: 'acc-1',
        amount: 150,
        amount_minor: 15000,
        type: 'expense',
        status: 'posted',
        date: '2026-04-01',
        note: 'Council Tax',
        linked_recurring_id: null,
        linked_planned_event_id: null,
      });
      mockCalendarRepo.findByReconciledTransactionId.mockResolvedValue(null);
      mockCalendarRepo.update.mockResolvedValue({
        ...baseEvent,
        status: 'paid',
        reconciled_transaction_id: 'tx-100',
      });
      mockCalendarRepo.linkTransactionToPlannedEvent.mockResolvedValue(
        undefined,
      );
      mockTransactionsRepo.findRecurringById.mockResolvedValue({
        id: 'rec-1',
        frequency: 'monthly',
        next_run_date: '2026-04-01',
      });
      mockTransactionsRepo.updateRecurring.mockResolvedValue({
        id: 'rec-1',
        next_run_date: '2026-05-01',
      });

      const res = await service.reconcileEvent(
        'pe-1',
        { transaction_id: 'tx-100' },
        'user-1',
      );

      expect(res.alreadyReconciled).toBe(false);
      expect(res.event.status).toBe('paid');
      expect(res.event.reconciled_transaction_id).toBe('tx-100');
      expect(res.transaction.linked_planned_event_id).toBe('pe-1');
      expect(mockTransactionsRepo.updateRecurring).toHaveBeenCalledWith(
        'rec-1',
        { next_run_date: '2026-05-01' },
      );
    });

    it('returns idempotently when re-reconciling with the same transaction_id', async () => {
      mockCalendarRepo.findById.mockResolvedValue({
        ...baseEvent,
        status: 'paid',
        reconciled_transaction_id: 'tx-100',
      });
      mockCalendarRepo.findAccessibleTransaction.mockResolvedValue({
        id: 'tx-100',
        status: 'posted',
        linked_planned_event_id: 'pe-1',
      });

      const res = await service.reconcileEvent(
        'pe-1',
        { transaction_id: 'tx-100' },
        'user-1',
      );
      expect(res.alreadyReconciled).toBe(true);
      expect(mockCalendarRepo.update).not.toHaveBeenCalled();
    });

    it('rejects pending transactions (400), cancelled events (400), and cross-reconciled conflicts (409)', async () => {
      mockCalendarRepo.findById.mockResolvedValue({
        ...baseEvent,
        status: 'cancelled',
      });
      await expect(
        service.reconcileEvent('pe-1', { transaction_id: 'tx-1' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);

      mockCalendarRepo.findById.mockResolvedValue(baseEvent);
      mockCalendarRepo.findAccessibleTransaction.mockResolvedValue({
        id: 'tx-pending',
        status: 'pending',
        linked_planned_event_id: null,
      });
      await expect(
        service.reconcileEvent(
          'pe-1',
          { transaction_id: 'tx-pending' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);

      mockCalendarRepo.findAccessibleTransaction.mockResolvedValue({
        id: 'tx-taken',
        status: 'posted',
        linked_planned_event_id: 'pe-other',
      });
      await expect(
        service.reconcileEvent(
          'pe-1',
          { transaction_id: 'tx-taken' },
          'user-1',
        ),
      ).rejects.toThrow(ConflictException);

      mockCalendarRepo.findById.mockResolvedValue({
        ...baseEvent,
        status: 'paid',
        reconciled_transaction_id: 'tx-already',
      });
      await expect(
        service.reconcileEvent(
          'pe-1',
          { transaction_id: 'tx-different' },
          'user-1',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('supports Mode B (create_transaction: true) and rolls back the created tx if planned_events update fails', async () => {
      mockCalendarRepo.findById.mockResolvedValue({
        ...baseEvent,
        recurring_id: null,
      });
      mockTransactionsService.create.mockResolvedValue({
        id: 'tx-created-1',
        amount: 150,
        type: 'expense',
        status: 'posted',
      });
      mockCalendarRepo.update.mockRejectedValue(new Error('DB write failure'));
      mockTransactionsRepo.delete.mockResolvedValue({ success: true });

      await expect(
        service.reconcileEvent(
          'pe-1',
          { create_transaction: true, date: '2026-04-01' },
          'user-1',
        ),
      ).rejects.toThrow('DB write failure');

      expect(mockTransactionsRepo.delete).toHaveBeenCalledWith(
        'tx-created-1',
        'user-1',
      );
    });
  });
});
