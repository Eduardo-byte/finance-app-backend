import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { DebtsController } from 'src/controllers/debts/debts.controller';
import { DebtsMapper } from 'src/mappers/debts/debts.mapper';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { DebtsService } from 'src/services/debts/debts.service';
import { AccountsModule } from '../accounts/accounts.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [SupabaseModule, AuthModule, AccountsModule, TransactionsModule],
  controllers: [DebtsController],
  providers: [DebtsService, DebtsRepository, DebtsMapper],
  exports: [DebtsService, DebtsRepository, DebtsMapper],
})
export class DebtsModule {}
