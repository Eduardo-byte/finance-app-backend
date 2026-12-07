import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { ImportsController } from 'src/controllers/imports/imports.controller';
import { ImportsMapper } from 'src/mappers/imports/imports.mapper';
import { ImportsRepository } from 'src/repositories/imports/imports.repository';
import { ImportsService } from 'src/services/imports/imports.service';
import { AccountsModule } from '../accounts/accounts.module';
import { CalendarModule } from '../calendar/calendar.module';
import { CategoriesModule } from '../categories/categories.module';
import { DebtsModule } from '../debts/debts.module';
import { IncomeSourcesModule } from '../income-sources/income-sources.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    AccountsModule,
    CategoriesModule,
    TransactionsModule,
    DebtsModule,
    IncomeSourcesModule,
    CalendarModule,
  ],
  controllers: [ImportsController],
  providers: [ImportsService, ImportsRepository, ImportsMapper],
  exports: [ImportsService, ImportsRepository, ImportsMapper],
})
export class ImportsModule {}
