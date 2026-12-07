import { IsIn, IsOptional, IsString } from 'class-validator';
import { VALID_REPORTING_CYCLE_MODES } from 'src/utils/common/payday-cycle.util';
import { VALID_DASHBOARD_VIEW_MODES } from 'src/utils/dashboard/safe-to-spend.util';

export class DashboardStatsQueryDto {
  @IsOptional()
  @IsString()
  showAiInsights?: string;
}

export class DashboardSummaryQueryDto {
  @IsOptional()
  @IsString()
  showAiInsights?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_DASHBOARD_VIEW_MODES), {
    message: 'Invalid view parameter. Expected personal or household.',
  })
  view?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_REPORTING_CYCLE_MODES), {
    message: 'Invalid cycle parameter. Expected payday or calendar.',
  })
  cycle?: string;
}
