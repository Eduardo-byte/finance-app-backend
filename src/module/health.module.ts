import { Module } from '@nestjs/common';
import { HealthController } from 'src/controllers/health.controller';
import { HealthRepository } from 'src/repositories/health.repository';
import { HealthService } from 'src/services/health.service';
import { SupabaseModule } from './supabase.module';

@Module({
  imports: [SupabaseModule],
  controllers: [HealthController],
  providers: [HealthService, HealthRepository],
  exports: [HealthService],
})
export class HealthModule {}
