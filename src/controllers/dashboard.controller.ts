import { Controller, Get, UseGuards, Query } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { DashboardService } from 'src/services/dashboard.service';

@UseGuards(AuthGuard)
@Controller('dashboard/stats')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {
    // Initialized
  }

  @Get()
  async getDashboardStats(
    @Query('showAiInsights') showAiInsights?: string,
  ): Promise<Record<string, unknown>> {
    const skipAi = showAiInsights === 'false';
    return (await this.dashboardService.getDashboardStats(skipAi)) as Record<
      string,
      unknown
    >;
  }
}
