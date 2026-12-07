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

export const BUDGET_EXPENSE_KINDS = ['fixed', 'variable'] as const;

export class BudgetsQueryDto {
  @IsOptional()
  @IsString()
  month?: string;

  @IsOptional()
  @IsString()
  year?: string;
}

export class CreateBudgetDto {
  @IsString()
  @IsNotEmpty({ message: 'category_id is required.' })
  category_id!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'amount must be a non-negative number.' })
  @Min(0, { message: 'amount must be a non-negative number.' })
  amount!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'month must be an integer between 1 and 12.' })
  @Min(1, { message: 'month must be an integer between 1 and 12.' })
  @Max(12, { message: 'month must be an integer between 1 and 12.' })
  month?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'year must be a valid four-digit year.' })
  @Min(2000)
  @Max(2100)
  year?: number;

  @IsOptional()
  @IsBoolean({ message: 'is_shared must be a boolean.' })
  is_shared?: boolean;

  @IsOptional()
  @IsIn(BUDGET_EXPENSE_KINDS, {
    message: 'Invalid expense_kind. Expected fixed or variable.',
  })
  expense_kind?: string;
}

export class UpdateBudgetDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'amount must be a non-negative number.' })
  @Min(0, { message: 'amount must be a non-negative number.' })
  amount?: number;

  @IsOptional()
  @IsBoolean({ message: 'is_shared must be a boolean.' })
  is_shared?: boolean;

  @IsOptional()
  @IsIn(BUDGET_EXPENSE_KINDS, {
    message: 'Invalid expense_kind. Expected fixed or variable.',
  })
  expense_kind?: string;
}

export class DeleteBudgetDto {
  @IsOptional()
  @IsString()
  id?: string;
}

export interface BudgetResponseDto {
  id?: string;
  user_id?: string;
  category_id?: string;
  amount?: number;
  month?: number;
  year?: number;
  is_shared?: boolean;
  expense_kind?: string;
  created_at?: string;
  [key: string]: unknown;
}
