import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';

export interface SettlementRecord {
  id: string;
  from_user_id: string;
  to_user_id: string;
  from_account_id: string | null;
  to_account_id: string | null;
  amount_minor: number;
  settled_at: string;
  created_by_id: string;
  note: string | null;
}

export interface CreateSettlementInsert {
  from_user_id: string;
  to_user_id: string;
  from_account_id: string | null;
  to_account_id: string | null;
  amount_minor: number;
  settled_at?: string;
  created_by_id: string;
  note: string | null;
}

export interface SettlementAccountSummary {
  id: string;
  user_id: string;
  balance_minor: number;
}

const SETTLEMENT_COLUMNS =
  'id, from_user_id, to_user_id, from_account_id, to_account_id, amount_minor, settled_at, created_by_id, note';

@Injectable()
export class SettlementsRepository {
  constructor(
    private readonly supabaseService: SupabaseService,
    @Inject('SUPABASE_CLIENT') private readonly adminSupabase: SupabaseClient,
  ) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async getAll(): Promise<SettlementRecord[]> {
    const response = await this.getClient()
      .from('settlements')
      .select(SETTLEMENT_COLUMNS)
      .order('settled_at', { ascending: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findById(id: string): Promise<SettlementRecord | null> {
    const response = await this.getClient()
      .from('settlements')
      .select(SETTLEMENT_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (response.error) throw response.error;
    return response.data || null;
  }

  async create(payload: CreateSettlementInsert): Promise<SettlementRecord> {
    const response = await this.getClient()
      .from('settlements')
      .insert(payload)
      .select(SETTLEMENT_COLUMNS)
      .single();

    if (response.error) throw response.error;
    return response.data;
  }

  async delete(id: string): Promise<boolean> {
    const { data, error } = await this.getClient()
      .from('settlements')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException('Settlement not found or permission denied.');
    }
    return true;
  }

  async findAuthorizedAccountForUser(
    accountId: string,
    targetUserId: string,
  ): Promise<SettlementAccountSummary | null> {
    const accountRes = await this.adminSupabase
      .from('accounts')
      .select('id, user_id, balance_minor')
      .eq('id', accountId)
      .maybeSingle<{
        id: string;
        user_id: string;
        balance_minor: number | string;
      }>();

    if (accountRes.error) throw accountRes.error;
    const account = accountRes.data;

    if (!account) return null;

    if (account.user_id === targetUserId) {
      return {
        id: account.id,
        user_id: account.user_id,
        balance_minor: Number(account.balance_minor),
      };
    }

    const memberRes = await this.adminSupabase
      .from('account_members')
      .select('account_id')
      .eq('account_id', accountId)
      .eq('user_id', targetUserId)
      .maybeSingle<{ account_id: string }>();

    if (memberRes.error) throw memberRes.error;
    if (!memberRes.data) return null;

    return {
      id: account.id,
      user_id: account.user_id,
      balance_minor: Number(account.balance_minor),
    };
  }

  async adjustAccountBalanceMinor(
    accountId: string,
    deltaMinor: number,
  ): Promise<boolean> {
    if (deltaMinor === 0) return true;

    const currentRes = await this.adminSupabase
      .from('accounts')
      .select('balance_minor')
      .eq('id', accountId)
      .maybeSingle<{ balance_minor: number | string }>();

    if (currentRes.error) throw currentRes.error;
    const currentRow = currentRes.data;
    if (!currentRow) return false;

    const nextBalanceMinor = Number(currentRow.balance_minor) + deltaMinor;
    const updateRes = await this.adminSupabase
      .from('accounts')
      .update({ balance: nextBalanceMinor / 100 })
      .eq('id', accountId);

    if (updateRes.error) throw updateRes.error;
    return true;
  }
}
