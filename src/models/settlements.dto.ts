import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateSettlementDto {
  @IsOptional()
  @IsString()
  from_user_id?: string | null;

  @IsOptional()
  @IsString()
  to_user_id?: string | null;

  @IsOptional()
  @IsString()
  from_account_id?: string | null;

  @IsOptional()
  @IsString()
  to_account_id?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'amount must be a positive number.' })
  @Min(0.01, { message: 'amount must be at least £0.01.' })
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'amount_minor must be a positive integer.' })
  @Min(1, { message: 'amount_minor must be a positive integer.' })
  amount_minor?: number;

  @IsOptional()
  @IsString()
  settled_at?: string | null;

  @IsOptional()
  @IsString()
  note?: string | null;
}
