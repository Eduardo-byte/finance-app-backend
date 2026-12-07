import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { UserModule } from '../user/user.module';
import { TransactionsController } from 'src/controllers/transactions/transactions.controller';
import { TransactionsMapper } from 'src/mappers/transactions/transactions.mapper';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';

@Module({
  imports: [SupabaseModule, AuthModule, UserModule],
  controllers: [TransactionsController],
  providers: [TransactionsService, TransactionsRepository, TransactionsMapper],
  exports: [TransactionsService, TransactionsRepository, TransactionsMapper],
})
export class TransactionsModule {}
