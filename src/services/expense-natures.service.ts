import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class ExpenseNaturesService {
  constructor(private readonly supabaseService: SupabaseService) {
    // Initialized
  }

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll(): Promise<Record<string, unknown>[]> {
    const response = await this.getClient()
      .from('expense_natures')
      .select('*')
      .order('name');

    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('expense_natures')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (response.error) throw response.error;
    return response.data as Record<string, unknown>;
  }
}
