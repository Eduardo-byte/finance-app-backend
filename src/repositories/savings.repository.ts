import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class SavingsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll(): Promise<Record<string, unknown>[]> {
    const response = await this.getClient()
      .from('saving_goals')
      .select('*')
      .order('created_at', { ascending: false });

    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('saving_goals')
      .insert({ ...body, user_id: userId })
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
    void userId; // Shared saving-goal update permissions are enforced by PostgreSQL RLS
    const response = await this.getClient()
      .from('saving_goals')
      .update(body)
      .eq('id', id)
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const { error } = await this.getClient()
      .from('saving_goals')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
    return { success: true };
  }
}
