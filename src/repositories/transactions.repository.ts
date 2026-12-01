import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { getUtcMonthBounds } from 'src/utils/date.util';
import { AllocationMinorRow } from 'src/utils/transaction-splits.util';

export interface TransactionAccountSummary {
  id: string;
  user_id: string;
  is_joint: boolean;
}

export interface TransactionRecord extends Record<string, unknown> {
  id: string;
  user_id: string;
  account_id: string;
  transfer_to_account_id?: string | null;
  linked_recurring_id?: string | null;
  category_id: string | null;
  amount: number;
  amount_minor: number;
  type: string;
  responsibility_type?: string;
  status?: string;
  merchant_normalized?: string | null;
  import_fingerprint?: string | null;
  date: string;
  scope?: string;
  is_hidden?: boolean;
  paid_by_id: string | null;
  created_by_id: string | null;
}

interface TransactionAllocation {
  transaction_id: string;
  user_id: string;
  amount_minor: number;
}

interface SettlementItem {
  from_user_id: string;
  to_user_id: string;
  amount_minor: number;
}

@Injectable()
export class TransactionsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async fetchAllocations(
    transactionIds: string[],
  ): Promise<TransactionAllocation[]> {
    if (transactionIds.length === 0) return [];
    const response = await this.getClient()
      .from('transaction_allocations')
      .select('transaction_id, user_id, amount_minor')
      .in('transaction_id', transactionIds);

    if (response.error) throw response.error;
    return response.data;
  }

  async fetchSettlements(): Promise<SettlementItem[]> {
    const response = await this.getClient()
      .from('settlements')
      .select('from_user_id, to_user_id, amount_minor');

    if (response.error) throw response.error;
    return response.data;
  }

  async fetchActiveRecurring(): Promise<any[]> {
    const response = await this.getClient()
      .from('recurring_transactions')
      .select('*')
      .eq('is_active', true);

    if (response.error) throw response.error;
    return response.data || [];
  }

  async getAll(options?: {
    month?: string;
    year?: string;
    limit?: number;
  }): Promise<Record<string, unknown>[]> {
    let query = this.getClient()
      .from('transactions')
      .select(
        '*, categories(name, icon), accounts!account_id(name), transfer_to_account:accounts!transfer_to_account_id(name)',
      );

    if (options?.month && options?.year) {
      const parsedYear = parseInt(options.year, 10);
      const parsedMonth = parseInt(options.month, 10);
      const { startIso, endIso } = getUtcMonthBounds(parsedYear, parsedMonth);
      query = query.gte('date', startIso).lt('date', endIso);
    }

    query = query.order('date', { ascending: false });

    if (typeof options?.limit === 'number') {
      query = query.limit(options.limit);
    }

    const response = await query;
    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
  }

  async getAnalyticsData(
    startDate: string,
    endDate: string,
  ): Promise<Record<string, unknown>[]> {
    const response = await this.getClient()
      .from('transactions')
      .select('amount, type, expense_nature, categories(name, icon)')
      .gte('date', startDate)
      .lt('date', endDate);

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findById(id: string): Promise<TransactionRecord | null> {
    const response = await this.getClient()
      .from('transactions')
      .select(
        'id, user_id, account_id, transfer_to_account_id, linked_recurring_id, category_id, amount, amount_minor, type, responsibility_type, status, merchant_normalized, import_fingerprint, expense_nature, date, note, scope, is_hidden, paid_by_id, created_by_id',
      )
      .eq('id', id)
      .maybeSingle();

    if (response.error) throw response.error;
    return response.data || null;
  }

  async findAccountSummaryById(
    accountId: string,
  ): Promise<TransactionAccountSummary | null> {
    const response = await this.getClient()
      .from('accounts')
      .select('id, user_id, is_joint')
      .eq('id', accountId)
      .maybeSingle();

    if (response.error) throw response.error;
    return response.data || null;
  }

  async replaceTransactionAllocations(
    transactionId: string,
    allocations: AllocationMinorRow[],
  ): Promise<void> {
    const { error } = await this.getClient().rpc(
      'replace_transaction_allocations',
      {
        p_transaction_id: transactionId,
        p_allocations: allocations,
      },
    );

    if (error) throw error;
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('transactions')
      .insert({
        ...body,
        user_id: userId,
        created_by_id: body.created_by_id ?? userId,
      })
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId?: string,
  ): Promise<Record<string, unknown>> {
    void userId; // Partner joint-account update permissions are enforced by PostgreSQL RLS
    const response = await this.getClient()
      .from('transactions')
      .update(body)
      .eq('id', id)
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async delete(id: string, userId?: string): Promise<{ success: boolean }> {
    void userId; // Partner joint-account delete permissions are enforced by PostgreSQL RLS
    const { data, error } = await this.getClient()
      .from('transactions')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException('Transaction not found or permission denied');
    }
    return { success: true };
  }

  async getRecurring(userId: string): Promise<Record<string, unknown>[]> {
    const response = await this.getClient()
      .from('recurring_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
  }

  async createRecurring(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('recurring_transactions')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async deleteRecurring(
    id: string,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('recurring_transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (response.error) throw response.error;
    return { success: true };
  }
}
