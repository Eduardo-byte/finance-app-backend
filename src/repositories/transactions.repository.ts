import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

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
      .select('*, categories(name, icon), accounts(name)');

    if (options?.month && options?.year) {
      const parsedYear = parseInt(options.year);
      const parsedMonth = parseInt(options.month);
      const startDate = new Date(parsedYear, parsedMonth - 1, 1).toISOString();
      const endDate = new Date(parsedYear, parsedMonth, 1).toISOString();
      query = query.gte('date', startDate).lt('date', endDate);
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

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('transactions')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('transactions')
      .update(body)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const { error } = await this.getClient()
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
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
