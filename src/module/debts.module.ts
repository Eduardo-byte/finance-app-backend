import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { DebtsController } from 'src/controllers/debts.controller';
import { DebtsRepository } from 'src/repositories/debts.repository';
import { DebtsService } from 'src/services/debts.service';
import { AccountsModule } from './accounts.module';
import { SupabaseModule } from './supabase.module';
import { TransactionsModule } from './transactions.module';

@Module({
  imports: [SupabaseModule, AuthModule, AccountsModule, TransactionsModule],
  controllers: [DebtsController],
  providers: [DebtsService, DebtsRepository],
  exports: [DebtsService, DebtsRepository],
})
export class DebtsModule {}
