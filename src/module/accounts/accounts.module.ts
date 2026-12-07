import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AccountsController } from 'src/controllers/accounts/accounts.controller';
import { AccountsMapper } from 'src/mappers/accounts/accounts.mapper';
import { AccountsService } from 'src/services/accounts/accounts.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [AccountsController],
  providers: [AccountsService, AccountsRepository, AccountsMapper],
  exports: [AccountsService, AccountsRepository, AccountsMapper],
})
export class AccountsModule {}
