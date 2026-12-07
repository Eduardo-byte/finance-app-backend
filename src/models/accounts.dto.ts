import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export const ACCOUNT_PURPOSES = [
  'spending',
  'savings',
  'emergency_fund',
  'credit_card',
  'investment',
] as const;

export const ACCOUNT_INSTITUTIONS = [
  'hsbc',
  'chase',
  'revolut',
  'lloyds',
  'monzo',
  'other',
] as const;

export class CreateAccountDto {
  @IsString()
  @IsNotEmpty({ message: 'Account name is required.' })
  name!: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'balance must be a valid number.' })
  balance?: number;

  @IsOptional()
  @IsBoolean()
  is_joint?: boolean;

  @IsOptional()
  @IsBoolean()
  included_in_safe_to_spend?: boolean;

  @IsOptional()
  @IsIn(ACCOUNT_PURPOSES, {
    message:
      'Invalid account_purpose. Expected spending, savings, emergency_fund, credit_card, or investment.',
  })
  account_purpose?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'credit_limit_minor must be a non-negative integer.' })
  @Min(0, { message: 'credit_limit_minor must be a non-negative integer.' })
  credit_limit_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'overdraft_limit_minor must be a non-negative integer.' })
  @Min(0, { message: 'overdraft_limit_minor must be a non-negative integer.' })
  overdraft_limit_minor?: number;

  @IsOptional()
  @IsIn(ACCOUNT_INSTITUTIONS, {
    message:
      'Invalid institution. Expected hsbc, chase, revolut, lloyds, monzo, or other.',
  })
  institution?: string | null;
}

export class UpdateAccountDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Account name cannot be empty.' })
  name?: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'balance must be a valid number.' })
  balance?: number;

  @IsOptional()
  @IsBoolean()
  is_joint?: boolean;

  @IsOptional()
  @IsBoolean()
  included_in_safe_to_spend?: boolean;

  @IsOptional()
  @IsIn(ACCOUNT_PURPOSES, {
    message:
      'Invalid account_purpose. Expected spending, savings, emergency_fund, credit_card, or investment.',
  })
  account_purpose?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'credit_limit_minor must be a non-negative integer.' })
  @Min(0, { message: 'credit_limit_minor must be a non-negative integer.' })
  credit_limit_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'overdraft_limit_minor must be a non-negative integer.' })
  @Min(0, { message: 'overdraft_limit_minor must be a non-negative integer.' })
  overdraft_limit_minor?: number;

  @IsOptional()
  @IsIn(ACCOUNT_INSTITUTIONS, {
    message:
      'Invalid institution. Expected hsbc, chase, revolut, lloyds, monzo, or other.',
  })
  institution?: string | null;
}

export interface AccountResponseDto {
  id?: string;
  user_id?: string;
  name?: string;
  type?: string;
  balance?: number;
  balance_minor?: number;
  is_joint?: boolean;
  included_in_safe_to_spend?: boolean;
  account_purpose?: string;
  credit_limit_minor?: number;
  overdraft_limit_minor?: number;
  institution?: string | null;
  created_at?: string;
  [key: string]: unknown;
}
