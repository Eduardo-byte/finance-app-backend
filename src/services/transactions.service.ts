import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class TransactionsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll(month?: string, year?: string) {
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

    const { data, error } = await query.order('date', { ascending: false });

    if (error) throw error;
    return data;
  }

  async create(body: any, userId: string) {
    const { data, error } = await this.getClient()
      .from('transactions')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async update(id: string, body: any, userId: string) {
    const { data, error } = await this.getClient()
      .from('transactions')
      .update(body)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;
    return data;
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
