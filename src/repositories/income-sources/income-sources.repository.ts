import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import {
  IncomeFrequency,
  PaydayWeekendAdjustment,
} from 'src/utils/common/payday-cycle.util';

export interface IncomeSourceRecord {
  id: string;
  user_id: string;
  account_id: string | null;
  name: string;
  expected_amount_minor: number;
  frequency: IncomeFrequency;
  payday_day: number;
  weekend_adjustment: PaydayWeekendAdjustment;
  next_expected_date: string;
  is_primary: boolean;
  is_household_visible: boolean;
  is_active: boolean;
  created_at: string;
  accounts?: { name: string } | { name: string }[] | null;
}

export interface CreateIncomeSourceInsert {
  user_id: string;
  account_id: string | null;
  name: string;
  expected_amount_minor: number;
  frequency: IncomeFrequency;
  payday_day: number;
  weekend_adjustment: PaydayWeekendAdjustment;
  next_expected_date: string;
  is_primary: boolean;
  is_household_visible: boolean;
  is_active: boolean;
}

const INCOME_SOURCE_COLUMNS =
  'id, user_id, account_id, name, expected_amount_minor, frequency, payday_day, weekend_adjustment, next_expected_date, is_primary, is_household_visible, is_active, created_at, accounts!account_id(name)';

@Injectable()
export class IncomeSourcesRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async getAll(
    userId: string,
    includeHousehold = false,
  ): Promise<IncomeSourceRecord[]> {
    let query = this.getClient()
      .from('income_sources')
      .select(INCOME_SOURCE_COLUMNS);

    if (!includeHousehold) {
      query = query.eq('user_id', userId);
    }

    const response = await query
      .order('is_primary', { ascending: false })
      .order('next_expected_date', { ascending: true });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findById(id: string): Promise<IncomeSourceRecord | null> {
    const response = await this.getClient()
      .from('income_sources')
      .select(INCOME_SOURCE_COLUMNS)
      .eq('id', id)
      .maybeSingle<IncomeSourceRecord>();

    if (response.error) throw response.error;
    return response.data || null;
  }

  async findAccessibleAccount(
    accountId: string,
  ): Promise<{ id: string } | null> {
    const response = await this.getClient()
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .maybeSingle<{ id: string }>();

    if (response.error) throw response.error;
    return response.data || null;
  }

  async clearPrimaryForUser(userId: string, excludeId?: string): Promise<void> {
    let query = this.getClient()
      .from('income_sources')
      .update({ is_primary: false })
      .eq('user_id', userId)
      .eq('is_primary', true);

    if (excludeId) {
      query = query.neq('id', excludeId);
    }

    const { error } = await query;
    if (error) throw error;
  }

  async create(payload: CreateIncomeSourceInsert): Promise<IncomeSourceRecord> {
    const response = await this.getClient()
      .from('income_sources')
      .insert(payload)
      .select(INCOME_SOURCE_COLUMNS)
      .single<IncomeSourceRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async update(
    id: string,
    payload: Partial<Omit<CreateIncomeSourceInsert, 'user_id'>>,
    userId: string,
  ): Promise<IncomeSourceRecord> {
    const response = await this.getClient()
      .from('income_sources')
      .update(payload)
      .eq('id', id)
      .eq('user_id', userId)
      .select(INCOME_SOURCE_COLUMNS)
      .single<IncomeSourceRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const { data, error } = await this.getClient()
      .from('income_sources')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException(
        'Income source not found or permission denied.',
      );
    }
    return { success: true };
  }
}
