import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import {
  SavingContributionReasonKind,
  SavingGoalType,
} from 'src/utils/savings/savings-resilience.util';

export interface SavingGoalRecord extends Record<string, unknown> {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  icon: string | null;
  color: string | null;
  is_shared: boolean;
  goal_type: SavingGoalType;
  monthly_contribution_minor: number;
  priority: number;
  linked_account_id: string | null;
  is_protected: boolean;
  created_at: string;
}

export interface SavingGoalContributionRecord {
  id: string;
  goal_id: string;
  user_id: string;
  account_id: string | null;
  transaction_id: string | null;
  amount_minor: number;
  reason_kind: SavingContributionReasonKind;
  note: string | null;
  created_at: string;
}

export interface CreateSavingContributionInsert {
  goal_id: string;
  user_id: string;
  account_id: string | null;
  transaction_id: string | null;
  amount_minor: number;
  reason_kind: SavingContributionReasonKind;
  note: string | null;
}

const CONTRIBUTION_COLUMNS =
  'id, goal_id, user_id, account_id, transaction_id, amount_minor, reason_kind, note, created_at';

@Injectable()
export class SavingsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async getAll(): Promise<SavingGoalRecord[]> {
    const response = await this.getClient()
      .from('saving_goals')
      .select('*')
      .order('priority', { ascending: true })
      .order('created_at', { ascending: false });

    if (response.error) throw response.error;
    return (response.data as SavingGoalRecord[]) || [];
  }

  async findById(id: string): Promise<SavingGoalRecord | null> {
    const response = await this.getClient()
      .from('saving_goals')
      .select('*')
      .eq('id', id)
      .maybeSingle<SavingGoalRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async findAccessibleAccount(
    accountId: string,
  ): Promise<{ id: string; name: string } | null> {
    const response = await this.getClient()
      .from('accounts')
      .select('id, name')
      .eq('id', accountId)
      .maybeSingle<{ id: string; name: string }>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<SavingGoalRecord> {
    const response = await this.getClient()
      .from('saving_goals')
      .insert({ ...body, user_id: userId })
      .select('*')
      .single<SavingGoalRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId?: string,
  ): Promise<SavingGoalRecord> {
    void userId; // Shared saving-goal update permissions are enforced by PostgreSQL RLS
    const response = await this.getClient()
      .from('saving_goals')
      .update(body)
      .eq('id', id)
      .select('*')
      .single<SavingGoalRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const { data, error } = await this.getClient()
      .from('saving_goals')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException(
        'Saving goal not found or permission denied.',
      );
    }
    return { success: true };
  }

  async getContributionsForGoal(
    goalId: string,
  ): Promise<SavingGoalContributionRecord[]> {
    const response = await this.getClient()
      .from('saving_goal_contributions')
      .select(CONTRIBUTION_COLUMNS)
      .eq('goal_id', goalId)
      .order('created_at', { ascending: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async getContributionsSince(
    fromIso: string,
  ): Promise<SavingGoalContributionRecord[]> {
    const response = await this.getClient()
      .from('saving_goal_contributions')
      .select(CONTRIBUTION_COLUMNS)
      .gte('created_at', fromIso)
      .order('created_at', { ascending: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async createContribution(
    payload: CreateSavingContributionInsert,
  ): Promise<SavingGoalContributionRecord> {
    const response = await this.getClient()
      .from('saving_goal_contributions')
      .insert(payload)
      .select(CONTRIBUTION_COLUMNS)
      .single<SavingGoalContributionRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async deleteContribution(id: string, userId: string): Promise<void> {
    const { error } = await this.getClient()
      .from('saving_goal_contributions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
  }
}
