import {
  BadRequestException,
  Controller,
  Get,
  Optional,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { DashboardMapper } from 'src/mappers/dashboard/dashboard.mapper';
import {
  DashboardStatsQueryDto,
  DashboardSummaryQueryDto,
} from 'src/models/dashboard.dto';
import { DashboardService } from 'src/services/dashboard/dashboard.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { VALID_REPORTING_CYCLE_MODES } from 'src/utils/common/payday-cycle.util';
import { VALID_DASHBOARD_VIEW_MODES } from 'src/utils/dashboard/safe-to-spend.util';

@UseGuards(AuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly dashboardSummaryService: DashboardSummaryService,
    @Optional()
    private readonly dashboardMapper: DashboardMapper = new DashboardMapper(),
  ) {
    // Initialized
  }

  @Get('stats')
  async getDashboardStats(
    @Query() query: DashboardStatsQueryDto,
  ): Promise<Record<string, unknown>> {
    const skipAi = this.dashboardMapper.toStatsSkipAi(query ?? {});
    const stats = (await this.dashboardService.getDashboardStats(
      skipAi,
    )) as Record<string, unknown>;
    return this.dashboardMapper.toResponse(stats);
  }

  @Get('summary')
  async getDashboardSummary(
    @Query() query: DashboardSummaryQueryDto,
  ): Promise<Record<string, unknown>> {
    if (query?.view !== undefined && query.view.trim() !== '') {
      if (!VALID_DASHBOARD_VIEW_MODES.has(query.view.trim().toLowerCase())) {
        throw new BadRequestException(
          'Invalid view parameter. Expected personal or household.',
        );
      }
    }

    if (query?.cycle !== undefined && query.cycle.trim() !== '') {
      if (!VALID_REPORTING_CYCLE_MODES.has(query.cycle.trim().toLowerCase())) {
        throw new BadRequestException(
          'Invalid cycle parameter. Expected payday or calendar.',
        );
      }
    }

    const options = this.dashboardMapper.toSummaryOptions(query ?? {});
    const summary = (await this.dashboardSummaryService.getDashboardSummary(
      options.skipAi,
      {
        view: options.view,
        cycle: options.cycle,
      },
    )) as Record<string, unknown>;
    return this.dashboardMapper.toResponse(summary);
  }
}
