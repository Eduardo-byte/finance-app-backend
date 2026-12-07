import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { AlertsController } from 'src/controllers/alerts/alerts.controller';
import { AlertsMapper } from 'src/mappers/alerts/alerts.mapper';
import { AlertsRepository } from 'src/repositories/alerts/alerts.repository';
import { AlertsService } from 'src/services/alerts/alerts.service';
import { AccountsModule } from '../accounts/accounts.module';
import { CalendarModule } from '../calendar/calendar.module';
import { DebtsModule } from '../debts/debts.module';
import { SavingsModule } from '../savings/savings.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    CalendarModule,
    AccountsModule,
    DebtsModule,
    SavingsModule,
    TransactionsModule,
  ],
  controllers: [AlertsController],
  providers: [AlertsService, AlertsRepository, AlertsMapper],
  exports: [AlertsService, AlertsRepository, AlertsMapper],
})
export class AlertsModule {}
