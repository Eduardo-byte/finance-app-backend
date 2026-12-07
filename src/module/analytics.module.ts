import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { AnalyticsController } from 'src/controllers/analytics.controller';
import { AnalyticsService } from 'src/services/analytics.service';
import { AccountsModule } from './accounts.module';
import { BudgetsModule } from './budgets.module';
import { DebtsModule } from './debts.module';
import { SavingsModule } from './savings.module';
import { SupabaseModule } from './supabase.module';
import { TransactionsModule } from './transactions.module';
import { UserModule } from './user.module';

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
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
