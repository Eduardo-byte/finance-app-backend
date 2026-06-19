import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { TransactionsController } from 'src/controllers/transactions.controller';
import { TransactionsService } from 'src/services/transactions.service';
import { TransactionsRepository } from 'src/repositories/transactions.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [TransactionsController],
  providers: [TransactionsService, TransactionsRepository],
  exports: [TransactionsService, TransactionsRepository],
})
export class TransactionsModule {}
