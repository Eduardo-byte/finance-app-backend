import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { BudgetsMapper } from 'src/mappers/budgets/budgets.mapper';
import { CalendarMapper } from 'src/mappers/calendar/calendar.mapper';
import { IncomeSourcesMapper } from 'src/mappers/income-sources/income-sources.mapper';
import { SavingsMapper } from 'src/mappers/savings/savings.mapper';
import { SettlementsMapper } from 'src/mappers/settlements/settlements.mapper';
import { TemporaryBudgetsMapper } from 'src/mappers/temporary-budgets/temporary-budgets.mapper';
import { TransactionsMapper } from 'src/mappers/transactions/transactions.mapper';
import {
  CreateBudgetDto,
  DeleteBudgetDto,
  UpdateBudgetDto,
} from 'src/models/budgets.dto';
import {
  CalendarEventsQueryDto,
  CalendarProjectionQueryDto,
  CreatePlannedEventDto,
  ReconcileCalendarEventDto,
  UpdatePlannedEventDto,
} from 'src/models/calendar.dto';
import {
  CreateIncomeSourceDto,
  CyclePreviewQueryDto,
  UpdateIncomeSourceDto,
} from 'src/models/income-sources.dto';
import {
  ContributeSavingDto,
  CreateSavingGoalDto,
  SavingsResilienceQueryDto,
  UpdateSavingGoalDto,
  WithdrawSavingDto,
} from 'src/models/savings.dto';
import { CreateSettlementDto } from 'src/models/settlements.dto';
import {
  CreateTemporaryBudgetDto,
  UpdateTemporaryBudgetDto,
} from 'src/models/temporary-budgets.dto';
import {
  CreateRecurringDto,
  CreateTransactionDto,
  PayRecurringDto,
  UpdateRecurringDto,
  UpdateTransactionDto,
} from 'src/models/transactions.dto';

describe('Batch 2 DTO ValidationPipe & Pure Mappers', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
  });

  const validateBody = async <T>(
    metatype: new () => T,
    payload: Record<string, unknown>,
  ): Promise<T> => {
    return (await pipe.transform(payload, {
      type: 'body',
      metatype,
    })) as T;
  };

  const validateQuery = async <T>(
    metatype: new () => T,
    payload: Record<string, unknown>,
  ): Promise<T> => {
    return (await pipe.transform(payload, {
      type: 'query',
      metatype,
    })) as T;
  };

  describe('Transactions & Recurring DTOs + TransactionsMapper', () => {
    it('validates live TransactionForm create/update payloads and strips injected columns', async () => {
      const created = await validateBody(CreateTransactionDto, {
        amount: 24.5,
        type: 'expense',
        expense_nature: 'essential',
        account_id: 'acc-1',
        category_id: null,
        note: 'Tesco',
        date: '2026-12-07',
        is_hidden: false,
        allocation_mode: 'equal_split',
        allocations: [
          { user_id: 'u1', amount_minor: 1225 },
          { user_id: 'u2', amount_minor: 1225 },
        ],
        user_id: 'spoofed-owner',
        created_by_id: 'spoofed-creator',
      });
      expect(created).toEqual({
        amount: 24.5,
        type: 'expense',
        expense_nature: 'essential',
        account_id: 'acc-1',
        category_id: null,
        note: 'Tesco',
        date: '2026-12-07',
        is_hidden: false,
        allocation_mode: 'equal_split',
        allocations: [
          { user_id: 'u1', amount_minor: 1225 },
          { user_id: 'u2', amount_minor: 1225 },
        ],
      });

      const updated = await validateBody(UpdateTransactionDto, {
        id: 'tx-1',
        note: 'Tesco Express',
        status: 'posted',
        user_id: 'spoofed',
      });
      expect(updated).toEqual({
        id: 'tx-1',
        note: 'Tesco Express',
        status: 'posted',
      });

      await expect(
        validateBody(CreateTransactionDto, {
          account_id: 'acc-1',
          amount: 0,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(CreateTransactionDto, {
          account_id: 'acc-1',
          amount: 10,
          type: 'crypto_burn',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('validates recurring bills and payRecurring DTOs and whitelists persistence keys', async () => {
      const bill = await validateBody(CreateRecurringDto, {
        account_id: 'acc-1',
        category_id: null,
        amount: 85.0,
        type: 'expense',
        expense_nature: 'subscription',
        note: 'Octopus Energy',
        frequency: 'monthly',
        next_run_date: '2026-12-15',
        is_active: true,
        user_id: 'spoof',
      });
      expect(bill).toEqual({
        account_id: 'acc-1',
        category_id: null,
        amount: 85.0,
        type: 'expense',
        expense_nature: 'subscription',
        note: 'Octopus Energy',
        frequency: 'monthly',
        next_run_date: '2026-12-15',
        is_active: true,
      });

      const updatedBill = await validateBody(UpdateRecurringDto, {
        id: 'rec-1',
        amount: 90,
        event_type: 'direct_debit',
      });
      expect(updatedBill).toEqual({
        id: 'rec-1',
        amount: 90,
        event_type: 'direct_debit',
      });

      const pay = await validateBody(PayRecurringDto, {
        amount: 88.5,
        date: '2026-12-15',
        responsibility_type: 'agreed_responsibility',
      });
      expect(pay).toEqual({
        amount: 88.5,
        date: '2026-12-15',
        responsibility_type: 'agreed_responsibility',
      });

      await expect(
        validateBody(CreateRecurringDto, {
          amount: 20,
          frequency: 'every_decade',
        }),
      ).rejects.toThrow(BadRequestException);

      const mapper = new TransactionsMapper();
      expect(
        mapper.toPersistencePayload(
          {
            id: 'tx-1',
            account_id: 'acc-1',
            amount: 10,
            allocation_mode: 'mine',
            allocations: [],
            user_id: 'spoof',
            created_by_id: 'spoof',
          },
          true,
        ),
      ).toEqual({ account_id: 'acc-1', amount: 10 });
    });
  });

  describe('Budgets DTOs & BudgetsMapper', () => {
    it('validates create/update/delete budget DTOs and strips injected fields', async () => {
      const created = await validateBody(CreateBudgetDto, {
        category_id: 'cat-1',
        amount: 400,
        month: 12,
        year: 2026,
        is_shared: true,
        expense_kind: 'variable',
        user_id: 'spoof',
      });
      expect(created).toEqual({
        category_id: 'cat-1',
        amount: 400,
        month: 12,
        year: 2026,
        is_shared: true,
        expense_kind: 'variable',
      });

      const updated = await validateBody(UpdateBudgetDto, {
        id: 'bud-1',
        amount: 450,
        expense_kind: 'fixed',
      });
      expect(updated).toEqual({
        id: 'bud-1',
        amount: 450,
        expense_kind: 'fixed',
      });

      const deleted = await validateBody(DeleteBudgetDto, { id: 'bud-1' });
      expect(deleted).toEqual({ id: 'bud-1' });

      await expect(
        validateBody(CreateBudgetDto, {
          category_id: 'cat-1',
          amount: -10,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(UpdateBudgetDto, { expense_kind: 'luxury' }),
      ).rejects.toThrow(BadRequestException);

      expect(
        new BudgetsMapper().toUpdatePersistence({
          id: 'bud-1',
          amount: 500,
          user_id: 'spoof',
        }),
      ).toEqual({ amount: 500 });
    });
  });

  describe('TemporaryBudgets DTOs & TemporaryBudgetsMapper', () => {
    it('validates temporary holiday budget plans with nested items and maps plan responses', async () => {
      const plan = await validateBody(CreateTemporaryBudgetDto, {
        name: 'Spain Holiday',
        cycle_start: '2026-07-01',
        cycle_end: '2026-07-31',
        safety_buffer: 200,
        status: 'active',
        items: [
          {
            label: 'Flights',
            item_kind: 'holiday_expense',
            planned_amount: 350,
            replaces_standard_category: false,
          },
        ],
        user_id: 'spoof',
      });
      expect(plan.name).toBe('Spain Holiday');
      expect(plan.items?.[0]).toEqual({
        label: 'Flights',
        item_kind: 'holiday_expense',
        planned_amount: 350,
        replaces_standard_category: false,
      });

      const updated = await validateBody(UpdateTemporaryBudgetDto, {
        id: 'plan-1',
        status: 'archived',
      });
      expect(updated).toEqual({ id: 'plan-1', status: 'archived' });

      await expect(
        validateBody(CreateTemporaryBudgetDto, {
          name: 'Bad Item',
          cycle_start: '2026-07-01',
          cycle_end: '2026-07-31',
          items: [{ label: 'X', item_kind: 'unknown_kind' }],
        }),
      ).rejects.toThrow(BadRequestException);

      const mapped = new TemporaryBudgetsMapper().toPlanResponse(
        {
          id: 'plan-1',
          user_id: 'u1',
          name: 'Spain Holiday',
          cycle_start: '2026-07-01',
          cycle_end: '2026-07-31',
          safety_buffer_minor: 20000,
          savings_contribution_minor: 10000,
          expected_income_override_minor: null,
          fixed_commitments_override_minor: 50000,
          is_shared: true,
          status: 'active',
          created_at: '2026-06-01T00:00:00Z',
          updated_at: '2026-06-01T00:00:00Z',
        },
        [
          {
            id: 'item-1',
            plan_id: 'plan-1',
            category_id: null,
            label: 'Flights',
            item_kind: 'holiday_expense',
            planned_amount_minor: 35000,
            planned_date: null,
            replaces_standard_category: false,
            created_at: '2026-06-01T00:00:00Z',
          },
        ],
      );
      expect(mapped.safety_buffer).toBe(200);
      expect(mapped.fixed_commitments_override).toBe(500);
      expect(mapped.items[0].planned_amount).toBe(350);
    });
  });

  describe('Savings DTOs & SavingsMapper', () => {
    it('supports live SavingsTab ...selectedGoal spread, contribute/withdraw, and resilience query', async () => {
      const created = await validateBody(CreateSavingGoalDto, {
        name: 'Emergency Fund',
        target_amount: 10000,
        current_amount: 3000,
        goal_type: 'emergency_fund',
        priority: 1,
        is_protected: true,
        target_date: null,
      });
      expect(created.goal_type).toBe('emergency_fund');

      // Live APK SavingsTab quick-contribute spreads full goal row including user_id & created_at
      const spreadUpdate = await validateBody(UpdateSavingGoalDto, {
        id: 'goal-1',
        user_id: 'u1',
        created_at: '2026-06-01T00:00:00Z',
        name: 'Holiday',
        target_amount: 2000,
        current_amount: 650,
        target_date: null,
        icon: null,
        color: '#22c55e',
        is_shared: true,
        linked_account_id: null,
      });
      expect(spreadUpdate).not.toHaveProperty('user_id');
      expect(spreadUpdate).not.toHaveProperty('created_at');
      expect(spreadUpdate.current_amount).toBe(650);

      const contrib = await validateBody(ContributeSavingDto, {
        amount: 150,
        from_account_id: 'acc-1',
      });
      expect(contrib).toEqual({ amount: 150, from_account_id: 'acc-1' });

      const withdraw = await validateBody(WithdrawSavingDto, {
        amount_minor: 5000,
        reason_kind: 'emergency_use',
      });
      expect(withdraw).toEqual({
        amount_minor: 5000,
        reason_kind: 'emergency_use',
      });

      const resQuery = await validateQuery(SavingsResilienceQueryDto, {
        view: 'household',
      });
      expect(resQuery).toEqual({ view: 'household' });

      await expect(
        validateBody(CreateSavingGoalDto, {
          name: 'Bad Priority',
          target_amount: 100,
          priority: 9,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(WithdrawSavingDto, {
          amount: 50,
          reason_kind: 'impulse_splurge',
        }),
      ).rejects.toThrow(BadRequestException);

      const mapper = new SavingsMapper();
      expect(
        mapper.toGoalPersistence({
          id: 'goal-1',
          user_id: 'spoof',
          name: 'Emergency',
          target_amount: 5000,
        }),
      ).toEqual({ name: 'Emergency', target_amount: 5000 });
      expect(
        mapper.toContributionResponse({
          id: 'c1',
          goal_id: 'g1',
          user_id: 'u1',
          account_id: null,
          transaction_id: null,
          amount_minor: 15050,
          reason_kind: 'goal_transfer',
          note: null,
          created_at: '2026-12-07T00:00:00Z',
        }).amount,
      ).toBe(150.5);
    });
  });

  describe('Settlements, IncomeSources & Calendar DTOs + Mappers', () => {
    it('validates settlements DTO and formats SettlementResponse cleanly', async () => {
      const dto = await validateBody(CreateSettlementDto, {
        amount: 42.5,
        from_account_id: 'acc-1',
        to_account_id: 'acc-2',
        note: 'Split dinner',
      });
      expect(dto).toEqual({
        amount: 42.5,
        from_account_id: 'acc-1',
        to_account_id: 'acc-2',
        note: 'Split dinner',
      });

      await expect(
        validateBody(CreateSettlementDto, { amount: -10 }),
      ).rejects.toThrow(BadRequestException);

      const mapped = new SettlementsMapper().toResponse({
        id: 'set-1',
        household_id: 'hh-1',
        from_user_id: 'u1',
        to_user_id: 'u2',
        from_account_id: 'acc-1',
        to_account_id: 'acc-2',
        amount_minor: 4250,
        settled_at: '2026-12-07T00:00:00Z',
        note: 'Split dinner',
      });
      expect(mapped.amount).toBe(42.5);
    });

    it('validates income source DTOs/queries and maps monthly equivalents cleanly', async () => {
      const created = await validateBody(CreateIncomeSourceDto, {
        name: 'Primary Salary',
        expected_amount: 3200,
        frequency: 'monthly',
        payday_day: 25,
        weekend_adjustment: 'previous_working_day',
        is_primary: true,
      });
      expect(created.payday_day).toBe(25);

      const updated = await validateBody(UpdateIncomeSourceDto, {
        id: 'inc-1',
        expected_amount_minor: 330000,
      });
      expect(updated.id).toBe('inc-1');

      const cycleQuery = await validateQuery(CyclePreviewQueryDto, {
        mode: 'payday',
        date: '2026-12-07',
      });
      expect(cycleQuery).toEqual({ mode: 'payday', date: '2026-12-07' });

      await expect(
        validateBody(CreateIncomeSourceDto, {
          name: 'Salary',
          payday_day: 35,
        }),
      ).rejects.toThrow(BadRequestException);

      const mapped = new IncomeSourcesMapper().toResponse({
        id: 'inc-1',
        user_id: 'u1',
        account_id: 'acc-1',
        name: 'Primary Salary',
        expected_amount_minor: 320000,
        frequency: 'monthly',
        payday_day: 25,
        weekend_adjustment: 'previous_working_day',
        next_expected_date: '2026-12-24',
        is_primary: true,
        is_household_visible: true,
        is_active: true,
        created_at: '2026-12-01T00:00:00Z',
        accounts: { name: 'HSBC Main' },
      });
      expect(mapped.expected_amount).toBe(3200);
      expect(mapped.monthly_equivalent).toBe(3200);
      expect(mapped.account_name).toBe('HSBC Main');
    });

    it('validates calendar event/projection/reconcile DTOs and maps stored/virtual events', async () => {
      const query = await validateQuery(CalendarEventsQueryDto, {
        from: '2026-12-01',
        to: '2026-12-31',
        view: 'personal',
        include_materialized: 'true',
      });
      expect(query.view).toBe('personal');

      const projQuery = await validateQuery(CalendarProjectionQueryDto, {
        view: 'household',
      });
      expect(projQuery.view).toBe('household');

      const event = await validateBody(CreatePlannedEventDto, {
        title: 'Council Tax',
        event_type: 'direct_debit',
        direction: 'outflow',
        amount: 165,
        due_date: '2026-12-15',
        scope: 'shared',
      });
      expect(event.title).toBe('Council Tax');

      const updated = await validateBody(UpdatePlannedEventDto, {
        id: 'evt-1',
        status: 'skipped',
      });
      expect(updated.status).toBe('skipped');

      const reconcile = await validateBody(ReconcileCalendarEventDto, {
        create_transaction: true,
        amount: 165,
      });
      expect(reconcile.create_transaction).toBe(true);

      await expect(
        validateQuery(CalendarEventsQueryDto, { view: 'global' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(CreatePlannedEventDto, {
          title: 'Bad',
          due_date: '2026-12-15',
          event_type: 'made_up_event',
        }),
      ).rejects.toThrow(BadRequestException);

      const mapped = new CalendarMapper().toStoredEventResponse(
        {
          id: 'evt-1',
          user_id: 'u1',
          account_id: 'acc-1',
          category_id: 'cat-1',
          recurring_id: null,
          income_source_id: null,
          debt_id: null,
          reconciled_transaction_id: null,
          title: 'Council Tax',
          event_type: 'direct_debit',
          direction: 'outflow',
          amount_minor: 16500,
          due_date: '2026-12-15',
          status: 'planned',
          responsibility_type: 'agreed_responsibility',
          scope: 'shared',
          note: null,
          created_at: '2026-12-01T00:00:00Z',
          accounts: { name: 'Lloyds Joint' },
          categories: { name: 'Bills' },
        },
        '2026-12-15',
      );
      expect(mapped.amount).toBe(165);
      expect(mapped.status).toBe('due');
      expect(mapped.account_name).toBe('Lloyds Joint');
      expect(mapped.category_name).toBe('Bills');
    });
  });
});
