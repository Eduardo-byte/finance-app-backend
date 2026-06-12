import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class TransactionsService {
  constructor(private readonly supabaseService: SupabaseService) {
    // Initialized
  }

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll(
    month?: string,
    year?: string,
  ): Promise<Record<string, unknown>[]> {
    let query = this.getClient()
      .from('transactions')
      .select('*, categories(name, icon), accounts(name)');

    if (month && year) {
      const parsedYear = parseInt(year);
      const parsedMonth = parseInt(month);
      const startDate = new Date(parsedYear, parsedMonth - 1, 1).toISOString();
      const endDate = new Date(parsedYear, parsedMonth, 1).toISOString();
      query = query.gte('date', startDate).lt('date', endDate);
    }

    const response = await query.order('date', { ascending: false });

    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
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

  async delete(id: string, userId: string) {
    const { error } = await this.getClient()
      .from('transactions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
    return { success: true };
  }
}
