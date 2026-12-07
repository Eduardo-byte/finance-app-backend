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
  VALID_SAVING_CONTRIBUTION_REASONS,
  VALID_SAVING_GOAL_TYPES,
} from 'src/utils/savings/savings-resilience.util';

export const SAVINGS_VIEWS = ['personal', 'household'] as const;

export class SavingsResilienceQueryDto {
  @IsOptional()
  @IsIn(SAVINGS_VIEWS, {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;
}

export class CreateSavingGoalDto {
  @IsString()
  @IsNotEmpty({ message: 'Saving goal name is required.' })
  name!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'target_amount must be a non-negative number.' })
  @Min(0, { message: 'target_amount must be a non-negative number.' })
  target_amount!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'current_amount must be a non-negative number.' })
  @Min(0, { message: 'current_amount must be a non-negative number.' })
  current_amount?: number;

  @IsOptional()
  @IsString()
  target_date?: string | null;

  @IsOptional()
  @IsString()
  icon?: string | null;

  @IsOptional()
  @IsString()
  color?: string | null;

  @IsOptional()
  @IsBoolean()
  is_shared?: boolean;

  @IsOptional()
  @IsIn(Array.from(VALID_SAVING_GOAL_TYPES), {
    message: 'Invalid goal_type.',
  })
  goal_type?: string;

  @IsOptional()
  @IsBoolean()
  is_protected?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'priority must be an integer between 1 and 5.' })
  @Min(1, { message: 'priority must be an integer between 1 and 5.' })
  @Max(5, { message: 'priority must be an integer between 1 and 5.' })
  priority?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthly_contribution?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  monthly_contribution_minor?: number;

  @IsOptional()
  @IsString()
  linked_account_id?: string | null;
}

export class UpdateSavingGoalDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Saving goal name cannot be empty.' })
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'target_amount must be a non-negative number.' })
  @Min(0, { message: 'target_amount must be a non-negative number.' })
  target_amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'current_amount must be a non-negative number.' })
  @Min(0, { message: 'current_amount must be a non-negative number.' })
  current_amount?: number;

  @IsOptional()
  @IsString()
  target_date?: string | null;

  @IsOptional()
  @IsString()
  icon?: string | null;

  @IsOptional()
  @IsString()
  color?: string | null;

  @IsOptional()
  @IsBoolean()
  is_shared?: boolean;

  @IsOptional()
  @IsIn(Array.from(VALID_SAVING_GOAL_TYPES), {
    message: 'Invalid goal_type.',
  })
  goal_type?: string;

  @IsOptional()
  @IsBoolean()
  is_protected?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'priority must be an integer between 1 and 5.' })
  @Min(1, { message: 'priority must be an integer between 1 and 5.' })
  @Max(5, { message: 'priority must be an integer between 1 and 5.' })
  priority?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthly_contribution?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  monthly_contribution_minor?: number;

  @IsOptional()
  @IsString()
  linked_account_id?: string | null;
}

export class ContributeSavingDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amount_minor?: number;

  @IsOptional()
  @IsString()
  from_account_id?: string | null;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  note?: string | null;
}

export class WithdrawSavingDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amount_minor?: number;

  @IsOptional()
  @IsString()
  from_account_id?: string | null;

  @IsOptional()
  @IsString()
  to_account_id?: string | null;

  @IsOptional()
  @IsIn(Array.from(VALID_SAVING_CONTRIBUTION_REASONS), {
    message:
      'Invalid reason_kind. Expected goal_transfer, emergency_use, or ordinary_spending_cover.',
  })
  reason_kind?: string;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  note?: string | null;
}
