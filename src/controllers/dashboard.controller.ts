import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { DashboardService } from 'src/services/dashboard.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary.service';
import {
  ReportingCycleMode,
  VALID_REPORTING_CYCLE_MODES,
} from 'src/utils/payday-cycle.util';
import {
  DashboardViewMode,
  VALID_DASHBOARD_VIEW_MODES,
} from 'src/utils/safe-to-spend.util';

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
    @Query('view') view?: string,
    @Query('cycle') cycle?: string,
  ): Promise<Record<string, unknown>> {
    let viewMode: DashboardViewMode = 'personal';
    if (view !== undefined && view.trim() !== '') {
      const normalizedView = view.trim().toLowerCase();
      if (!VALID_DASHBOARD_VIEW_MODES.has(normalizedView)) {
        throw new BadRequestException(
          'Invalid view parameter. Expected personal or household.',
        );
      }
      viewMode = normalizedView as DashboardViewMode;
    }

    let cycleMode: ReportingCycleMode | undefined;
    if (cycle !== undefined && cycle.trim() !== '') {
      const normalizedCycle = cycle.trim().toLowerCase();
      if (!VALID_REPORTING_CYCLE_MODES.has(normalizedCycle)) {
        throw new BadRequestException(
          'Invalid cycle parameter. Expected payday or calendar.',
        );
      }
      cycleMode = normalizedCycle as ReportingCycleMode;
    }

    // Deterministic instant insights by default; LLM only runs when explicitly requested
    const skipAi = showAiInsights !== 'true';
    return (await this.dashboardSummaryService.getDashboardSummary(skipAi, {
      view: viewMode,
      cycle: cycleMode,
    })) as Record<string, unknown>;
  }
}
