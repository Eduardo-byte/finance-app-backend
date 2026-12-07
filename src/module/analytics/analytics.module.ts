import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { AnalyticsController } from 'src/controllers/analytics/analytics.controller';
import { AnalyticsMapper } from 'src/mappers/analytics/analytics.mapper';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import { AccountsModule } from '../accounts/accounts.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { DebtsModule } from '../debts/debts.module';
import { SavingsModule } from '../savings/savings.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    TransactionsModule,
    UserModule,
    AccountsModule,
    DebtsModule,
    SavingsModule,
    BudgetsModule,
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AnalyticsMapper],
  exports: [AnalyticsService, AnalyticsMapper],
})
export class AnalyticsModule {}
