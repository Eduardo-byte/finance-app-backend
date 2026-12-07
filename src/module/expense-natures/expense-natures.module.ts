import { Module } from '@nestjs/common';
import { ExpenseNaturesController } from 'src/controllers/expense-natures/expense-natures.controller';
import { ExpenseNaturesMapper } from 'src/mappers/expense-natures/expense-natures.mapper';
import { ExpenseNaturesService } from 'src/services/expense-natures/expense-natures.service';
import { ExpenseNaturesRepository } from 'src/repositories/expense-natures/expense-natures.repository';
import { SupabaseModule } from '../supabase/supabase.module';

@Module({
  imports: [SupabaseModule],
  controllers: [ExpenseNaturesController],
  providers: [
    ExpenseNaturesService,
    ExpenseNaturesRepository,
    ExpenseNaturesMapper,
  ],
  exports: [
    ExpenseNaturesService,
    ExpenseNaturesRepository,
    ExpenseNaturesMapper,
  ],
})
export class ExpenseNaturesModule {}
