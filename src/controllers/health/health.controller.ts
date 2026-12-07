import { Controller, Get } from '@nestjs/common';
import {
  DatabaseHealthResponse,
  HealthService,
  LivenessHealthResponse,
} from 'src/services/health/health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  async checkHealth(): Promise<LivenessHealthResponse> {
    return this.healthService.checkHealth();
  }

  @Get('db')
  async checkDatabaseHealth(): Promise<DatabaseHealthResponse> {
    return this.healthService.checkDatabaseHealth();
  }
}
