import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AnalyticsService } from 'src/services/analytics.service';
import type {
  AnalyticsCycleMode,
  AnalyticsFilterMode,
  AnalyticsV2Result,
} from 'src/utils/analytics-v2.util';

@UseGuards(AuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get()
  async getAnalytics(
    @Query('month') month?: string,
    @Query('year') year?: string,
    @Query('filter') filter?: AnalyticsFilterMode,
    @Query('cycle_mode') cycleMode?: AnalyticsCycleMode,
  ): Promise<AnalyticsV2Result> {
    return this.analyticsService.getAnalytics(month, year, filter, cycleMode);
  }
}
