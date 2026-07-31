import { Controller, Get, UseGuards, Query } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { DashboardService } from 'src/services/dashboard.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary.service';

@UseGuards(AuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly dashboardSummaryService: DashboardSummaryService,
  ) {
    // Initialized
  }

  @Get('stats')
  async getDashboardStats(
    @Query('showAiInsights') showAiInsights?: string,
  ): Promise<Record<string, unknown>> {
    const skipAi = showAiInsights === 'false';
    return (await this.dashboardService.getDashboardStats(skipAi)) as Record<
      string,
      unknown
    >;
  }

  @Get('summary')
  async getDashboardSummary(
    @Query('showAiInsights') showAiInsights?: string,
  ): Promise<Record<string, unknown>> {
    const skipAi = showAiInsights === 'false';
    return (await this.dashboardSummaryService.getDashboardSummary(
      skipAi,
    )) as Record<string, unknown>;
  }
}
