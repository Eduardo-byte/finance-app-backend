import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AccountTypesController } from 'src/controllers/account-types/account-types.controller';
import { AccountTypesMapper } from 'src/mappers/account-types/account-types.mapper';
import { AccountTypesService } from 'src/services/account-types/account-types.service';
import { AccountTypesRepository } from 'src/repositories/account-types/account-types.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [AccountTypesController],
  providers: [AccountTypesService, AccountTypesRepository, AccountTypesMapper],
  exports: [AccountTypesService, AccountTypesRepository, AccountTypesMapper],
})
export class AccountTypesModule {}
