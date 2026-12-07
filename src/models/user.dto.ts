import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export const PAYDAY_WEEKEND_ADJUSTMENTS = [
  'none',
  'previous_working_day',
  'next_working_day',
] as const;

export const REPORTING_CYCLE_MODES = ['payday', 'calendar'] as const;

export class UserDto {
  id?: bigint;
  createdAt?: Date;
  name!: string;
  email!: string;
}

export class UpdateUserProfileDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'payday_day must be an integer between 1 and 31.' })
  @Min(1, { message: 'payday_day must be an integer between 1 and 31.' })
  @Max(31, { message: 'payday_day must be an integer between 1 and 31.' })
  payday_day?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    {},
    { message: 'minimum_safe_buffer must be a non-negative number.' },
  )
  @Min(0, { message: 'minimum_safe_buffer must be a non-negative number.' })
  minimum_safe_buffer?: number;

  @IsOptional()
  @IsIn(PAYDAY_WEEKEND_ADJUSTMENTS, {
    message:
      'Invalid payday_weekend_adjustment. Expected none, previous_working_day, or next_working_day.',
  })
  payday_weekend_adjustment?: string;

  @IsOptional()
  @IsIn(REPORTING_CYCLE_MODES, {
    message: 'Invalid reporting_cycle_mode. Expected payday or calendar.',
  })
  reporting_cycle_mode?: string;

  @IsOptional()
  @IsString()
  first_name?: string | null;

  @IsOptional()
  @IsString()
  last_name?: string | null;
}

export interface UserProfileResponseDto {
  id?: string;
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  payday_day?: number | null;
  minimum_safe_buffer?: number | null;
  payday_weekend_adjustment?: string | null;
  reporting_cycle_mode?: string | null;
  created_at?: string;
  [key: string]: unknown;
}
