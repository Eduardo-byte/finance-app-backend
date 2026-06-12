import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class BudgetsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll(userId: string) {
    const { data, error } = await this.getClient()
      .from('budgets')
      .select('*, categories(name)')
      .eq('user_id', userId);

    if (error) throw error;
    return data;
  }

  async create(body: any, userId: string) {
    const { data, error } = await this.getClient()
      .from('budgets')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async update(budgetId: string, amount: number, userId: string) {
    const { data, error } = await this.getClient()
      .from('budgets')
      .update({ amount })
      .eq('id', budgetId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async delete(budgetId: string, userId: string) {
    const { data, error } = await this.getClient()
      .from('budgets')
      .delete()
      .eq('id', budgetId)
      .eq('user_id', userId)
      .select();

    if (error) throw error;
    return { success: true, deleted: data };
  }
}
