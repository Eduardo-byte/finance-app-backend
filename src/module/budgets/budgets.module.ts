import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { BudgetsController } from 'src/controllers/budgets/budgets.controller';
import { BudgetsMapper } from 'src/mappers/budgets/budgets.mapper';
import { BudgetsService } from 'src/services/budgets/budgets.service';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [BudgetsController],
  providers: [BudgetsService, BudgetsRepository, BudgetsMapper],
  exports: [BudgetsService, BudgetsRepository, BudgetsMapper],
})
export class BudgetsModule {}
