import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { HouseholdController } from 'src/controllers/household.controller';
import { HouseholdRepository } from 'src/repositories/household.repository';
import { HouseholdService } from 'src/services/household.service';
import { SupabaseModule } from './supabase.module';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [HouseholdController],
  providers: [HouseholdService, HouseholdRepository],
  exports: [HouseholdService, HouseholdRepository],
})
export class HouseholdModule {}
