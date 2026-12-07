import { IsIn, IsOptional, IsString } from 'class-validator';
import {
  VALID_ANALYTICS_CYCLE_MODES,
  VALID_ANALYTICS_FILTERS,
} from 'src/utils/analytics/analytics-v2.util';

export class AnalyticsQueryDto {
  @IsOptional()
  @IsString()
  month?: string;

  @IsOptional()
  @IsString()
  year?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_ANALYTICS_FILTERS), {
    message: 'Invalid filter. Expected my_share, household, or combined.',
  })
  filter?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_ANALYTICS_CYCLE_MODES), {
    message: 'Invalid cycle_mode. Expected calendar or payday.',
  })
  cycle_mode?: string;
}
