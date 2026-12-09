import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { SupabaseModule } from 'src/module/supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { UserModule } from './module/user/user.module';
import { AccountsModule } from './module/accounts/accounts.module';
import { TransactionsModule } from './module/transactions/transactions.module';
import { CategoriesModule } from './module/categories/categories.module';
import { BudgetsModule } from './module/budgets/budgets.module';
import { AnalyticsModule } from './module/analytics/analytics.module';
import { AiModule } from './ai/module/ai.module';
import { DashboardModule } from './module/dashboard/dashboard.module';
import { AiChatModule } from './ai/module/ai-chat.module';
import { SavingsModule } from './module/savings/savings.module';
import { ExpenseNaturesModule } from './module/expense-natures/expense-natures.module';
import { AccountTypesModule } from './module/account-types/account-types.module';
import { HealthModule } from './module/health/health.module';
import { HouseholdModule } from './module/household/household.module';
import { SettlementsModule } from './module/settlements/settlements.module';
import { IncomeSourcesModule } from './module/income-sources/income-sources.module';
import { TemporaryBudgetsModule } from './module/temporary-budgets/temporary-budgets.module';
import { CalendarModule } from './module/calendar/calendar.module';
import { DebtsModule } from './module/debts/debts.module';
import { ForecastModule } from './module/forecast/forecast.module';
import { ScenariosModule } from './module/scenarios/scenarios.module';
import { ImportsModule } from './module/imports/imports.module';
import { AlertsModule } from './module/alerts/alerts.module';
import { RequestLoggerMiddleware } from './middleware/request-logger.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 100,
      },
    ]),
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
    AlertsModule,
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
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggerMiddleware)
      .exclude('health', 'health/*path')
      .forRoutes('*');
  }
}
