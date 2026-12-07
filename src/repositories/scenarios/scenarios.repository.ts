import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import { ForecastAssumptionMode } from 'src/utils/forecast/forecast.util';
import {
  FinancialScenarioType,
  ScenarioOwnerScope,
  ScenarioParameters,
} from 'src/utils/forecast/scenario-simulator.util';

export interface FinancialScenarioRecord {
  id: string;
  user_id: string;
  name: string;
  scenario_type: FinancialScenarioType;
  assumptions_mode: ForecastAssumptionMode;
  parameters_json: ScenarioParameters;
  owner_scope: ScenarioOwnerScope;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateFinancialScenarioInsert {
  user_id: string;
  name: string;
  scenario_type: FinancialScenarioType;
  assumptions_mode: ForecastAssumptionMode;
  parameters_json: ScenarioParameters;
  owner_scope: ScenarioOwnerScope;
}

const SCENARIO_COLUMNS =
  'id, user_id, name, scenario_type, assumptions_mode, parameters_json, owner_scope, converted_at, created_at, updated_at';

@Injectable()
export class ScenariosRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async getAll(
    userId: string,
    includeHousehold = false,
  ): Promise<FinancialScenarioRecord[]> {
    let query = this.getClient()
      .from('financial_scenarios')
      .select(SCENARIO_COLUMNS);

    if (!includeHousehold) {
      query = query.eq('user_id', userId);
    }

    const response = await query.order('created_at', { ascending: false });
    if (response.error) throw response.error;
    return response.data || [];
  }

  async findById(id: string): Promise<FinancialScenarioRecord | null> {
    const response = await this.getClient()
      .from('financial_scenarios')
      .select(SCENARIO_COLUMNS)
      .eq('id', id)
      .maybeSingle<FinancialScenarioRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async create(
    payload: CreateFinancialScenarioInsert,
  ): Promise<FinancialScenarioRecord> {
    const response = await this.getClient()
      .from('financial_scenarios')
      .insert(payload)
      .select(SCENARIO_COLUMNS)
      .single<FinancialScenarioRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async update(
    id: string,
    payload: Partial<
      Omit<CreateFinancialScenarioInsert, 'user_id'> & {
        converted_at: string | null;
      }
    >,
  ): Promise<FinancialScenarioRecord> {
    const response = await this.getClient()
      .from('financial_scenarios')
      .update(payload)
      .eq('id', id)
      .select(SCENARIO_COLUMNS)
      .maybeSingle<FinancialScenarioRecord>();

    if (response.error) throw response.error;
    if (!response.data) {
      throw new NotFoundException(
        'Financial scenario not found or permission denied.',
      );
    }
    return response.data;
  }

  async markConverted(
    id: string,
    convertedAtIso: string,
  ): Promise<FinancialScenarioRecord> {
    return this.update(id, { converted_at: convertedAtIso });
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const { data, error } = await this.getClient()
      .from('financial_scenarios')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException(
        'Financial scenario not found or permission denied.',
      );
    }
    return { success: true };
  }
}
