import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import type { AiTierModelPreferences } from 'src/ai/core/models';

export const PAYDAY_WEEKEND_ADJUSTMENTS = [
  'none',
  'previous_working_day',
  'next_working_day',
] as const;

export const REPORTING_CYCLE_MODES = ['payday', 'calendar'] as const;

export const THEME_MODES = ['light', 'dark'] as const;

export type ThemeMode = (typeof THEME_MODES)[number];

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

  @IsOptional()
  @IsBoolean({ message: 'show_ai_insights must be a boolean.' })
  show_ai_insights?: boolean;

  @IsOptional()
  @IsArray({ message: 'ai_provider_order must be an array of providers.' })
  @IsString({
    each: true,
    message: 'ai_provider_order entries must be strings.',
  })
  ai_provider_order?: string[];

  @IsOptional()
  @IsString({ message: 'selected_ai_model_id must be a non-empty string.' })
  selected_ai_model_id?: string;

  @IsOptional()
  @IsBoolean({ message: 'ai_local_only must be a boolean.' })
  ai_local_only?: boolean;

  @IsOptional()
  @IsObject({
    message:
      'ai_tier_models must be an object mapping provider tiers to model names.',
  })
  ai_tier_models?: Record<string, string | null>;

  @IsOptional()
  @IsIn(THEME_MODES, {
    message: 'Invalid theme_mode. Expected light or dark.',
  })
  theme_mode?: ThemeMode;
}

export interface UserProfileResponseDto {
  id?: string;
  email?: string | null;
  role?: 'super_admin' | 'user';
  first_name?: string | null;
  last_name?: string | null;
  payday_day?: number | null;
  minimum_safe_buffer?: number | null;
  payday_weekend_adjustment?: string | null;
  reporting_cycle_mode?: string | null;
  show_ai_insights?: boolean;
  ai_provider_order?: string[];
  ai_local_only?: boolean;
  ai_tier_models?: AiTierModelPreferences;
  selected_ai_model_id?: string;
  theme_mode?: ThemeMode;
  created_at?: string;
  [key: string]: unknown;
}
