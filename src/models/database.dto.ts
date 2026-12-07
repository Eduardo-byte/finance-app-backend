import { Type } from 'class-transformer';
import {
  Allow,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export const DATABASE_QUERY_METHODS = ['GET', 'POST', 'PUT', 'DELETE'] as const;

export class DatabaseOrderDto {
  @IsString()
  @IsNotEmpty()
  column!: string;

  @IsOptional()
  @IsBoolean()
  ascending?: boolean;
}

export class DatabaseQueryDto {
  @IsString()
  @IsNotEmpty({ message: 'table is required.' })
  table!: string;

  @IsIn(DATABASE_QUERY_METHODS, {
    message: 'method must be one of GET, POST, PUT, or DELETE.',
  })
  method!: 'GET' | 'POST' | 'PUT' | 'DELETE';

  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown> | null;

  @IsOptional()
  @Allow()
  data?: unknown;

  @IsOptional()
  @IsString()
  select?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => DatabaseOrderDto)
  order?: DatabaseOrderDto | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit must be a non-negative integer.' })
  @Min(0, { message: 'limit must be a non-negative integer.' })
  limit?: number | null;
}
