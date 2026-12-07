import { Module } from '@nestjs/common';
import { HealthController } from 'src/controllers/health/health.controller';
import { HealthMapper } from 'src/mappers/health/health.mapper';
import { HealthRepository } from 'src/repositories/health/health.repository';
import { HealthService } from 'src/services/health/health.service';
import { SupabaseModule } from '../supabase/supabase.module';

@Module({
  imports: [SupabaseModule],
  controllers: [HealthController],
  providers: [HealthService, HealthRepository, HealthMapper],
  exports: [HealthService, HealthMapper],
})
export class HealthModule {}
