import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { BudgetsController } from 'src/controllers/budgets.controller';
import { BudgetsService } from 'src/services/budgets.service';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [BudgetsController],
  providers: [BudgetsService],
})
export class BudgetsModule {}
