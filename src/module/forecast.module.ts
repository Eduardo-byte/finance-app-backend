import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { ForecastController } from 'src/controllers/forecast.controller';
import { ForecastService } from 'src/services/forecast.service';
import { AccountsModule } from './accounts.module';
import { BudgetsModule } from './budgets.module';
import { CalendarModule } from './calendar.module';
import { DebtsModule } from './debts.module';
import { IncomeSourcesModule } from './income-sources.module';
import { SavingsModule } from './savings.module';
import { SupabaseModule } from './supabase.module';
import { TemporaryBudgetsModule } from './temporary-budgets.module';
import { TransactionsModule } from './transactions.module';
import { UserModule } from './user.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    AccountsModule,
    UserModule,
    IncomeSourcesModule,
    TransactionsModule,
    CalendarModule,
    BudgetsModule,
    TemporaryBudgetsModule,
    SavingsModule,
    DebtsModule,
  ],
  controllers: [ForecastController],
  providers: [ForecastService],
  exports: [ForecastService],
})
export class ForecastModule {}
