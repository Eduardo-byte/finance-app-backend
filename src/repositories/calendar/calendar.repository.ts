import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import {
  PlannedEventDirection,
  PlannedEventScope,
  PlannedEventStatus,
  PlannedEventType,
} from 'src/utils/calendar/calendar-materialization.util';

export interface PlannedEventRecord {
  id: string;
  user_id: string;
  account_id: string | null;
  category_id: string | null;
  recurring_id: string | null;
  income_source_id: string | null;
  debt_id: string | null;
  reconciled_transaction_id: string | null;
  title: string;
  event_type: PlannedEventType;
  direction: PlannedEventDirection;
  amount_minor: number;
  due_date: string;
  status: PlannedEventStatus;
  responsibility_type: string;
  scope: PlannedEventScope;
  note: string | null;
  created_at: string;
  accounts?: { name: string } | { name: string }[] | null;
  categories?:
    | { name: string; icon?: string | null }
    | { name: string; icon?: string | null }[]
    | null;
}

export interface CreatePlannedEventInsert {
  user_id: string;
  account_id: string | null;
  category_id: string | null;
  recurring_id: string | null;
  income_source_id: string | null;
  debt_id: string | null;
  title: string;
  event_type: PlannedEventType;
  direction: PlannedEventDirection;
  amount_minor: number;
  due_date: string;
  status: PlannedEventStatus;
  responsibility_type: string;
  scope: PlannedEventScope;
  note: string | null;
}

export interface AccessibleTransactionSummary {
  id: string;
  user_id: string;
  account_id: string;
  amount: number;
  amount_minor: number | null;
  type: string;
  status: string | null;
  date: string;
  note: string | null;
  linked_recurring_id: string | null;
  linked_planned_event_id: string | null;
}

const PLANNED_EVENT_COLUMNS =
  'id, user_id, account_id, category_id, recurring_id, income_source_id, debt_id, reconciled_transaction_id, title, event_type, direction, amount_minor, due_date, status, responsibility_type, scope, note, created_at, accounts!account_id(name), categories!category_id(name, icon)';

@Injectable()
export class CalendarRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async findEventsInRange(params: {
    userId: string;
    from?: string;
    to?: string;
    view: 'personal' | 'household';
    eventType?: string;
  }): Promise<PlannedEventRecord[]> {
    let query = this.getClient()
      .from('planned_events')
      .select(PLANNED_EVENT_COLUMNS);

    if (params.view === 'personal') {
      query = query.eq('user_id', params.userId);
    }
    if (params.from) {
      query = query.gte('due_date', params.from);
    }
    if (params.to) {
      query = query.lte('due_date', params.to);
    }
    if (params.eventType) {
      query = query.eq('event_type', params.eventType);
    }

    const response = await query
      .order('due_date', { ascending: true })
      .order('created_at', { ascending: true });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findById(id: string): Promise<PlannedEventRecord | null> {
    const response = await this.getClient()
      .from('planned_events')
      .select(PLANNED_EVENT_COLUMNS)
      .eq('id', id)
      .maybeSingle<PlannedEventRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async findByReconciledTransactionId(
    transactionId: string,
  ): Promise<PlannedEventRecord | null> {
    const response = await this.getClient()
      .from('planned_events')
      .select(PLANNED_EVENT_COLUMNS)
      .eq('reconciled_transaction_id', transactionId)
      .maybeSingle<PlannedEventRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async findAccessibleAccount(
    accountId: string,
  ): Promise<{ id: string; name: string } | null> {
    const response = await this.getClient()
      .from('accounts')
      .select('id, name')
      .eq('id', accountId)
      .maybeSingle<{ id: string; name: string }>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async findAccessibleTransaction(
    transactionId: string,
  ): Promise<AccessibleTransactionSummary | null> {
    const response = await this.getClient()
      .from('transactions')
      .select(
        'id, user_id, account_id, amount, amount_minor, type, status, date, note, linked_recurring_id, linked_planned_event_id',
      )
      .eq('id', transactionId)
      .maybeSingle<AccessibleTransactionSummary>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async create(payload: CreatePlannedEventInsert): Promise<PlannedEventRecord> {
    const response = await this.getClient()
      .from('planned_events')
      .insert(payload)
      .select(PLANNED_EVENT_COLUMNS)
      .single<PlannedEventRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async update(
    id: string,
    payload: Partial<
      Omit<CreatePlannedEventInsert, 'user_id'> & {
        reconciled_transaction_id: string | null;
      }
    >,
  ): Promise<PlannedEventRecord> {
    const response = await this.getClient()
      .from('planned_events')
      .update(payload)
      .eq('id', id)
      .select(PLANNED_EVENT_COLUMNS)
      .maybeSingle<PlannedEventRecord>();

    if (response.error) throw response.error;
    if (!response.data) {
      throw new NotFoundException(
        'Planned event not found or permission denied.',
      );
    }
    return response.data;
  }

  async linkTransactionToPlannedEvent(
    transactionId: string,
    plannedEventId: string | null,
  ): Promise<void> {
    const { error } = await this.getClient()
      .from('transactions')
      .update({ linked_planned_event_id: plannedEventId })
      .eq('id', transactionId);

    if (error) throw error;
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const { data, error } = await this.getClient()
      .from('planned_events')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException(
        'Planned event not found or permission denied.',
      );
    }
    return { success: true };
  }
}
