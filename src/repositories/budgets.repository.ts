import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class BudgetsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async fetchActiveBudgets(month: number, year: number): Promise<any[]> {
    const response = await this.getClient()
      .from('budgets')
      .select('id, user_id, amount, category_id, is_shared, expense_kind')
      .eq('month', month)
      .eq('year', year);

    if (response.error) throw response.error;
    return response.data || [];
  }

  async getAll(
    userId: string,
    options?: { month?: number; year?: number },
  ): Promise<Record<string, unknown>[]> {
    void userId; // Partner visibility for is_shared = true budgets is enforced by PostgreSQL RLS
    let query = this.getClient().from('budgets').select('*, categories(name)');

    if (options?.month !== undefined) {
      query = query.eq('month', options.month);
    }
    if (options?.year !== undefined) {
      query = query.eq('year', options.year);
    }

    const response = await query;
    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('budgets')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async update(
    budgetId: string,
    amountOrPatch: number | Record<string, unknown>,
    userId?: string,
  ): Promise<Record<string, unknown>> {
    void userId; // Partner update permissions on shared budgets are enforced by PostgreSQL RLS
    const updatePayload =
      typeof amountOrPatch === 'number'
        ? { amount: amountOrPatch }
        : amountOrPatch;

    const response = await this.getClient()
      .from('budgets')
      .update(updatePayload)
      .eq('id', budgetId)
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async delete(budgetId: string, userId: string) {
    const response = await this.getClient()
      .from('budgets')
      .delete()
      .eq('id', budgetId)
      .eq('user_id', userId)
      .select();

    if (response.error) throw response.error;
    return {
      success: true,
      deleted: response.data as Record<string, unknown>[] | null,
    };
  }
}
