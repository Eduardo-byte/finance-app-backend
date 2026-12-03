import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiModule } from './ai.module';
import { DashboardController } from 'src/controllers/dashboard.controller';
import { DashboardService } from 'src/services/dashboard.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary.service';

import { UserModule } from './user.module';
import { AccountsModule } from './accounts.module';
import { TransactionsModule } from './transactions.module';
import { BudgetsModule } from './budgets.module';
import { IncomeSourcesModule } from './income-sources.module';
import { DebtsModule } from './debts.module';
import { SavingsModule } from './savings.module';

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
  providers: [DashboardService, DashboardSummaryService],
})
export class DashboardModule {}
