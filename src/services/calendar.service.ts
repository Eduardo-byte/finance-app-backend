import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AccountsRepository } from 'src/repositories/accounts.repository';
import {
  CalendarRepository,
  CreatePlannedEventInsert,
  PlannedEventRecord,
} from 'src/repositories/calendar.repository';
import { DebtsRepository } from 'src/repositories/debts.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { UserRepository } from 'src/repositories/user.repository';
import { TransactionsService } from 'src/services/transactions.service';
import {
  advanceRecurringDate,
  MaterializedPlannedEvent,
  materializeIncomeSourcesInRange,
  materializeRecurringBillsInRange,
  PlannedEventDirection,
  PlannedEventScope,
  PlannedEventStatus,
  PlannedEventType,
  RecurringBillLike,
  resolveEffectiveEventStatus,
  VALID_PLANNED_EVENT_DIRECTIONS,
  VALID_PLANNED_EVENT_SCOPES,
  VALID_PLANNED_EVENT_STATUSES,
  VALID_PLANNED_EVENT_TYPES,
} from 'src/utils/calendar-materialization.util';
import {
  calculateDailyCalendarProjection,
  CalendarProjectionResult,
  MAX_CALENDAR_PROJECTION_DAYS,
} from 'src/utils/calendar-projection.util';
import {
  MaterializedDebtPlannedEvent,
  materializeDebtEventsInRange,
} from 'src/utils/debt-calculations.util';
import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from 'src/utils/payday-cycle.util';
import {
  computeAvailableSpendableCashMinor,
  SafeToSpendAccountInput,
  SafeToSpendTransactionInput,
} from 'src/utils/safe-to-spend.util';

const VALID_RESPONSIBILITY_TYPES = new Set([
  'personal',
  'agreed_responsibility',
  'reimbursable_split',
]);

const VALID_VIEWS = new Set(['personal', 'household']);

export interface CalendarEventsQuery {
  from?: string;
  to?: string;
  view?: string;
  status?: string;
  event_type?: string;
  include_materialized?: string | boolean;
}

export interface PlannedEventPayload {
  id?: string;
  account_id?: string | null;
  category_id?: string | null;
  recurring_id?: string | null;
  income_source_id?: string | null;
  debt_id?: string | null;
  title?: string;
  event_type?: string;
  direction?: string;
  amount?: number;
  amount_minor?: number;
  due_date?: string;
  status?: string;
  responsibility_type?: string;
  scope?: string;
  note?: string | null;
}

export interface CalendarEventResponse {
  id: string;
  isVirtual: boolean;
  user_id: string;
  account_id: string | null;
  account_name: string | null;
  category_id: string | null;
  category_name: string | null;
  recurring_id: string | null;
  income_source_id: string | null;
  debt_id: string | null;
  reconciled_transaction_id: string | null;
  title: string;
  event_type: PlannedEventType;
  direction: PlannedEventDirection;
  amount_minor: number;
  amount: number;
  due_date: string;
  stored_status: PlannedEventStatus;
  status: PlannedEventStatus;
  responsibility_type: string;
  scope: PlannedEventScope;
  note: string | null;
  created_at: string | null;
}

export interface ReconcileCalendarEventInput {
  transaction_id?: string;
  create_transaction?: boolean;
  account_id?: string;
  amount?: number;
  date?: string;
  note?: string;
}

export interface CalendarProjectionQuery {
  from?: string;
  to?: string;
  view?: string;
}

export interface ReconcileCalendarEventResponse {
  event: CalendarEventResponse;
  transaction: Record<string, unknown>;
  alreadyReconciled: boolean;
}

function extractRelationName(
  relation: { name: string } | { name: string }[] | null | undefined,
): string | null {
  if (!relation) return null;
  if (Array.isArray(relation)) return relation[0]?.name ?? null;
  return relation.name ?? null;
}

function defaultDirectionForEventType(
  eventType: PlannedEventType,
): PlannedEventDirection {
  if (eventType === 'income') return 'inflow';
  if (eventType === 'promo_expiry' || eventType === 'loan_completion') {
    return 'milestone';
  }
  return 'outflow';
}

function directionSortRank(direction: PlannedEventDirection): number {
  if (direction === 'inflow') return 0;
  if (direction === 'outflow') return 1;
  if (direction === 'transfer') return 2;
  return 3;
}

@Injectable()
export class CalendarService {
  constructor(
    private readonly calendarRepository: CalendarRepository,
    private readonly transactionsRepository: TransactionsRepository,
    private readonly transactionsService: TransactionsService,
    private readonly incomeSourcesRepository: IncomeSourcesRepository,
    @Optional() private readonly accountsRepository?: AccountsRepository,
    @Optional() private readonly userRepository?: UserRepository,
    @Optional() private readonly debtsRepository?: DebtsRepository,
  ) {}

  private toResponse(
    record: PlannedEventRecord,
    todayDate: string,
  ): CalendarEventResponse {
    const amountMinor = Number(record.amount_minor ?? 0);
    return {
      id: record.id,
      isVirtual: false,
      user_id: record.user_id,
      account_id: record.account_id,
      account_name: extractRelationName(record.accounts),
      category_id: record.category_id,
      category_name: extractRelationName(record.categories),
      recurring_id: record.recurring_id,
      income_source_id: record.income_source_id,
      debt_id: record.debt_id,
      reconciled_transaction_id: record.reconciled_transaction_id,
      title: record.title,
      event_type: record.event_type,
      direction: record.direction,
      amount_minor: amountMinor,
      amount: Number((amountMinor / 100).toFixed(2)),
      due_date: record.due_date,
      stored_status: record.status,
      status: resolveEffectiveEventStatus(
        record.status,
        record.due_date,
        todayDate,
      ),
      responsibility_type: record.responsibility_type,
      scope: record.scope,
      note: record.note,
      created_at: record.created_at,
    };
  }

  private virtualToResponse(
    event: MaterializedPlannedEvent | MaterializedDebtPlannedEvent,
  ): CalendarEventResponse {
    return {
      id: event.id,
      isVirtual: true,
      user_id: event.user_id,
      account_id: event.account_id,
      account_name: null,
      category_id: event.category_id,
      category_name: null,
      recurring_id: event.recurring_id,
      income_source_id: event.income_source_id,
      debt_id: event.debt_id ?? null,
      reconciled_transaction_id: null,
      title: event.title,
      event_type: event.event_type,
      direction: event.direction,
      amount_minor: event.amount_minor,
      amount: Number((event.amount_minor / 100).toFixed(2)),
      due_date: event.due_date,
      stored_status: 'planned',
      status: event.status,
      responsibility_type: event.responsibility_type,
      scope: event.scope,
      note: event.note,
      created_at: null,
    };
  }

  private parseAmountMinor(
    payload: PlannedEventPayload,
    required: boolean,
  ): number | undefined {
    if (payload.amount_minor !== undefined) {
      const parsed = Number(payload.amount_minor);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new BadRequestException(
          'amount_minor must be a non-negative integer.',
        );
      }
      return parsed;
    }

    if (payload.amount !== undefined) {
      const parsed = Number(payload.amount);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new BadRequestException('amount must be a non-negative number.');
      }
      return Math.round(parsed * 100);
    }

    if (required) {
      return 0;
    }
    return undefined;
  }

  private normalizeOptionalUuid(value: unknown): string | null | undefined {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value !== 'string') {
      throw new BadRequestException('Expected string identifier or null.');
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  async getEvents(
    userId: string,
    query: CalendarEventsQuery = {},
    now: Date = new Date(),
  ): Promise<CalendarEventResponse[]> {
    const view = (query.view || 'personal').toLowerCase();
    if (!VALID_VIEWS.has(view)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    const typedView = view as 'personal' | 'household';

    if (query.from && !parseUtcDate(query.from)) {
      throw new BadRequestException('Invalid from date. Expected YYYY-MM-DD.');
    }
    if (query.to && !parseUtcDate(query.to)) {
      throw new BadRequestException('Invalid to date. Expected YYYY-MM-DD.');
    }
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestException('from date must be on or before to date.');
    }

    if (query.status && !VALID_PLANNED_EVENT_STATUSES.has(query.status)) {
      throw new BadRequestException(
        'Invalid status filter. Expected planned, due, paid, overdue, cancelled, or skipped.',
      );
    }

    if (query.event_type && !VALID_PLANNED_EVENT_TYPES.has(query.event_type)) {
      throw new BadRequestException('Invalid event_type filter.');
    }

    const todayDate = formatUtcDate(now);
    const persistedRecords = await this.calendarRepository.findEventsInRange({
      userId,
      from: query.from,
      to: query.to,
      view: typedView,
      eventType: query.event_type,
    });

    const combined: CalendarEventResponse[] = persistedRecords.map((record) =>
      this.toResponse(record, todayDate),
    );

    const includeMaterializedFlag =
      query.include_materialized === undefined
        ? Boolean(query.from && query.to)
        : query.include_materialized === true ||
          query.include_materialized === 'true';

    if (includeMaterializedFlag && query.from && query.to) {
      const [recurringRows, incomeSources, activeDebts] = await Promise.all([
        this.transactionsRepository.getRecurring(userId),
        this.incomeSourcesRepository.getAll(userId, typedView === 'household'),
        this.debtsRepository
          ? this.debtsRepository.getAll(
              userId,
              typedView === 'household',
              'active',
            )
          : Promise.resolve([]),
      ]);

      const scopedRecurring = (
        recurringRows as unknown as RecurringBillLike[]
      ).filter((bill) =>
        typedView === 'personal' ? bill.user_id === userId : true,
      );

      const scopedIncome = incomeSources.filter((source) =>
        typedView === 'personal' ? source.user_id === userId : true,
      );

      const scopedDebts = activeDebts.filter((debt) =>
        typedView === 'personal' ? debt.user_id === userId : true,
      );

      const existingKeys = persistedRecords.map((record) => ({
        recurring_id: record.recurring_id,
        income_source_id: record.income_source_id,
        debt_id: record.debt_id,
        event_type: record.event_type,
        due_date: record.due_date,
      }));

      const virtualBills = materializeRecurringBillsInRange(
        scopedRecurring,
        query.from,
        query.to,
        existingKeys,
        todayDate,
      );
      const virtualIncome = materializeIncomeSourcesInRange(
        scopedIncome,
        query.from,
        query.to,
        existingKeys,
        todayDate,
      );
      const virtualDebts = materializeDebtEventsInRange(
        scopedDebts,
        query.from,
        query.to,
        existingKeys,
        todayDate,
      );

      for (const virtualEvent of [
        ...virtualBills,
        ...virtualIncome,
        ...virtualDebts,
      ]) {
        if (query.event_type && virtualEvent.event_type !== query.event_type) {
          continue;
        }
        combined.push(this.virtualToResponse(virtualEvent));
      }
    }

    const filtered = query.status
      ? combined.filter((event) => event.status === query.status)
      : combined;

    return filtered.sort((a, b) => {
      const dateCmp = a.due_date.localeCompare(b.due_date);
      if (dateCmp !== 0) return dateCmp;
      const dirCmp =
        directionSortRank(a.direction) - directionSortRank(b.direction);
      if (dirCmp !== 0) return dirCmp;
      return a.title.localeCompare(b.title);
    });
  }

  async createEvent(
    payload: PlannedEventPayload,
    userId: string,
    now: Date = new Date(),
  ): Promise<CalendarEventResponse> {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    if (!title) {
      throw new BadRequestException('Event title is required.');
    }

    const eventType =
      typeof payload.event_type === 'string' &&
      VALID_PLANNED_EVENT_TYPES.has(payload.event_type)
        ? (payload.event_type as PlannedEventType)
        : null;
    if (!eventType) {
      throw new BadRequestException('Invalid or missing event_type.');
    }

    const direction =
      payload.direction !== undefined
        ? typeof payload.direction === 'string' &&
          VALID_PLANNED_EVENT_DIRECTIONS.has(payload.direction)
          ? (payload.direction as PlannedEventDirection)
          : null
        : defaultDirectionForEventType(eventType);
    if (!direction) {
      throw new BadRequestException(
        'Invalid direction. Expected inflow, outflow, transfer, or milestone.',
      );
    }

    if (
      typeof payload.due_date !== 'string' ||
      !parseUtcDate(payload.due_date)
    ) {
      throw new BadRequestException('Invalid due_date. Expected YYYY-MM-DD.');
    }

    const amountMinor = this.parseAmountMinor(payload, true) ?? 0;

    const status =
      payload.status !== undefined
        ? typeof payload.status === 'string' &&
          VALID_PLANNED_EVENT_STATUSES.has(payload.status)
          ? (payload.status as PlannedEventStatus)
          : null
        : 'planned';
    if (!status) {
      throw new BadRequestException('Invalid event status.');
    }

    const responsibilityType =
      payload.responsibility_type !== undefined
        ? typeof payload.responsibility_type === 'string' &&
          VALID_RESPONSIBILITY_TYPES.has(payload.responsibility_type)
          ? payload.responsibility_type
          : null
        : 'personal';
    if (!responsibilityType) {
      throw new BadRequestException('Invalid responsibility_type.');
    }

    const defaultScope: PlannedEventScope =
      eventType === 'income' ? 'private' : 'shared';
    const scope =
      payload.scope !== undefined
        ? typeof payload.scope === 'string' &&
          VALID_PLANNED_EVENT_SCOPES.has(payload.scope)
          ? (payload.scope as PlannedEventScope)
          : null
        : defaultScope;
    if (!scope) {
      throw new BadRequestException(
        'Invalid scope. Expected private, shared, or household.',
      );
    }

    const accountId = this.normalizeOptionalUuid(payload.account_id) ?? null;
    if (accountId) {
      const account =
        await this.calendarRepository.findAccessibleAccount(accountId);
      if (!account) {
        throw new NotFoundException('Account not found or inaccessible.');
      }
    }

    const insertPayload: CreatePlannedEventInsert = {
      user_id: userId,
      account_id: accountId,
      category_id: this.normalizeOptionalUuid(payload.category_id) ?? null,
      recurring_id: this.normalizeOptionalUuid(payload.recurring_id) ?? null,
      income_source_id:
        this.normalizeOptionalUuid(payload.income_source_id) ?? null,
      debt_id: this.normalizeOptionalUuid(payload.debt_id) ?? null,
      title,
      event_type: eventType,
      direction,
      amount_minor: amountMinor,
      due_date: payload.due_date,
      status,
      responsibility_type: responsibilityType,
      scope,
      note:
        typeof payload.note === 'string'
          ? payload.note.trim() || null
          : (payload.note ?? null),
    };

    const created = await this.calendarRepository.create(insertPayload);
    return this.toResponse(created, formatUtcDate(now));
  }

  async updateEvent(
    id: string,
    payload: PlannedEventPayload,
    now: Date = new Date(),
  ): Promise<CalendarEventResponse> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Planned event id is required.');
    }

    const existing = await this.calendarRepository.findById(id);
    if (!existing) {
      throw new NotFoundException(
        'Planned event not found or permission denied.',
      );
    }

    const updatePayload: Partial<
      Omit<CreatePlannedEventInsert, 'user_id'> & {
        reconciled_transaction_id: string | null;
      }
    > = {};

    if (payload.title !== undefined) {
      const trimmed =
        typeof payload.title === 'string' ? payload.title.trim() : '';
      if (!trimmed) {
        throw new BadRequestException('Event title cannot be empty.');
      }
      updatePayload.title = trimmed;
    }

    if (payload.event_type !== undefined) {
      if (
        typeof payload.event_type !== 'string' ||
        !VALID_PLANNED_EVENT_TYPES.has(payload.event_type)
      ) {
        throw new BadRequestException('Invalid event_type.');
      }
      updatePayload.event_type = payload.event_type as PlannedEventType;
    }

    if (payload.direction !== undefined) {
      if (
        typeof payload.direction !== 'string' ||
        !VALID_PLANNED_EVENT_DIRECTIONS.has(payload.direction)
      ) {
        throw new BadRequestException('Invalid direction.');
      }
      updatePayload.direction = payload.direction as PlannedEventDirection;
    }

    const amountMinor = this.parseAmountMinor(payload, false);
    if (amountMinor !== undefined) {
      updatePayload.amount_minor = amountMinor;
    }

    if (payload.due_date !== undefined) {
      if (
        typeof payload.due_date !== 'string' ||
        !parseUtcDate(payload.due_date)
      ) {
        throw new BadRequestException('Invalid due_date. Expected YYYY-MM-DD.');
      }
      updatePayload.due_date = payload.due_date;
    }

    let unlinkTransactionId: string | null = null;
    if (payload.status !== undefined) {
      if (
        typeof payload.status !== 'string' ||
        !VALID_PLANNED_EVENT_STATUSES.has(payload.status)
      ) {
        throw new BadRequestException('Invalid event status.');
      }
      const nextStatus = payload.status as PlannedEventStatus;
      updatePayload.status = nextStatus;

      if (nextStatus !== 'paid' && existing.reconciled_transaction_id) {
        unlinkTransactionId = existing.reconciled_transaction_id;
        updatePayload.reconciled_transaction_id = null;
      }
    }

    if (payload.responsibility_type !== undefined) {
      if (
        typeof payload.responsibility_type !== 'string' ||
        !VALID_RESPONSIBILITY_TYPES.has(payload.responsibility_type)
      ) {
        throw new BadRequestException('Invalid responsibility_type.');
      }
      updatePayload.responsibility_type = payload.responsibility_type;
    }

    if (payload.scope !== undefined) {
      if (
        typeof payload.scope !== 'string' ||
        !VALID_PLANNED_EVENT_SCOPES.has(payload.scope)
      ) {
        throw new BadRequestException('Invalid scope.');
      }
      updatePayload.scope = payload.scope as PlannedEventScope;
    }

    if (payload.account_id !== undefined) {
      const normalizedAccountId =
        this.normalizeOptionalUuid(payload.account_id) ?? null;
      if (normalizedAccountId && normalizedAccountId !== existing.account_id) {
        const account =
          await this.calendarRepository.findAccessibleAccount(
            normalizedAccountId,
          );
        if (!account) {
          throw new NotFoundException('Account not found or inaccessible.');
        }
      }
      updatePayload.account_id = normalizedAccountId;
    }

    if (payload.category_id !== undefined) {
      updatePayload.category_id =
        this.normalizeOptionalUuid(payload.category_id) ?? null;
    }

    if (payload.note !== undefined) {
      updatePayload.note =
        typeof payload.note === 'string'
          ? payload.note.trim() || null
          : payload.note;
    }

    if (Object.keys(updatePayload).length === 0) {
      return this.toResponse(existing, formatUtcDate(now));
    }

    const updated = await this.calendarRepository.update(id, updatePayload);
    if (unlinkTransactionId) {
      await this.calendarRepository.linkTransactionToPlannedEvent(
        unlinkTransactionId,
        null,
      );
    }

    return this.toResponse(updated, formatUtcDate(now));
  }

  async deleteEvent(id: string, userId: string): Promise<{ success: boolean }> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Planned event id is required.');
    }

    const existing = await this.calendarRepository.findById(id);
    if (!existing) {
      throw new NotFoundException(
        'Planned event not found or permission denied.',
      );
    }

    const result = await this.calendarRepository.delete(id, userId);

    if (existing.reconciled_transaction_id) {
      await this.calendarRepository
        .linkTransactionToPlannedEvent(existing.reconciled_transaction_id, null)
        .catch(() => undefined);
    }

    return result;
  }

  private async advanceLinkedRecurringIfMatching(
    recurringId: string | null,
    dueDate: string,
  ): Promise<void> {
    if (!recurringId) return;
    const bill =
      await this.transactionsRepository.findRecurringById(recurringId);
    if (!bill || bill.next_run_date !== dueDate) return;

    const nextRunDate = advanceRecurringDate(
      bill.next_run_date,
      bill.frequency,
    );
    await this.transactionsRepository.updateRecurring(bill.id, {
      next_run_date: nextRunDate,
    });
  }

  async reconcileEvent(
    id: string,
    body: ReconcileCalendarEventInput,
    userId: string,
    now: Date = new Date(),
  ): Promise<ReconcileCalendarEventResponse> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Planned event id is required.');
    }

    const event = await this.calendarRepository.findById(id);
    if (!event) {
      throw new NotFoundException(
        'Planned event not found or permission denied.',
      );
    }

    if (event.status === 'cancelled') {
      throw new BadRequestException(
        'Cancelled planned events cannot be reconciled.',
      );
    }

    const todayDate = formatUtcDate(now);
    const requestedTxId =
      typeof body.transaction_id === 'string' && body.transaction_id.trim()
        ? body.transaction_id.trim()
        : null;

    // Mode A: Link against an existing real posted transaction (strict 1-to-1)
    if (requestedTxId) {
      if (
        event.reconciled_transaction_id === requestedTxId &&
        event.status === 'paid'
      ) {
        const existingTx =
          await this.calendarRepository.findAccessibleTransaction(
            requestedTxId,
          );
        return {
          event: this.toResponse(event, todayDate),
          transaction: (existingTx as unknown as Record<string, unknown>) ?? {
            id: requestedTxId,
          },
          alreadyReconciled: true,
        };
      }

      if (
        event.reconciled_transaction_id &&
        event.reconciled_transaction_id !== requestedTxId
      ) {
        throw new ConflictException(
          'Planned event is already reconciled to another transaction.',
        );
      }

      const transaction =
        await this.calendarRepository.findAccessibleTransaction(requestedTxId);
      if (!transaction) {
        throw new NotFoundException('Transaction not found or inaccessible.');
      }

      if ((transaction.status ?? 'posted') !== 'posted') {
        throw new BadRequestException(
          'Only posted transactions can be reconciled against a planned event.',
        );
      }

      if (
        transaction.linked_planned_event_id &&
        transaction.linked_planned_event_id !== event.id
      ) {
        throw new ConflictException(
          'Transaction is already reconciled to another planned event.',
        );
      }

      const existingOwnerEvent =
        await this.calendarRepository.findByReconciledTransactionId(
          requestedTxId,
        );
      if (existingOwnerEvent && existingOwnerEvent.id !== event.id) {
        throw new ConflictException(
          'Transaction is already reconciled to another planned event.',
        );
      }

      const updatedEvent = await this.calendarRepository.update(event.id, {
        status: 'paid',
        reconciled_transaction_id: transaction.id,
      });

      try {
        await this.calendarRepository.linkTransactionToPlannedEvent(
          transaction.id,
          event.id,
        );
      } catch (err) {
        // Compensating rollback to preserve 1-to-1 consistency
        await this.calendarRepository
          .update(event.id, {
            status: event.status,
            reconciled_transaction_id: event.reconciled_transaction_id,
          })
          .catch(() => undefined);
        throw err;
      }

      await this.advanceLinkedRecurringIfMatching(
        event.recurring_id,
        event.due_date,
      );

      return {
        event: this.toResponse(updatedEvent, todayDate),
        transaction: {
          ...transaction,
          linked_planned_event_id: event.id,
        },
        alreadyReconciled: false,
      };
    }

    // Mode B: One-tap create posted transaction + reconcile 1-to-1
    if (body.create_transaction === true) {
      if (event.reconciled_transaction_id) {
        throw new ConflictException(
          'Planned event is already reconciled to a transaction.',
        );
      }

      if (event.direction === 'milestone') {
        throw new BadRequestException(
          'Milestone events cannot create a bank transaction.',
        );
      }

      const targetAccountId =
        (typeof body.account_id === 'string' && body.account_id.trim()) ||
        event.account_id;
      if (!targetAccountId) {
        throw new BadRequestException(
          'account_id is required to create a transaction for this planned event.',
        );
      }

      const amount =
        body.amount !== undefined
          ? Number(body.amount)
          : Number((Number(event.amount_minor) / 100).toFixed(2));
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new BadRequestException(
          'Transaction amount must be a positive number.',
        );
      }

      const txDate =
        typeof body.date === 'string' && body.date.trim()
          ? body.date.trim()
          : todayDate;
      if (!parseUtcDate(txDate)) {
        throw new BadRequestException('Invalid date. Expected YYYY-MM-DD.');
      }

      const txType =
        event.direction === 'inflow'
          ? 'income'
          : event.direction === 'transfer'
            ? 'transfer'
            : 'expense';

      const createdTx = await this.transactionsService.create(
        {
          account_id: targetAccountId,
          category_id: event.category_id,
          amount,
          type: txType,
          expense_nature: event.recurring_id ? 'recurring' : 'variable',
          note:
            body.note !== undefined ? body.note : (event.note ?? event.title),
          date: txDate,
          status: 'posted',
          responsibility_type: event.responsibility_type,
          scope: event.scope,
          linked_recurring_id: event.recurring_id,
        },
        userId,
      );
      const createdTxId = String(createdTx.id);

      let updatedEvent: PlannedEventRecord;
      try {
        updatedEvent = await this.calendarRepository.update(event.id, {
          status: 'paid',
          reconciled_transaction_id: createdTxId,
        });
        await this.calendarRepository.linkTransactionToPlannedEvent(
          createdTxId,
          event.id,
        );
      } catch (err) {
        await this.transactionsRepository
          .delete(createdTxId, userId)
          .catch(() => undefined);
        throw err;
      }

      createdTx.linked_planned_event_id = event.id;

      await this.advanceLinkedRecurringIfMatching(
        event.recurring_id,
        event.due_date,
      );

      return {
        event: this.toResponse(updatedEvent, todayDate),
        transaction: createdTx,
        alreadyReconciled: false,
      };
    }

    throw new BadRequestException(
      'Provide either transaction_id or create_transaction: true to reconcile a planned event.',
    );
  }

  async getProjection(
    userId: string,
    query: CalendarProjectionQuery = {},
    now: Date = new Date(),
  ): Promise<CalendarProjectionResult> {
    const view = (query.view || 'personal').toLowerCase();
    if (!VALID_VIEWS.has(view)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    const viewMode = view as 'personal' | 'household';

    const todayDate = formatUtcDate(now);
    const defaultTo = formatUtcDate(addUtcDays(parseUtcDate(todayDate)!, 30));
    const from = query.from?.trim() || todayDate;
    const to = query.to?.trim() || defaultTo;

    const fromParsed = parseUtcDate(from);
    const toParsed = parseUtcDate(to);
    if (!fromParsed) {
      throw new BadRequestException('Invalid from date. Expected YYYY-MM-DD.');
    }
    if (!toParsed) {
      throw new BadRequestException('Invalid to date. Expected YYYY-MM-DD.');
    }
    if (from > to) {
      throw new BadRequestException('from date must be on or before to date.');
    }

    const spanDays =
      Math.round(
        (toParsed.getTime() - fromParsed.getTime()) / (1000 * 60 * 60 * 24),
      ) + 1;
    if (spanDays > MAX_CALENDAR_PROJECTION_DAYS) {
      throw new BadRequestException(
        `Projection range cannot exceed ${MAX_CALENDAR_PROJECTION_DAYS} days.`,
      );
    }

    const fetchFrom = from < todayDate ? from : todayDate;

    const [accountsRaw, transactionsRaw, profile, events] = await Promise.all([
      this.accountsRepository
        ? this.accountsRepository.fetchAccountsWithBalances()
        : Promise.resolve([]),
      this.transactionsRepository.getAll
        ? this.transactionsRepository.getAll()
        : Promise.resolve([]),
      this.userRepository
        ? this.userRepository.fetchUserProfile(userId)
        : Promise.resolve(null),
      this.getEvents(
        userId,
        {
          from: fetchFrom,
          to,
          view: viewMode,
          include_materialized: true,
        },
        now,
      ),
    ]);

    const accounts = accountsRaw as unknown as SafeToSpendAccountInput[];
    const memberships =
      this.accountsRepository && accounts.length > 0
        ? await this.accountsRepository.fetchAccountMemberships(
            accounts.map((a) => a.id),
          )
        : [];
    const transactions =
      transactionsRaw as unknown as SafeToSpendTransactionInput[];

    const { availableCashTodayMinor } = computeAvailableSpendableCashMinor({
      viewMode,
      currentUserId: userId,
      accounts,
      memberships,
      transactions,
    });

    const minimumSafeBufferMinor = Math.max(
      0,
      Math.round(Number(profile?.minimum_safe_buffer || 0) * 100),
    );

    return calculateDailyCalendarProjection({
      viewMode,
      from,
      to,
      todayDate,
      startingBalanceMinor: availableCashTodayMinor,
      minimumSafeBufferMinor,
      events,
    });
  }
}
