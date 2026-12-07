import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  VALID_INCOME_FREQUENCIES,
  VALID_PAYDAY_WEEKEND_ADJUSTMENTS,
  VALID_REPORTING_CYCLE_MODES,
} from 'src/utils/common/payday-cycle.util';

export class IncomeSourcesQueryDto {
  @IsOptional()
  @IsString()
  includeHousehold?: string;
}

export class CyclePreviewQueryDto {
  @IsOptional()
  @IsIn(Array.from(VALID_REPORTING_CYCLE_MODES), {
    message: 'Invalid mode. Expected payday or calendar.',
  })
  mode?: string;

  @IsOptional()
  @IsString()
  date?: string;
}

export class CreateIncomeSourceDto {
  @IsString()
  @IsNotEmpty({ message: 'Income source name is required.' })
  name!: string;

  @IsOptional()
  @IsString()
  account_id?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  expected_amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expected_amount_minor?: number;

  @IsOptional()
  @IsIn(Array.from(VALID_INCOME_FREQUENCIES), {
    message:
      'Invalid frequency. Expected weekly, biweekly, monthly, or yearly.',
  })
  frequency?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'payday_day must be an integer between 1 and 31.' })
  @Min(1, { message: 'payday_day must be an integer between 1 and 31.' })
  @Max(31, { message: 'payday_day must be an integer between 1 and 31.' })
  payday_day?: number;

  @IsOptional()
  @IsIn(Array.from(VALID_PAYDAY_WEEKEND_ADJUSTMENTS), {
    message:
      'Invalid weekend_adjustment. Expected none, previous_working_day, or next_working_day.',
  })
  weekend_adjustment?: string;

  @IsOptional()
  @IsString()
  next_expected_date?: string | null;

  @IsOptional()
  @IsBoolean()
  is_primary?: boolean;

  @IsOptional()
  @IsBoolean()
  is_household_visible?: boolean;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateIncomeSourceDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Income source name cannot be empty.' })
  name?: string;

  @IsOptional()
  @IsString()
  account_id?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  expected_amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expected_amount_minor?: number;

  @IsOptional()
  @IsIn(Array.from(VALID_INCOME_FREQUENCIES), {
    message:
      'Invalid frequency. Expected weekly, biweekly, monthly, or yearly.',
  })
  frequency?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'payday_day must be an integer between 1 and 31.' })
  @Min(1, { message: 'payday_day must be an integer between 1 and 31.' })
  @Max(31, { message: 'payday_day must be an integer between 1 and 31.' })
  payday_day?: number;

  @IsOptional()
  @IsIn(Array.from(VALID_PAYDAY_WEEKEND_ADJUSTMENTS), {
    message:
      'Invalid weekend_adjustment. Expected none, previous_working_day, or next_working_day.',
  })
  weekend_adjustment?: string;

  @IsOptional()
  @IsString()
  next_expected_date?: string | null;

  @IsOptional()
  @IsBoolean()
  is_primary?: boolean;

  @IsOptional()
  @IsBoolean()
  is_household_visible?: boolean;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
