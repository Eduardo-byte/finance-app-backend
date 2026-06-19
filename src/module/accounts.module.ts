import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AccountsController } from 'src/controllers/accounts.controller';
import { AccountsService } from 'src/services/accounts.service';
import { AccountsRepository } from 'src/repositories/accounts.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [AccountsController],
  providers: [AccountsService, AccountsRepository],
  exports: [AccountsService, AccountsRepository],
})
export class AccountsModule {}
