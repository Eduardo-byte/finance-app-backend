import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AnalyticsService } from 'src/services/analytics.service';

@UseGuards(AuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get()
  async getAnalytics(
    @Query('month') month?: string,
    @Query('year') year?: string,
    @Query('filter') filter?: 'my_share' | 'household' | 'combined',
  ) {
    return this.analyticsService.getAnalytics(month, year, filter);
  }
}
