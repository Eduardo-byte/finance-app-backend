import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { UserException } from 'src/exceptions/user.exception';
import { UserMapper, UserEntity } from 'src/mappers/user.mapper';
import { UserDto } from 'src/models/user.dto';
import { SupabaseService } from 'src/db/supabase.service';

interface HouseholdMemberRecord {
  household_id: string;
  user_id: string;
}

interface PartnerProfile {
  first_name: string | null;
  email: string | null;
}

interface UserProfile {
  payday_day: number | null;
  minimum_safe_buffer: number | null;
}

@Injectable()
export class UserRepository {
  private readonly logger = new Logger(UserRepository.name);
  private readonly TABLE_USER = 'users';

  constructor(
    @Inject('SUPABASE_CLIENT') private readonly supabase: SupabaseClient,
    private readonly supabaseService: SupabaseService,
    @Inject() private readonly mapper: UserMapper,
  ) {
    // Initialized
  }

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
      .select('payday_day, minimum_safe_buffer')
      .eq('id', userId)
      .maybeSingle();

    return response.data;
  }

  async updateProfile(
    userId: string,
    body: { payday_day?: number; minimum_safe_buffer?: number },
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

  async getAll(): Promise<UserDto[]> {
    const { data, error } = await this.supabase
      .from(this.TABLE_USER)
      .select('*');

    if (error) {
      const errorMessage = `Failed to get all users from table: ${this.TABLE_USER}.\n Error: ${error.message}`;
      this.logger.error(errorMessage);
      throw new UserException(
        errorMessage,
        HttpStatus.INTERNAL_SERVER_ERROR,
        error.stack,
      );
    }

    const entities = (data as UserEntity[]) || [];
    const beneficiaryDto = this.mapper.entityToListDto(entities);

    this.logger.log(`Get all users: \n ${JSON.stringify(beneficiaryDto)}`);
    return beneficiaryDto;
  }
}
