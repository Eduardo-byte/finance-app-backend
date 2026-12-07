import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SupabaseModule } from 'src/module/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { UserModule } from './module/user.module';
import { AccountsModule } from './module/accounts.module';
import { TransactionsModule } from './module/transactions.module';
import { CategoriesModule } from './module/categories.module';
import { BudgetsModule } from './module/budgets.module';
import { AnalyticsModule } from './module/analytics.module';
import { AiModule } from './module/ai.module';
import { DashboardModule } from './module/dashboard.module';
import { AiChatModule } from './module/ai-chat.module';
import { SavingsModule } from './module/savings.module';
import { ExpenseNaturesModule } from './module/expense-natures.module';
import { AccountTypesModule } from './module/account-types.module';
import { HealthModule } from './module/health.module';
import { HouseholdModule } from './module/household.module';
import { SettlementsModule } from './module/settlements.module';
import { IncomeSourcesModule } from './module/income-sources.module';
import { TemporaryBudgetsModule } from './module/temporary-budgets.module';
import { CalendarModule } from './module/calendar.module';
import { DebtsModule } from './module/debts.module';
import { ForecastModule } from './module/forecast.module';
import { ScenariosModule } from './module/scenarios.module';
import { ImportsModule } from './module/imports.module';
import { RequestLoggerMiddleware } from './middleware/request-logger.middleware';
import { DatabaseController } from './controllers/database.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    SupabaseModule,
    AuthModule,
    HealthModule,
    HouseholdModule,
    SettlementsModule,
    IncomeSourcesModule,
    TemporaryBudgetsModule,
    CalendarModule,
    DebtsModule,
    ForecastModule,
    ScenariosModule,
    ImportsModule,
    UserModule,
    AccountsModule,
    TransactionsModule,
    CategoriesModule,
    BudgetsModule,
    AnalyticsModule,
    AiModule,
    DashboardModule,
    AiChatModule,
    SavingsModule,
    ExpenseNaturesModule,
    AccountTypesModule,
  ],
  controllers: [DatabaseController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggerMiddleware)
      .exclude('health', 'health/*path')
      .forRoutes('*');
  }
}
