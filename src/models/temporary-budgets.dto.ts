import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  VALID_TEMPORARY_BUDGET_ITEM_KINDS,
  VALID_TEMPORARY_BUDGET_STATUSES,
} from 'src/utils/budgets/temporary-budget.util';

export class TemporaryBudgetItemDto {
  @IsOptional()
  @IsString()
  category_id?: string | null;

  @IsString()
  @IsNotEmpty({ message: 'Item label is required.' })
  label!: string;

  @IsOptional()
  @IsIn(Array.from(VALID_TEMPORARY_BUDGET_ITEM_KINDS), {
    message:
      'Invalid item_kind. Expected override_expense, holiday_expense, or travel_fixed_bill.',
  })
  item_kind?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  planned_amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  planned_amount_minor?: number;

  @IsOptional()
  @IsString()
  planned_date?: string | null;

  @IsOptional()
  @IsBoolean()
  replaces_standard_category?: boolean;
}

export class CreateTemporaryBudgetDto {
  @IsString()
  @IsNotEmpty({ message: 'Plan name is required.' })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: 'cycle_start is required.' })
  cycle_start!: string;

  @IsString()
  @IsNotEmpty({ message: 'cycle_end is required.' })
  cycle_end!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  safety_buffer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  safety_buffer_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  savings_contribution?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  savings_contribution_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  expected_income_override?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expected_income_override_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fixed_commitments_override?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  fixed_commitments_override_minor?: number | null;

  @IsOptional()
  @IsBoolean()
  is_shared?: boolean;

  @IsOptional()
  @IsIn(Array.from(VALID_TEMPORARY_BUDGET_STATUSES), {
    message: 'Invalid status. Expected draft, active, or archived.',
  })
  status?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemporaryBudgetItemDto)
  items?: TemporaryBudgetItemDto[];
}

export class UpdateTemporaryBudgetDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Plan name cannot be empty.' })
  name?: string;

  @IsOptional()
  @IsString()
  cycle_start?: string;

  @IsOptional()
  @IsString()
  cycle_end?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  safety_buffer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  safety_buffer_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  savings_contribution?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  savings_contribution_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  expected_income_override?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expected_income_override_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fixed_commitments_override?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  fixed_commitments_override_minor?: number | null;

  @IsOptional()
  @IsBoolean()
  is_shared?: boolean;

  @IsOptional()
  @IsIn(Array.from(VALID_TEMPORARY_BUDGET_STATUSES), {
    message: 'Invalid status. Expected draft, active, or archived.',
  })
  status?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemporaryBudgetItemDto)
  items?: TemporaryBudgetItemDto[];
}
