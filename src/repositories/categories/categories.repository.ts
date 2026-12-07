import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class CategoriesRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll(userId?: string): Promise<Record<string, unknown>[]> {
    void userId; // Own and shared partner category visibility is enforced by PostgreSQL RLS
    const response = await this.getClient().from('categories').select('*');

    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('categories')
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
      .from('categories')
      .update(body)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }

  async delete(id: string, userId: string): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('categories')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (response.error) throw response.error;
    return { success: true };
  }
}
