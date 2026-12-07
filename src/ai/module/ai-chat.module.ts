import { Module } from '@nestjs/common';
import { SupabaseModule } from '../../module/supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiModule } from './ai.module';
import { AiChatController } from 'src/ai/controllers/ai-chat.controller';
import { AiChatMapper } from 'src/ai/mappers/ai-chat.mapper';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiToolRegistry } from 'src/ai/services/tool-registry.service';
import { AiActionRouter } from 'src/ai/services/action-router.service';
import { AiToolExecutorService } from 'src/ai/services/ai-tool-executor.service';

import { AccountTypesModule } from '../../module/account-types/account-types.module';
import { AccountsModule } from '../../module/accounts/accounts.module';
import { AlertsModule } from '../../module/alerts/alerts.module';
import { AnalyticsModule } from '../../module/analytics/analytics.module';
import { BudgetsModule } from '../../module/budgets/budgets.module';
import { CalendarModule } from '../../module/calendar/calendar.module';
import { CategoriesModule } from '../../module/categories/categories.module';
import { DashboardModule } from '../../module/dashboard/dashboard.module';
import { DebtsModule } from '../../module/debts/debts.module';
import { ExpenseNaturesModule } from '../../module/expense-natures/expense-natures.module';
import { ForecastModule } from '../../module/forecast/forecast.module';
import { HouseholdModule } from '../../module/household/household.module';
import { IncomeSourcesModule } from '../../module/income-sources/income-sources.module';
import { SavingsModule } from '../../module/savings/savings.module';
import { ScenariosModule } from '../../module/scenarios/scenarios.module';
import { SettlementsModule } from '../../module/settlements/settlements.module';
import { TemporaryBudgetsModule } from '../../module/temporary-budgets/temporary-budgets.module';
import { TransactionsModule } from '../../module/transactions/transactions.module';
import { UserModule } from '../../module/user/user.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    AiModule,
    DashboardModule,
    AccountsModule,
    AccountTypesModule,
    CategoriesModule,
    ExpenseNaturesModule,
    TransactionsModule,
    BudgetsModule,
    TemporaryBudgetsModule,
    IncomeSourcesModule,
    CalendarModule,
    DebtsModule,
    SavingsModule,
    SettlementsModule,
    HouseholdModule,
    UserModule,
    ForecastModule,
    ScenariosModule,
    AnalyticsModule,
    AlertsModule,
  ],
  controllers: [AiChatController],
  providers: [
    AiChatService,
    AiChatRepository,
    AiChatMapper,
    AiToolRegistry,
    AiActionRouter,
    AiToolExecutorService,
  ],
})
export class AiChatModule {}
