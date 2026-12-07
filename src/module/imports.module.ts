import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { ImportsController } from 'src/controllers/imports.controller';
import { ImportsRepository } from 'src/repositories/imports.repository';
import { ImportsService } from 'src/services/imports.service';
import { AccountsModule } from './accounts.module';
import { CalendarModule } from './calendar.module';
import { CategoriesModule } from './categories.module';
import { DebtsModule } from './debts.module';
import { IncomeSourcesModule } from './income-sources.module';
import { SupabaseModule } from './supabase.module';
import { TransactionsModule } from './transactions.module';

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
  providers: [ImportsService, ImportsRepository],
  exports: [ImportsService, ImportsRepository],
})
export class ImportsModule {}
