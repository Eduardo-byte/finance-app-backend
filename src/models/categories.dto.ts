import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export const CATEGORY_TYPES = ['income', 'expense'] as const;
export const CATEGORY_EXPENSE_KINDS = ['fixed', 'variable'] as const;
export const CATEGORY_PRIORITIES = ['essential', 'discretionary'] as const;

export type CategoryType = (typeof CATEGORY_TYPES)[number];
export type CategoryExpenseKind = (typeof CATEGORY_EXPENSE_KINDS)[number];
export type CategoryPriority = (typeof CATEGORY_PRIORITIES)[number];

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty({ message: 'Category name is required.' })
  name!: string;

  @IsOptional()
  @IsIn(CATEGORY_TYPES, {
    message: 'Invalid category type. Expected income or expense.',
  })
  type?: CategoryType;

  @IsOptional()
  @IsString()
  icon?: string | null;

  @IsOptional()
  @IsIn(CATEGORY_EXPENSE_KINDS, {
    message: 'Invalid default_expense_kind. Expected fixed or variable.',
  })
  default_expense_kind?: CategoryExpenseKind;

  @IsOptional()
  @IsIn(CATEGORY_PRIORITIES, {
    message: 'Invalid default_priority. Expected essential or discretionary.',
  })
  default_priority?: CategoryPriority;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Category name cannot be empty.' })
  name?: string;

  @IsOptional()
  @IsIn(CATEGORY_TYPES, {
    message: 'Invalid category type. Expected income or expense.',
  })
  type?: CategoryType;

  @IsOptional()
  @IsString()
  icon?: string | null;

  @IsOptional()
  @IsIn(CATEGORY_EXPENSE_KINDS, {
    message: 'Invalid default_expense_kind. Expected fixed or variable.',
  })
  default_expense_kind?: CategoryExpenseKind;

  @IsOptional()
  @IsIn(CATEGORY_PRIORITIES, {
    message: 'Invalid default_priority. Expected essential or discretionary.',
  })
  default_priority?: CategoryPriority;
}

export interface CategoryResponseDto {
  id?: string;
  user_id?: string;
  name?: string;
  type?: string;
  icon?: string | null;
  default_expense_kind?: CategoryExpenseKind;
  default_priority?: CategoryPriority;
  created_at?: string;
  [key: string]: unknown;
}
