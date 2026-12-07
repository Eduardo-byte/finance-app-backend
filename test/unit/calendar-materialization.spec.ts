import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  advanceRecurringDate,
  materializeIncomeSourcesInRange,
  materializeRecurringBillsInRange,
  resolveEffectiveEventStatus,
  VALID_PLANNED_EVENT_TYPES,
} from 'src/utils/calendar/calendar-materialization.util';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';

describe('Phase 5 Milestone 5.1 — planned_events migration, UTC materialization & recurring pay/update', () => {
  describe('SQL migration integrity (20261202114500_planned_events_and_recurring_sharing.sql)', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/20261202114500_planned_events_and_recurring_sharing.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    it('creates public.planned_events with all 13 event types, unique idempotency indexes, and Rule F6 RLS', () => {
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.planned_events');
      for (const eventType of VALID_PLANNED_EVENT_TYPES) {
        expect(sql).toContain(`'${eventType}'`);
      }
      expect(sql).toContain('idx_planned_events_recurring_due');
      expect(sql).toContain('idx_planned_events_income_due');
      expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
      expect(sql).toContain("scope <> 'private'");
      expect(sql).toContain('public.get_household_member_ids(auth.uid())');
      expect(sql).toContain(
        'public.can_access_account(account_id, auth.uid())',
      );
    });

    it('extends transactions with linked_planned_event_id and recurring_transactions with sharing & RLS', () => {
      expect(sql).toContain(
        'ADD COLUMN IF NOT EXISTS linked_planned_event_id UUID REFERENCES public.planned_events(id)',
      );
      expect(sql).toContain('ADD COLUMN IF NOT EXISTS is_shared BOOLEAN');
      expect(sql).toContain(
        'ADD COLUMN IF NOT EXISTS responsibility_type TEXT',
      );
      expect(sql).toContain('ADD COLUMN IF NOT EXISTS event_type TEXT');
      expect(sql).toContain('ON public.recurring_transactions\n  FOR SELECT');
      expect(sql).toContain('is_shared = true');
    });
  });

  describe('advanceRecurringDate (UTC deterministic)', () => {
    it('advances daily, weekly, biweekly, monthly, and yearly dates accurately', () => {
      expect(advanceRecurringDate('2026-04-01', 'daily')).toBe('2026-04-02');
      expect(advanceRecurringDate('2026-04-01', 'weekly')).toBe('2026-04-08');
      expect(advanceRecurringDate('2026-04-01', 'biweekly')).toBe('2026-04-15');
      expect(advanceRecurringDate('2026-04-15', 'monthly')).toBe('2026-05-15');
      expect(advanceRecurringDate('2026-12-15', 'monthly')).toBe('2027-01-15');
      expect(advanceRecurringDate('2024-02-29', 'yearly')).toBe('2025-02-28');
    });

    it('clamps month-end anchor dates cleanly across Feb and restores original day in March', () => {
      const feb = advanceRecurringDate('2026-01-31', 'monthly', 31);
      expect(feb).toBe('2026-02-28');
      const mar = advanceRecurringDate(feb, 'monthly', 31);
      expect(mar).toBe('2026-03-31');

      const leapFeb = advanceRecurringDate('2024-01-31', 'monthly', 31);
      expect(leapFeb).toBe('2024-02-29');
    });

    it('throws on invalid dates or unsupported frequencies', () => {
      expect(() => advanceRecurringDate('not-a-date', 'monthly')).toThrow();
      expect(() => advanceRecurringDate('2026-04-01', 'quarterly')).toThrow();
    });
  });

  describe('resolveEffectiveEventStatus', () => {
    it('maps open planned events relative to today while preserving paid/skipped/cancelled', () => {
      expect(
        resolveEffectiveEventStatus('planned', '2026-04-01', '2026-04-05'),
      ).toBe('overdue');
      expect(
        resolveEffectiveEventStatus('planned', '2026-04-05', '2026-04-05'),
      ).toBe('due');
      expect(
        resolveEffectiveEventStatus('planned', '2026-04-10', '2026-04-05'),
      ).toBe('planned');
      expect(
        resolveEffectiveEventStatus('paid', '2026-04-01', '2026-04-05'),
      ).toBe('paid');
      expect(
        resolveEffectiveEventStatus('skipped', '2026-04-01', '2026-04-05'),
      ).toBe('skipped');
      expect(
        resolveEffectiveEventStatus('cancelled', '2026-04-01', '2026-04-05'),
      ).toBe('cancelled');
    });
  });

  describe('materializeRecurringBillsInRange', () => {
    it('projects active recurring bills in integer pence and skips persisted occurrences (Rule F8)', () => {
      const events = materializeRecurringBillsInRange(
        [
          {
            id: 'rec-rent',
            user_id: 'user-1',
            account_id: 'acc-1',
            category_id: 'cat-rent',
            amount: 710.73,
            type: 'expense',
            note: 'Rent & Utilities',
            frequency: 'monthly',
            next_run_date: '2026-01-31',
            is_active: true,
            is_shared: true,
            responsibility_type: 'agreed_responsibility',
            event_type: 'direct_debit',
          },
          {
            id: 'rec-paused',
            user_id: 'user-1',
            account_id: 'acc-1',
            amount: 15,
            type: 'expense',
            note: 'Paused Gym',
            frequency: 'monthly',
            next_run_date: '2026-02-01',
            is_active: false,
          },
        ],
        '2026-01-01',
        '2026-03-31',
        [{ recurring_id: 'rec-rent', due_date: '2026-02-28' }],
        '2026-01-31',
      );

      expect(events).toHaveLength(2);
      expect(events.map((e) => e.due_date)).toEqual([
        '2026-01-31',
        '2026-03-31',
      ]);
      expect(events[0]).toMatchObject({
        isVirtual: true,
        recurring_id: 'rec-rent',
        title: 'Rent & Utilities',
        event_type: 'direct_debit',
        direction: 'outflow',
        amount_minor: 71073,
        status: 'due',
        scope: 'shared',
        responsibility_type: 'agreed_responsibility',
      });
      expect(events[1].status).toBe('planned');
    });
  });

  describe('materializeIncomeSourcesInRange', () => {
    it('projects monthly salary honoring UK Bank Holiday shifts and skips already-persisted events', () => {
      // April 4, 2026 is Saturday and April 3 is Good Friday -> shifts to Thursday 2026-04-02!
      // May 4, 2026 is Early May Bank Holiday Monday -> shifts to Friday 2026-05-01!
      // June 4, 2026 is Thursday -> unchanged 2026-06-04!
      const events = materializeIncomeSourcesInRange(
        [
          {
            id: 'inc-salary',
            user_id: 'user-1',
            account_id: 'acc-1',
            name: 'Primary Salary',
            expected_amount_minor: 244000,
            frequency: 'monthly',
            payday_day: 4,
            weekend_adjustment: 'previous_working_day',
            next_expected_date: '2026-04-02',
            is_household_visible: false,
            is_active: true,
          },
        ],
        '2026-04-01',
        '2026-06-30',
        [{ income_source_id: 'inc-salary', due_date: '2026-05-01' }],
        '2026-04-01',
      );

      expect(events.map((e) => e.due_date)).toEqual([
        '2026-04-02',
        '2026-06-04',
      ]);
      expect(events[0]).toMatchObject({
        isVirtual: true,
        income_source_id: 'inc-salary',
        title: 'Primary Salary',
        event_type: 'income',
        direction: 'inflow',
        amount_minor: 244000,
        scope: 'private',
      });
    });

    it('honors a manual next_expected_date override without duplicating that calendar month', () => {
      const events = materializeIncomeSourcesInRange(
        [
          {
            id: 'inc-override',
            user_id: 'user-1',
            name: 'Consulting Retainer',
            expected_amount_minor: 150000,
            frequency: 'monthly',
            payday_day: 4,
            weekend_adjustment: 'previous_working_day',
            next_expected_date: '2026-04-10',
            is_household_visible: true,
            is_active: true,
          },
        ],
        '2026-04-01',
        '2026-05-31',
        [],
        '2026-04-01',
      );

      expect(events.map((e) => e.due_date)).toEqual([
        '2026-04-10',
        '2026-05-01',
      ]);
      expect(events[0].scope).toBe('shared');
    });
  });

  describe('TransactionsService.updateRecurring & payRecurring', () => {
    let service: TransactionsService;

    const mockTransactionsRepository = {
      getAll: jest.fn(),
      findById: jest.fn(),
      findAccountSummaryById: jest.fn(),
      fetchAllocations: jest.fn(),
      replaceTransactionAllocations: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      getRecurring: jest.fn(),
      findRecurringById: jest.fn(),
      createRecurring: jest.fn(),
      updateRecurring: jest.fn(),
      reconcileMatchingPlannedEvent: jest.fn(),
      linkTransactionToPlannedEvent: jest.fn(),
      deleteRecurring: jest.fn(),
    };

    const mockUserRepository = {
      fetchHouseholdId: jest.fn().mockResolvedValue('household-1'),
      fetchHouseholdMembers: jest
        .fn()
        .mockResolvedValue(['user-1', 'partner-1']),
    };

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TransactionsService,
          {
            provide: TransactionsRepository,
            useValue: mockTransactionsRepository,
          },
          {
            provide: UserRepository,
            useValue: mockUserRepository,
          },
        ],
      }).compile();

      service = module.get<TransactionsService>(TransactionsService);
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    it('updates a recurring bill after validating frequency, event_type, and account access', async () => {
      mockTransactionsRepository.findRecurringById.mockResolvedValue({
        id: 'rec-1',
        user_id: 'user-1',
        account_id: 'acc-1',
        amount: 50,
        frequency: 'monthly',
        next_run_date: '2026-04-15',
      });
      mockTransactionsRepository.findAccountSummaryById.mockResolvedValue({
        id: 'acc-2',
        user_id: 'user-1',
        is_joint: true,
      });
      mockTransactionsRepository.updateRecurring.mockResolvedValue({
        id: 'rec-1',
        user_id: 'user-1',
        account_id: 'acc-2',
        amount: 65,
        frequency: 'monthly',
        event_type: 'direct_debit',
        is_shared: true,
        next_run_date: '2026-04-15',
      });

      const updated = await service.updateRecurring('rec-1', {
        id: 'ignored',
        user_id: 'attacker',
        account_id: 'acc-2',
        amount: 65,
        frequency: 'MONTHLY',
        event_type: 'direct_debit',
        is_shared: true,
      });

      expect(mockTransactionsRepository.updateRecurring).toHaveBeenCalledWith(
        'rec-1',
        {
          account_id: 'acc-2',
          amount: 65,
          frequency: 'monthly',
          event_type: 'direct_debit',
          is_shared: true,
        },
      );
      expect(updated.amount).toBe(65);
    });

    it('rejects invalid frequency or unknown recurring bill on updateRecurring', async () => {
      await expect(
        service.updateRecurring('rec-1', { frequency: 'quarterly' }),
      ).rejects.toThrow(BadRequestException);

      mockTransactionsRepository.findRecurringById.mockResolvedValue(null);
      await expect(
        service.updateRecurring('missing-rec', { amount: 25 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('pays a recurring bill, advances next_run_date, and reconciles matching planned_events 1-to-1', async () => {
      mockTransactionsRepository.findRecurringById.mockResolvedValue({
        id: 'rec-1',
        user_id: 'user-1',
        account_id: 'acc-1',
        category_id: 'cat-1',
        amount: 120,
        type: 'expense',
        expense_nature: 'recurring',
        note: 'Council Tax',
        frequency: 'monthly',
        next_run_date: '2026-04-01',
        is_active: true,
        is_shared: true,
        responsibility_type: 'agreed_responsibility',
        event_type: 'direct_debit',
      });
      mockTransactionsRepository.findAccountSummaryById.mockResolvedValue({
        id: 'acc-1',
        user_id: 'user-1',
        is_joint: false,
      });
      mockTransactionsRepository.create.mockResolvedValue({
        id: 'tx-paid-1',
        account_id: 'acc-1',
        amount: 120,
        type: 'expense',
        linked_recurring_id: 'rec-1',
        status: 'posted',
        responsibility_type: 'agreed_responsibility',
      });
      mockTransactionsRepository.replaceTransactionAllocations.mockResolvedValue(
        undefined,
      );
      mockTransactionsRepository.updateRecurring.mockResolvedValue({
        id: 'rec-1',
        next_run_date: '2026-05-01',
      });
      mockTransactionsRepository.reconcileMatchingPlannedEvent.mockResolvedValue(
        {
          id: 'pe-1',
          recurring_id: 'rec-1',
          reconciled_transaction_id: 'tx-paid-1',
          due_date: '2026-04-01',
          status: 'paid',
        },
      );
      mockTransactionsRepository.linkTransactionToPlannedEvent.mockResolvedValue(
        undefined,
      );

      const res = await service.payRecurring(
        'rec-1',
        { date: '2026-04-01' },
        'user-1',
      );

      expect(mockTransactionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: 'acc-1',
          amount: 120,
          type: 'expense',
          status: 'posted',
          responsibility_type: 'agreed_responsibility',
          scope: 'shared',
          linked_recurring_id: 'rec-1',
          date: '2026-04-01',
        }),
        'user-1',
      );
      expect(mockTransactionsRepository.updateRecurring).toHaveBeenCalledWith(
        'rec-1',
        { next_run_date: '2026-05-01' },
      );
      expect(
        mockTransactionsRepository.reconcileMatchingPlannedEvent,
      ).toHaveBeenCalledWith('rec-1', '2026-04-01', 'tx-paid-1');
      expect(
        mockTransactionsRepository.linkTransactionToPlannedEvent,
      ).toHaveBeenCalledWith('tx-paid-1', 'pe-1');
      expect(res.transaction.linked_planned_event_id).toBe('pe-1');
      expect(res.recurring.next_run_date).toBe('2026-05-01');
      expect(res.reconciledPlannedEvent?.status).toBe('paid');
    });

    it('rolls back the created transaction if advancing recurring next_run_date fails', async () => {
      mockTransactionsRepository.findRecurringById.mockResolvedValue({
        id: 'rec-2',
        user_id: 'user-1',
        account_id: 'acc-1',
        category_id: null,
        amount: 45,
        type: 'expense',
        expense_nature: 'recurring',
        note: 'Broadband',
        frequency: 'monthly',
        next_run_date: '2026-04-10',
        is_active: true,
        is_shared: false,
        responsibility_type: 'personal',
        event_type: 'bill',
      });
      mockTransactionsRepository.findAccountSummaryById.mockResolvedValue({
        id: 'acc-1',
        user_id: 'user-1',
        is_joint: false,
      });
      mockTransactionsRepository.create.mockResolvedValue({
        id: 'tx-orphan-1',
        account_id: 'acc-1',
        amount: 45,
        type: 'expense',
      });
      mockTransactionsRepository.replaceTransactionAllocations.mockResolvedValue(
        undefined,
      );
      mockTransactionsRepository.updateRecurring.mockRejectedValue(
        new Error('DB write error'),
      );
      mockTransactionsRepository.delete.mockResolvedValue({ success: true });

      await expect(
        service.payRecurring('rec-2', { date: '2026-04-10' }, 'user-1'),
      ).rejects.toThrow('DB write error');

      expect(mockTransactionsRepository.delete).toHaveBeenCalledWith(
        'tx-orphan-1',
        'user-1',
      );
    });
  });
});
