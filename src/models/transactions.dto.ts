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
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  VALID_PLANNED_EVENT_SCOPES,
  VALID_PLANNED_EVENT_TYPES,
  VALID_RECURRING_FREQUENCIES,
} from 'src/utils/calendar/calendar-materialization.util';

export const TRANSACTION_TYPES = [
  'expense',
  'income',
  'transfer',
  'refund',
] as const;

export const RECURRING_TYPES = ['expense', 'income'] as const;

export const ALLOCATION_MODES = [
  'mine',
  'equal_split',
  'partner',
  'custom',
] as const;

export const RESPONSIBILITY_TYPES = [
  'personal',
  'agreed_responsibility',
  'reimbursable_split',
] as const;

export const TRANSACTION_STATUSES = ['pending', 'posted'] as const;

export class AllocationInputDto {
  @IsString()
  @IsNotEmpty()
  user_id!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amount_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  percentage?: number;
}

export class TransactionsQueryDto {
  @IsOptional()
  @IsString()
  month?: string;

  @IsOptional()
  @IsString()
  year?: string;
}

export class CreateTransactionDto {
  @IsString()
  @IsNotEmpty({ message: 'account_id is required.' })
  account_id!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'amount must be a valid positive number.' })
  @Min(0.01, { message: 'amount must be at least £0.01.' })
  amount!: number;

  @IsOptional()
  @IsIn(TRANSACTION_TYPES, {
    message: 'Invalid type. Expected expense, income, transfer, or refund.',
  })
  type?: string;

  @IsOptional()
  @IsString()
  category_id?: string | null;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  note?: string | null;

  @IsOptional()
  @IsString()
  expense_nature?: string | null;

  @IsOptional()
  @IsBoolean()
  is_hidden?: boolean;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_SCOPES))
  scope?: string;

  @IsOptional()
  @IsString()
  paid_by_id?: string | null;

  @IsOptional()
  @IsIn(ALLOCATION_MODES)
  allocation_mode?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationInputDto)
  allocations?: AllocationInputDto[];

  @IsOptional()
  @IsString()
  transfer_to_account_id?: string | null;

  @IsOptional()
  @IsString()
  linked_recurring_id?: string | null;

  @IsOptional()
  @IsIn(RESPONSIBILITY_TYPES, {
    message:
      'Invalid responsibility_type. Expected personal, agreed_responsibility, or reimbursable_split.',
  })
  responsibility_type?: string;

  @IsOptional()
  @IsIn(TRANSACTION_STATUSES, {
    message: 'Invalid status. Expected pending or posted.',
  })
  status?: string;

  @IsOptional()
  @IsString()
  merchant_normalized?: string | null;

  @IsOptional()
  @IsString()
  import_fingerprint?: string | null;
}

export class UpdateTransactionDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  account_id?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'amount must be a valid positive number.' })
  @Min(0.01, { message: 'amount must be at least £0.01.' })
  amount?: number;

  @IsOptional()
  @IsIn(TRANSACTION_TYPES, {
    message: 'Invalid type. Expected expense, income, transfer, or refund.',
  })
  type?: string;

  @IsOptional()
  @IsString()
  category_id?: string | null;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  note?: string | null;

  @IsOptional()
  @IsString()
  expense_nature?: string | null;

  @IsOptional()
  @IsBoolean()
  is_hidden?: boolean;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_SCOPES))
  scope?: string;

  @IsOptional()
  @IsString()
  paid_by_id?: string | null;

  @IsOptional()
  @IsIn(ALLOCATION_MODES)
  allocation_mode?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationInputDto)
  allocations?: AllocationInputDto[];

  @IsOptional()
  @IsString()
  transfer_to_account_id?: string | null;

  @IsOptional()
  @IsString()
  linked_recurring_id?: string | null;

  @IsOptional()
  @IsIn(RESPONSIBILITY_TYPES, {
    message:
      'Invalid responsibility_type. Expected personal, agreed_responsibility, or reimbursable_split.',
  })
  responsibility_type?: string;

  @IsOptional()
  @IsIn(TRANSACTION_STATUSES, {
    message: 'Invalid status. Expected pending or posted.',
  })
  status?: string;

  @IsOptional()
  @IsString()
  merchant_normalized?: string | null;

  @IsOptional()
  @IsString()
  import_fingerprint?: string | null;
}

export class CreateRecurringDto {
  @IsOptional()
  @IsString()
  account_id?: string | null;

  @IsOptional()
  @IsString()
  category_id?: string | null;

  @Type(() => Number)
  @IsNumber({}, { message: 'Recurring bill amount must be a positive number.' })
  @Min(0.01, { message: 'Recurring bill amount must be a positive number.' })
  amount!: number;

  @IsOptional()
  @IsIn(RECURRING_TYPES, {
    message: 'Invalid recurring type. Expected expense or income.',
  })
  type?: string;

  @IsOptional()
  @IsString()
  expense_nature?: string | null;

  @IsOptional()
  @IsString()
  note?: string | null;

  @IsOptional()
  @IsIn(Array.from(VALID_RECURRING_FREQUENCIES), {
    message:
      'Invalid frequency. Expected daily, weekly, biweekly, monthly, or yearly.',
  })
  frequency?: string;

  @IsOptional()
  @IsString()
  next_run_date?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @IsOptional()
  @IsBoolean()
  is_shared?: boolean;

  @IsOptional()
  @IsIn(RESPONSIBILITY_TYPES, {
    message:
      'Invalid responsibility_type. Expected personal, agreed_responsibility, or reimbursable_split.',
  })
  responsibility_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_TYPES), {
    message: 'Invalid event_type for recurring bill.',
  })
  event_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_SCOPES))
  scope?: string;
}

export class UpdateRecurringDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  account_id?: string | null;

  @IsOptional()
  @IsString()
  category_id?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Recurring bill amount must be a positive number.' })
  @Min(0.01, { message: 'Recurring bill amount must be a positive number.' })
  amount?: number;

  @IsOptional()
  @IsIn(RECURRING_TYPES, {
    message: 'Invalid recurring type. Expected expense or income.',
  })
  type?: string;

  @IsOptional()
  @IsString()
  expense_nature?: string | null;

  @IsOptional()
  @IsString()
  note?: string | null;

  @IsOptional()
  @IsIn(Array.from(VALID_RECURRING_FREQUENCIES), {
    message:
      'Invalid frequency. Expected daily, weekly, biweekly, monthly, or yearly.',
  })
  frequency?: string;

  @IsOptional()
  @IsString()
  next_run_date?: string;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @IsOptional()
  @IsBoolean()
  is_shared?: boolean;

  @IsOptional()
  @IsIn(RESPONSIBILITY_TYPES, {
    message:
      'Invalid responsibility_type. Expected personal, agreed_responsibility, or reimbursable_split.',
  })
  responsibility_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_TYPES), {
    message: 'Invalid event_type for recurring bill.',
  })
  event_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_SCOPES))
  scope?: string;
}

export class PayRecurringDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsString()
  account_id?: string;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsIn(RESPONSIBILITY_TYPES)
  responsibility_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_SCOPES))
  scope?: string;

  @IsOptional()
  @IsIn(ALLOCATION_MODES)
  allocation_mode?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationInputDto)
  allocations?: AllocationInputDto[];

  @IsOptional()
  @IsString()
  paid_by_id?: string | null;
}

export interface TransactionResponseDto {
  id?: string;
  [key: string]: unknown;
}
