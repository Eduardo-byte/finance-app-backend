import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AnalyticsController } from 'src/controllers/analytics.controller';
import { AnalyticsService } from 'src/services/analytics.service';
import { TransactionsModule } from './transactions.module';
import { UserModule } from './user.module';

@Module({
  imports: [SupabaseModule, AuthModule, TransactionsModule, UserModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
