import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AnalyticsQueryDto } from 'src/models/analytics.dto';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import type { AnalyticsV2Result } from 'src/utils/analytics/analytics-v2.util';

@UseGuards(AuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get()
  async getAnalytics(
    @Query() query: AnalyticsQueryDto,
  ): Promise<AnalyticsV2Result> {
    return this.analyticsService.getAnalytics(
      query?.month,
      query?.year,
      query?.filter,
      query?.cycle_mode,
    );
  }
}
