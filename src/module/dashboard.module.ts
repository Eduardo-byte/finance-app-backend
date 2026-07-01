import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiModule } from './ai.module';
import { DashboardController } from 'src/controllers/dashboard.controller';
import { DashboardService } from 'src/services/dashboard.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary.service';

@Module({
  imports: [SupabaseModule, AuthModule, AiModule],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardSummaryService],
})
export class DashboardModule {}
