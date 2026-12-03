import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { SavingsController } from 'src/controllers/savings.controller';
import { SavingsRepository } from 'src/repositories/savings.repository';
import { SavingsService } from 'src/services/savings.service';
import { AccountsModule } from './accounts.module';
import { BudgetsModule } from './budgets.module';
import { DebtsModule } from './debts.module';
import { SupabaseModule } from './supabase.module';
import { TransactionsModule } from './transactions.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    AccountsModule,
    TransactionsModule,
    BudgetsModule,
    DebtsModule,
  ],
  controllers: [SavingsController],
  providers: [SavingsService, SavingsRepository],
  exports: [SavingsService, SavingsRepository],
})
export class SavingsModule {}
