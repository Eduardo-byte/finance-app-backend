import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { ForecastController } from 'src/controllers/forecast/forecast.controller';
import { ForecastMapper } from 'src/mappers/forecast/forecast.mapper';
import { ForecastService } from 'src/services/forecast/forecast.service';
import { AccountsModule } from '../accounts/accounts.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { CalendarModule } from '../calendar/calendar.module';
import { DebtsModule } from '../debts/debts.module';
import { IncomeSourcesModule } from '../income-sources/income-sources.module';
import { SavingsModule } from '../savings/savings.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TemporaryBudgetsModule } from '../temporary-budgets/temporary-budgets.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { UserModule } from '../user/user.module';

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
  providers: [ForecastService, ForecastMapper],
  exports: [ForecastService, ForecastMapper],
})
export class ForecastModule {}
