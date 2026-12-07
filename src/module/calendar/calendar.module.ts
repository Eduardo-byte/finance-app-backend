import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { CalendarController } from 'src/controllers/calendar/calendar.controller';
import { CalendarMapper } from 'src/mappers/calendar/calendar.mapper';
import { CalendarRepository } from 'src/repositories/calendar/calendar.repository';
import { CalendarService } from 'src/services/calendar/calendar.service';
import { AccountsModule } from '../accounts/accounts.module';
import { DebtsModule } from '../debts/debts.module';
import { IncomeSourcesModule } from '../income-sources/income-sources.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    AccountsModule,
    DebtsModule,
    UserModule,
    TransactionsModule,
    IncomeSourcesModule,
  ],
  controllers: [CalendarController],
  providers: [CalendarService, CalendarRepository, CalendarMapper],
  exports: [CalendarService, CalendarRepository, CalendarMapper],
})
export class CalendarModule {}
