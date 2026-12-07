import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  MAX_FORECAST_MONTHS,
  MIN_FORECAST_MONTHS,
  VALID_FORECAST_ASSUMPTION_MODES,
  VALID_FORECAST_VIEW_MODES,
} from 'src/utils/forecast/forecast.util';

export class ForecastQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({
    message: `months must be an integer between ${MIN_FORECAST_MONTHS} and ${MAX_FORECAST_MONTHS}.`,
  })
  @Min(MIN_FORECAST_MONTHS, {
    message: `months must be an integer between ${MIN_FORECAST_MONTHS} and ${MAX_FORECAST_MONTHS}.`,
  })
  @Max(MAX_FORECAST_MONTHS, {
    message: `months must be an integer between ${MIN_FORECAST_MONTHS} and ${MAX_FORECAST_MONTHS}.`,
  })
  months?: number;

  @IsOptional()
  @IsIn(Array.from(VALID_FORECAST_VIEW_MODES), {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_FORECAST_ASSUMPTION_MODES), {
    message: 'Invalid mode. Expected optimistic, expected, or conservative.',
  })
  mode?: string;

  @IsOptional()
  @IsString()
  start_date?: string;

  @IsOptional()
  @IsString()
  include_daily?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  daily_days?: number;
}
