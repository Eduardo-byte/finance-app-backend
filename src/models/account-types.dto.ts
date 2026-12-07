import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateAccountTypeDto {
  @IsString()
  @IsNotEmpty({ message: 'Account type name is required.' })
  name!: string;
}

export class UpdateAccountTypeDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Account type name cannot be empty.' })
  name?: string;
}

export interface AccountTypeResponseDto {
  id?: string;
  user_id?: string;
  name?: string;
  created_at?: string;
  [key: string]: unknown;
}
