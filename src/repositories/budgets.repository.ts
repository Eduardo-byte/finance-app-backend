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
      .select('amount, category_id')
      .eq('month', month)
      .eq('year', year);

    if (response.error) throw response.error;
    return response.data || [];
  }

  async getAll(userId: string): Promise<Record<string, unknown>[]> {
    const response = await this.getClient()
      .from('budgets')
      .select('*, categories(name)')
      .eq('user_id', userId);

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
    amount: number,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('budgets')
      .update({ amount })
      .eq('id', budgetId)
      .eq('user_id', userId)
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
