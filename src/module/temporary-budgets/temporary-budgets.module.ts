import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { TemporaryBudgetsController } from 'src/controllers/temporary-budgets/temporary-budgets.controller';
import { TemporaryBudgetsMapper } from 'src/mappers/temporary-budgets/temporary-budgets.mapper';
import { TemporaryBudgetsRepository } from 'src/repositories/temporary-budgets/temporary-budgets.repository';
import { TemporaryBudgetsService } from 'src/services/temporary-budgets/temporary-budgets.service';
import { BudgetsModule } from '../budgets/budgets.module';
import { IncomeSourcesModule } from '../income-sources/income-sources.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    IncomeSourcesModule,
    TransactionsModule,
    BudgetsModule,
  ],
  controllers: [TemporaryBudgetsController],
  providers: [
    TemporaryBudgetsService,
    TemporaryBudgetsRepository,
    TemporaryBudgetsMapper,
  ],
  exports: [
    TemporaryBudgetsService,
    TemporaryBudgetsRepository,
    TemporaryBudgetsMapper,
  ],
})
export class TemporaryBudgetsModule {}
