import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import {
  TemporaryBudgetItemKind,
  TemporaryBudgetStatus,
} from 'src/utils/budgets/temporary-budget.util';

export interface TemporaryBudgetPlanRecord {
  id: string;
  user_id: string;
  name: string;
  cycle_start: string;
  cycle_end: string;
  safety_buffer_minor: number;
  savings_contribution_minor: number;
  expected_income_override_minor: number | null;
  fixed_commitments_override_minor: number | null;
  is_shared: boolean;
  status: TemporaryBudgetStatus;
  created_at: string;
}

export interface TemporaryBudgetItemRecord {
  id: string;
  plan_id: string;
  category_id: string | null;
  label: string;
  item_kind: TemporaryBudgetItemKind;
  planned_amount_minor: number;
  planned_date: string | null;
  replaces_standard_category: boolean;
}

export interface CreateTemporaryBudgetPlanInsert {
  user_id: string;
  name: string;
  cycle_start: string;
  cycle_end: string;
  safety_buffer_minor: number;
  savings_contribution_minor: number;
  expected_income_override_minor: number | null;
  fixed_commitments_override_minor: number | null;
  is_shared: boolean;
  status: TemporaryBudgetStatus;
}

export interface CreateTemporaryBudgetItemInsert {
  plan_id: string;
  category_id: string | null;
  label: string;
  item_kind: TemporaryBudgetItemKind;
  planned_amount_minor: number;
  planned_date: string | null;
  replaces_standard_category: boolean;
}

const PLAN_COLUMNS =
  'id, user_id, name, cycle_start, cycle_end, safety_buffer_minor, savings_contribution_minor, expected_income_override_minor, fixed_commitments_override_minor, is_shared, status, created_at';

const ITEM_COLUMNS =
  'id, plan_id, category_id, label, item_kind, planned_amount_minor, planned_date, replaces_standard_category';

@Injectable()
export class TemporaryBudgetsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async getAllPlans(): Promise<TemporaryBudgetPlanRecord[]> {
    const response = await this.getClient()
      .from('temporary_budget_plans')
      .select(PLAN_COLUMNS)
      .order('cycle_start', { ascending: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findPlanById(id: string): Promise<TemporaryBudgetPlanRecord | null> {
    const response = await this.getClient()
      .from('temporary_budget_plans')
      .select(PLAN_COLUMNS)
      .eq('id', id)
      .maybeSingle<TemporaryBudgetPlanRecord>();

    if (response.error) throw response.error;
    return response.data || null;
  }

  async getItemsByPlanIds(
    planIds: string[],
  ): Promise<TemporaryBudgetItemRecord[]> {
    if (planIds.length === 0) return [];

    const response = await this.getClient()
      .from('temporary_budget_items')
      .select(ITEM_COLUMNS)
      .in('plan_id', planIds)
      .order('planned_date', { ascending: true, nullsFirst: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async createPlan(
    payload: CreateTemporaryBudgetPlanInsert,
  ): Promise<TemporaryBudgetPlanRecord> {
    const response = await this.getClient()
      .from('temporary_budget_plans')
      .insert(payload)
      .select(PLAN_COLUMNS)
      .single<TemporaryBudgetPlanRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async updatePlan(
    id: string,
    payload: Partial<Omit<CreateTemporaryBudgetPlanInsert, 'user_id'>>,
  ): Promise<TemporaryBudgetPlanRecord> {
    const response = await this.getClient()
      .from('temporary_budget_plans')
      .update(payload)
      .eq('id', id)
      .select(PLAN_COLUMNS)
      .single<TemporaryBudgetPlanRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async deletePlan(id: string): Promise<{ success: boolean }> {
    const { data, error } = await this.getClient()
      .from('temporary_budget_plans')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException(
        'Temporary budget plan not found or permission denied.',
      );
    }
    return { success: true };
  }

  async replaceItemsForPlan(
    planId: string,
    items: Omit<CreateTemporaryBudgetItemInsert, 'plan_id'>[],
  ): Promise<TemporaryBudgetItemRecord[]> {
    const { error: deleteError } = await this.getClient()
      .from('temporary_budget_items')
      .delete()
      .eq('plan_id', planId);

    if (deleteError) throw deleteError;
    if (items.length === 0) return [];

    const rows: CreateTemporaryBudgetItemInsert[] = items.map((item) => ({
      ...item,
      plan_id: planId,
    }));

    const insertRes = await this.getClient()
      .from('temporary_budget_items')
      .insert(rows)
      .select(ITEM_COLUMNS);

    if (insertRes.error) throw insertRes.error;
    return insertRes.data || [];
  }
}
