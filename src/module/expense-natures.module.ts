import { Module } from '@nestjs/common';
import { ExpenseNaturesController } from 'src/controllers/expense-natures.controller';
import { ExpenseNaturesService } from 'src/services/expense-natures.service';
import { SupabaseModule } from './supabase.module';

@Module({
  imports: [SupabaseModule],
  controllers: [ExpenseNaturesController],
  providers: [ExpenseNaturesService],
  exports: [ExpenseNaturesService],
})
export class ExpenseNaturesModule {}
