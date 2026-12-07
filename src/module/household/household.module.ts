import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { HouseholdController } from 'src/controllers/household/household.controller';
import { HouseholdMapper } from 'src/mappers/household/household.mapper';
import { HouseholdRepository } from 'src/repositories/household/household.repository';
import { HouseholdService } from 'src/services/household/household.service';
import { SupabaseModule } from '../supabase/supabase.module';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [HouseholdController],
  providers: [HouseholdService, HouseholdRepository, HouseholdMapper],
  exports: [HouseholdService, HouseholdRepository, HouseholdMapper],
})
export class HouseholdModule {}
