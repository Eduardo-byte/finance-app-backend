import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AccountsController } from 'src/controllers/accounts.controller';
import { AccountsService } from 'src/services/accounts.service';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}
