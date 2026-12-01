import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

interface AccountMembership {
  account_id: string;
  user_id: string;
  ownership_percentage: number;
}

@Injectable()
export class AccountsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async fetchAccountsWithBalances(): Promise<any[]> {
    const response = await this.getClient()
      .from('accounts')
      .select(
        'id, user_id, name, type, account_purpose, balance_minor, credit_limit_minor, overdraft_limit_minor, institution, included_in_safe_to_spend, is_joint',
      );

    if (response.error) throw response.error;
    return response.data || [];
  }

  async fetchAccountMemberships(
    accountIds: string[],
  ): Promise<AccountMembership[]> {
    if (accountIds.length === 0) return [];

    const response = await this.getClient()
      .from('account_members')
      .select('account_id, user_id, ownership_percentage')
      .in('account_id', accountIds);

    if (response.error) throw response.error;
    return response.data;
  }

  async getAll(): Promise<Record<string, unknown>[]> {
    const response = await this.getClient().from('accounts').select('*');
    if (response.error) throw response.error;
    return (response.data as Record<string, unknown>[]) || [];
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('accounts')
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
      .from('accounts')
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
      .from('accounts')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
    return { success: true };
  }
}
