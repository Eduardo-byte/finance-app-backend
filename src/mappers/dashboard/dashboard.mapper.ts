import { Injectable } from '@nestjs/common';
import {
  DashboardStatsQueryDto,
  DashboardSummaryQueryDto,
} from 'src/models/dashboard.dto';
import { ReportingCycleMode } from 'src/utils/common/payday-cycle.util';
import { DashboardViewMode } from 'src/utils/dashboard/safe-to-spend.util';

export interface NormalizedDashboardSummaryOptions {
  skipAi: boolean;
  view: DashboardViewMode;
  cycle?: ReportingCycleMode;
}

@Injectable()
export class DashboardMapper {
  toStatsSkipAi(query: DashboardStatsQueryDto): boolean {
    return query?.showAiInsights === 'false';
  }

  toSummaryOptions(
    query: DashboardSummaryQueryDto,
  ): NormalizedDashboardSummaryOptions {
    const view =
      (query?.view?.trim().toLowerCase() as DashboardViewMode) || 'personal';
    const cycle = query?.cycle?.trim()
      ? (query.cycle.trim().toLowerCase() as ReportingCycleMode)
      : undefined;

    return {
      // Deterministic instant insights by default; LLM only runs when explicitly requested
      skipAi: query?.showAiInsights !== 'true',
      view,
      cycle,
    };
  }

  toResponse(payload: Record<string, unknown>): Record<string, unknown> {
    return payload;
  }
}
