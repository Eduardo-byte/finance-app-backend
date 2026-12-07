import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  FinancialAlertSeverity,
  FinancialAlertType,
  VALID_ALERTS_VIEW_MODES,
} from 'src/utils/alerts/alerts-evaluator.util';

export class AlertsQueryDto {
  @IsOptional()
  @IsIn(Array.from(VALID_ALERTS_VIEW_MODES), {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;

  @IsOptional()
  @IsString()
  include_dismissed?: string;

  @IsOptional()
  @IsString()
  refresh?: string;
}

export class UpdateAlertPreferencesDto {
  @IsOptional()
  @IsArray({
    message: 'promo_expiry_notice_days must be an array of integers (1-365).',
  })
  @ArrayMinSize(1, {
    message: 'Provide at least one promo expiry notice threshold.',
  })
  @ArrayMaxSize(10, {
    message: 'Provide at most 10 promo expiry notice thresholds.',
  })
  @Type(() => Number)
  @IsInt({
    each: true,
    message: 'Each promo expiry notice threshold must be an integer (1-365).',
  })
  @Min(1, {
    each: true,
    message: 'Each promo expiry notice threshold must be at least 1 day.',
  })
  @Max(365, {
    each: true,
    message: 'Each promo expiry notice threshold must be at most 365 days.',
  })
  promo_expiry_notice_days?: number[];

  @IsOptional()
  @Type(() => Number)
  @IsInt({
    message: 'upcoming_bill_notice_days must be an integer between 0 and 60.',
  })
  @Min(0, {
    message: 'upcoming_bill_notice_days must be an integer between 0 and 60.',
  })
  @Max(60, {
    message: 'upcoming_bill_notice_days must be an integer between 0 and 60.',
  })
  upcoming_bill_notice_days?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    {},
    { message: 'low_balance_threshold must be a non-negative number.' },
  )
  @Min(0, { message: 'low_balance_threshold must be a non-negative number.' })
  low_balance_threshold?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({
    message: 'low_balance_threshold_minor must be a non-negative integer.',
  })
  @Min(0, {
    message: 'low_balance_threshold_minor must be a non-negative integer.',
  })
  low_balance_threshold_minor?: number;

  @IsOptional()
  @IsBoolean()
  notify_overdraft_risk?: boolean;

  @IsOptional()
  @IsBoolean()
  notify_loan_completion?: boolean;

  @IsOptional()
  @IsBoolean()
  notify_missed_savings?: boolean;

  @IsOptional()
  @IsBoolean()
  notify_annual_expenses?: boolean;
}

export interface AlertPreferencesResponseDto {
  user_id: string;
  promo_expiry_notice_days: number[];
  upcoming_bill_notice_days: number;
  low_balance_threshold_minor: number;
  low_balance_threshold: number;
  notify_overdraft_risk: boolean;
  notify_loan_completion: boolean;
  notify_missed_savings: boolean;
  notify_annual_expenses: boolean;
  updated_at: string | null;
}

export interface FinancialAlertResponseDto {
  id: string;
  user_id: string;
  alert_type: FinancialAlertType;
  dedupe_key: string;
  severity: FinancialAlertSeverity;
  title: string;
  message: string;
  trigger_date: string;
  metadata_json: Record<string, unknown>;
  is_dismissed: boolean;
  created_at: string;
}

export interface AlertsListResponseDto {
  view: 'personal' | 'household';
  evaluatedAt: string;
  preferences: AlertPreferencesResponseDto;
  counts: {
    total: number;
    active: number;
    dismissed: number;
    actionNeeded: number;
    notice: number;
    info: number;
  };
  alerts: FinancialAlertResponseDto[];
}
