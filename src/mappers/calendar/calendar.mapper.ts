import { Injectable } from '@nestjs/common';
import { PlannedEventRecord } from 'src/repositories/calendar/calendar.repository';
import {
  MaterializedPlannedEvent,
  PlannedEventDirection,
  PlannedEventScope,
  PlannedEventStatus,
  PlannedEventType,
  resolveEffectiveEventStatus,
} from 'src/utils/calendar/calendar-materialization.util';
import { MaterializedDebtPlannedEvent } from 'src/utils/debts/debt-calculations.util';

export interface MappedCalendarEventResponse {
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

function extractRelationName(
  relation: { name: string } | { name: string }[] | null | undefined,
): string | null {
  if (!relation) return null;
  if (Array.isArray(relation)) return relation[0]?.name ?? null;
  return relation.name ?? null;
}

@Injectable()
export class CalendarMapper {
  toStoredEventResponse(
    record: PlannedEventRecord,
    todayDate: string,
  ): MappedCalendarEventResponse {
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

  toVirtualEventResponse(
    event: MaterializedPlannedEvent | MaterializedDebtPlannedEvent,
  ): MappedCalendarEventResponse {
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
}
