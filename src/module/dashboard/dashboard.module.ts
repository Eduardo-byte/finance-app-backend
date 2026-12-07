import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiModule } from '../../ai/module/ai.module';
import { DashboardController } from 'src/controllers/dashboard/dashboard.controller';
import { DashboardMapper } from 'src/mappers/dashboard/dashboard.mapper';
import { DashboardService } from 'src/services/dashboard/dashboard.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';

import { UserModule } from '../user/user.module';
import { AccountsModule } from '../accounts/accounts.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { IncomeSourcesModule } from '../income-sources/income-sources.module';
import { DebtsModule } from '../debts/debts.module';
import { SavingsModule } from '../savings/savings.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    AiModule,
    UserModule,
    AccountsModule,
    TransactionsModule,
    BudgetsModule,
    IncomeSourcesModule,
    DebtsModule,
    SavingsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardSummaryService, DashboardMapper],
  exports: [DashboardSummaryService, DashboardMapper],
})
export class DashboardModule {}
