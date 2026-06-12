import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AnalyticsController } from 'src/controllers/analytics.controller';
import { AnalyticsService } from 'src/services/analytics.service';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
