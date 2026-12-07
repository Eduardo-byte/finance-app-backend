import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateExpenseNatureDto {
  @IsString()
  @IsNotEmpty({ message: 'Expense nature name is required.' })
  name!: string;
}

export class UpdateExpenseNatureDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Expense nature name cannot be empty.' })
  name?: string;
}

export interface ExpenseNatureResponseDto {
  id?: string;
  user_id?: string;
  name?: string;
  created_at?: string;
  [key: string]: unknown;
}
