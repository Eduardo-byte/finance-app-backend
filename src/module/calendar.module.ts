import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { CalendarController } from 'src/controllers/calendar.controller';
import { CalendarRepository } from 'src/repositories/calendar.repository';
import { CalendarService } from 'src/services/calendar.service';
import { AccountsModule } from './accounts.module';
import { DebtsModule } from './debts.module';
import { IncomeSourcesModule } from './income-sources.module';
import { SupabaseModule } from './supabase.module';
import { TransactionsModule } from './transactions.module';
import { UserModule } from './user.module';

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
  providers: [CalendarService, CalendarRepository],
  exports: [CalendarService, CalendarRepository],
})
export class CalendarModule {}
