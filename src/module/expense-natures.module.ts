import { Module } from '@nestjs/common';
import { ExpenseNaturesController } from 'src/controllers/expense-natures.controller';
import { ExpenseNaturesService } from 'src/services/expense-natures.service';
import { ExpenseNaturesRepository } from 'src/repositories/expense-natures.repository';
import { SupabaseModule } from './supabase.module';

@Module({
  imports: [SupabaseModule],
  controllers: [ExpenseNaturesController],
  providers: [ExpenseNaturesService, ExpenseNaturesRepository],
  exports: [ExpenseNaturesService, ExpenseNaturesRepository],
})
export class ExpenseNaturesModule {}
