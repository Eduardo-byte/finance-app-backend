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
import {
  VALID_DEBT_OWNER_SCOPES,
  VALID_DEBT_PAYMENT_KINDS,
  VALID_DEBT_STATUSES,
  VALID_DEBT_TYPES,
  VALID_REPAYMENT_STRUCTURES,
} from 'src/utils/debts/debt-schema.util';

export const DEBT_VIEWS = ['personal', 'household'] as const;

export class DebtsListQueryDto {
  @IsOptional()
  @IsIn(DEBT_VIEWS, {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;

  @IsOptional()
  @IsIn([...Array.from(VALID_DEBT_STATUSES), 'all'], {
    message: 'Invalid status filter.',
  })
  status?: string;
}

export class DebtsSummaryQueryDto {
  @IsOptional()
  @IsIn(DEBT_VIEWS, {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;
}

export class CreateDebtDto {
  @IsOptional()
  @IsString()
  linked_account_id?: string | null;

  @IsString()
  @IsNotEmpty({ message: 'creditor is required.' })
  creditor!: string;

  @IsOptional()
  @IsIn(Array.from(VALID_DEBT_TYPES), { message: 'Invalid debt_type.' })
  debt_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_REPAYMENT_STRUCTURES), {
    message: 'Invalid repayment_structure.',
  })
  repayment_structure?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_DEBT_OWNER_SCOPES), {
    message: 'Invalid owner_scope.',
  })
  owner_scope?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  original_amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  original_amount_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  outstanding_balance?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  outstanding_balance_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  credit_limit?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  credit_limit_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  apr_percent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  apr_bps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  promo_apr_percent?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  promo_apr_bps?: number | null;

  @IsOptional()
  @IsString()
  promo_expiry_date?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  min_monthly_payment?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  min_monthly_payment_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  agreed_monthly_payment?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  agreed_monthly_payment_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  payment_day?: number | null;

  @IsOptional()
  @IsString()
  expected_completion_date?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  early_settlement?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  early_settlement_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  transfer_fee_percent?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  transfer_fee_bps?: number | null;

  @IsOptional()
  @IsIn(Array.from(VALID_DEBT_STATUSES), { message: 'Invalid status.' })
  status?: string;

  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class UpdateDebtDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  linked_account_id?: string | null;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'creditor cannot be empty.' })
  creditor?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_DEBT_TYPES), { message: 'Invalid debt_type.' })
  debt_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_REPAYMENT_STRUCTURES), {
    message: 'Invalid repayment_structure.',
  })
  repayment_structure?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_DEBT_OWNER_SCOPES), {
    message: 'Invalid owner_scope.',
  })
  owner_scope?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  original_amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  original_amount_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  outstanding_balance?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  outstanding_balance_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  credit_limit?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  credit_limit_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  apr_percent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  apr_bps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  promo_apr_percent?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  promo_apr_bps?: number | null;

  @IsOptional()
  @IsString()
  promo_expiry_date?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  min_monthly_payment?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  min_monthly_payment_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  agreed_monthly_payment?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  agreed_monthly_payment_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  payment_day?: number | null;

  @IsOptional()
  @IsString()
  expected_completion_date?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  early_settlement?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  early_settlement_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  transfer_fee_percent?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  transfer_fee_bps?: number | null;

  @IsOptional()
  @IsIn(Array.from(VALID_DEBT_STATUSES), { message: 'Invalid status.' })
  status?: string;

  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class RecordDebtPaymentDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  total_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  principal_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  interest_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  fee_minor?: number;

  @IsOptional()
  @IsIn(Array.from(VALID_DEBT_PAYMENT_KINDS), {
    message: 'Invalid payment_kind.',
  })
  payment_kind?: string;

  @IsOptional()
  @IsString()
  payment_date?: string;

  @IsOptional()
  @IsString()
  from_account_id?: string | null;

  @IsOptional()
  @IsBoolean()
  create_transaction?: boolean;

  @IsOptional()
  @IsString()
  note?: string | null;
}

export class MarkDebtPaidDto {
  @IsOptional()
  @IsString()
  payment_date?: string;

  @IsOptional()
  @IsString()
  note?: string | null;

  @IsOptional()
  @IsBoolean()
  record_final_payment?: boolean;

  @IsOptional()
  @IsString()
  from_account_id?: string | null;
}

export class SimulateBalanceTransferDto {
  @IsOptional()
  @IsString()
  debt_id?: string | null;

  @IsOptional()
  @IsString()
  creditor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  outstanding_balance?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  outstanding_balance_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  current_apr_percent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  current_apr_bps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  current_promo_apr_percent?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  current_promo_apr_bps?: number | null;

  @IsOptional()
  @IsString()
  current_promo_expiry_date?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  current_monthly_payment?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  current_monthly_payment_minor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  transfer_fee_percent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  transfer_fee_bps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  new_promo_apr_percent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  new_promo_apr_bps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  new_promo_months?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  post_promo_apr_percent?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  post_promo_apr_bps?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  planned_monthly_payment?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  planned_monthly_payment_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  available_savings?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  available_savings_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  protected_emergency_savings?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  protected_emergency_savings_minor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  monthly_disposable_income?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  monthly_disposable_income_minor?: number | null;
}
