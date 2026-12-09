import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

interface HouseholdMemberRecord {
  household_id: string;
  user_id: string;
}

interface PartnerProfile {
  first_name: string | null;
  email: string | null;
}

export interface UserProfile {
  payday_day: number | null;
  minimum_safe_buffer: number | null;
  payday_weekend_adjustment?: string | null;
  reporting_cycle_mode?: string | null;
  show_ai_insights?: boolean | null;
  ai_provider_order?: string[] | null;
  ai_local_only?: boolean | null;
  ai_tier_models?: Record<string, string> | null;
  selected_ai_model_id?: string | null;
  theme_mode?: string | null;
}

export interface UpdateUserProfilePayload {
  payday_day?: number;
  minimum_safe_buffer?: number;
  payday_weekend_adjustment?: string;
  reporting_cycle_mode?: string;
  first_name?: string | null;
  last_name?: string | null;
  show_ai_insights?: boolean;
  ai_provider_order?: string[];
  ai_local_only?: boolean;
  ai_tier_models?: Record<string, string | null>;
  selected_ai_model_id?: string;
  theme_mode?: 'light' | 'dark';
}

@Injectable()
export class UserRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getProfile(userId: string): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (response.error) {
      throw response.error;
    }
    return (response.data as Record<string, unknown>) || {};
  }

  async fetchHouseholdId(userId: string): Promise<string | null> {
    const response = await this.getClient()
      .from('household_members')
      .select('household_id')
      .eq('user_id', userId);

    const records = response.data as unknown as HouseholdMemberRecord[] | null;
    return records?.[0]?.household_id || null;
  }

  async fetchHouseholdMembers(householdId: string): Promise<string[]> {
    const response = await this.getClient()
      .from('household_members')
      .select('user_id')
      .eq('household_id', householdId);

    const records = response.data as unknown as HouseholdMemberRecord[] | null;
    return records?.map((r) => r.user_id) || [];
  }

  async fetchPartnerProfile(partnerId: string): Promise<PartnerProfile | null> {
    const response = await this.getClient()
      .from('profiles')
      .select('first_name, email')
      .eq('id', partnerId)
      .maybeSingle();

    return response.data;
  }

  async fetchUserProfile(userId: string): Promise<UserProfile | null> {
    const response = await this.getClient()
      .from('profiles')
      .select(
        'payday_day, minimum_safe_buffer, payday_weekend_adjustment, reporting_cycle_mode',
      )
      .eq('id', userId)
      .maybeSingle<UserProfile>();

    return response.data;
  }

  async updateProfile(
    userId: string,
    body: UpdateUserProfilePayload,
  ): Promise<Record<string, unknown>> {
    const response = await this.getClient()
      .from('profiles')
      .update(body)
      .eq('id', userId)
      .select()
      .single();

    if (response.error) {
      throw response.error;
    }
    return (response.data as Record<string, unknown>) || {};
  }
}
