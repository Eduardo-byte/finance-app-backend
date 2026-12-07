import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { SavingsController } from 'src/controllers/savings/savings.controller';
import { SavingsMapper } from 'src/mappers/savings/savings.mapper';
import { SavingsRepository } from 'src/repositories/savings/savings.repository';
import { SavingsService } from 'src/services/savings/savings.service';
import { AccountsModule } from '../accounts/accounts.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { DebtsModule } from '../debts/debts.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TransactionsModule } from '../transactions/transactions.module';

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
  providers: [SavingsService, SavingsRepository, SavingsMapper],
  exports: [SavingsService, SavingsRepository, SavingsMapper],
})
export class SavingsModule {}
