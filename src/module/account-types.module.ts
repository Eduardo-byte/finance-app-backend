import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AccountTypesController } from 'src/controllers/account-types.controller';
import { AccountTypesService } from 'src/services/account-types.service';
import { AccountTypesRepository } from 'src/repositories/account-types.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [AccountTypesController],
  providers: [AccountTypesService, AccountTypesRepository],
  exports: [AccountTypesService, AccountTypesRepository],
})
export class AccountTypesModule {}
