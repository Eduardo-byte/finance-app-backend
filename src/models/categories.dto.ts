import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export const CATEGORY_TYPES = ['income', 'expense'] as const;

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty({ message: 'Category name is required.' })
  name!: string;

  @IsOptional()
  @IsIn(CATEGORY_TYPES, {
    message: 'Invalid category type. Expected income or expense.',
  })
  type?: string;

  @IsOptional()
  @IsString()
  icon?: string | null;

  @IsOptional()
  @IsString()
  color?: string | null;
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
  type?: string;

  @IsOptional()
  @IsString()
  icon?: string | null;

  @IsOptional()
  @IsString()
  color?: string | null;
}

export interface CategoryResponseDto {
  id?: string;
  user_id?: string;
  name?: string;
  type?: string;
  icon?: string | null;
  color?: string | null;
  created_at?: string;
  [key: string]: unknown;
}
