import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { TemporaryBudgetsController } from 'src/controllers/temporary-budgets.controller';
import { TemporaryBudgetsRepository } from 'src/repositories/temporary-budgets.repository';
import { TemporaryBudgetsService } from 'src/services/temporary-budgets.service';
import { BudgetsModule } from './budgets.module';
import { IncomeSourcesModule } from './income-sources.module';
import { SupabaseModule } from './supabase.module';
import { TransactionsModule } from './transactions.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    IncomeSourcesModule,
    TransactionsModule,
    BudgetsModule,
  ],
  controllers: [TemporaryBudgetsController],
  providers: [TemporaryBudgetsService, TemporaryBudgetsRepository],
  exports: [TemporaryBudgetsService, TemporaryBudgetsRepository],
})
export class TemporaryBudgetsModule {}
