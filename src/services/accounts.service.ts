import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class AccountsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll() {
    const { data, error } = await this.getClient().from('accounts').select('*');

    if (error) throw error;
    return data;
  }

  async create(body: any, userId: string) {
    const { data, error } = await this.getClient()
      .from('accounts')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async update(id: string, body: any, userId: string) {
    const { data, error } = await this.getClient()
      .from('accounts')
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
      .from('accounts')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
    return { success: true };
  }
}
