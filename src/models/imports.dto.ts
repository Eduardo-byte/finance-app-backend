import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  VALID_STATEMENT_FILE_FORMATS,
  VALID_STATEMENT_INSTITUTIONS,
} from 'src/utils/statement-parsers';

export const IMPORT_INSTITUTION_OPTIONS = [
  'auto',
  ...Array.from(VALID_STATEMENT_INSTITUTIONS),
] as const;

export const IMPORT_SUGGESTED_TYPES = [
  'expense',
  'income',
  'refund',
  'transfer',
  'debt_payment',
] as const;

export const IMPORT_EDITABLE_ROW_STATUSES = [
  'ready',
  'review_required',
  'duplicate',
  'skipped',
] as const;

export const IMPORT_SCOPES = ['private', 'shared', 'household'] as const;

export class ListImportsQueryDto {
  @IsOptional()
  @IsString()
  account_id?: string;
}

export class ParseStatementImportDto {
  @IsString()
  @IsNotEmpty({ message: 'account_id is required.' })
  account_id!: string;

  @IsOptional()
  @IsString()
  file_name?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_STATEMENT_FILE_FORMATS), {
    message: 'Invalid file_format. Expected csv or pdf.',
  })
  file_format?: string;

  @IsOptional()
  @IsIn(IMPORT_INSTITUTION_OPTIONS, {
    message:
      'Invalid institution. Expected auto, hsbc, chase, revolut, or generic_csv.',
  })
  institution?: string;

  @IsOptional()
  @IsString()
  file_content_base64?: string;

  @IsOptional()
  @IsString()
  csv_text?: string;
}

export class UpdateImportRowDto {
  @IsOptional()
  @IsString()
  merchant_normalized?: string | null;

  @IsOptional()
  @IsIn(IMPORT_SUGGESTED_TYPES, {
    message:
      'Invalid suggested_type. Expected expense, income, refund, transfer, or debt_payment.',
  })
  suggested_type?: string;

  @IsOptional()
  @IsString()
  suggested_category_id?: string | null;

  @IsOptional()
  @IsString()
  suggested_transfer_account_id?: string | null;

  @IsOptional()
  @IsString()
  suggested_debt_id?: string | null;

  @IsOptional()
  @IsIn(IMPORT_EDITABLE_ROW_STATUSES, {
    message:
      'Invalid row_status. Expected ready, review_required, duplicate, or skipped.',
  })
  row_status?: string;
}

export class ConfirmImportDto {
  @IsOptional()
  @IsBoolean()
  include_review_required?: boolean;

  @IsOptional()
  @IsBoolean()
  skip_review_required?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  row_ids?: string[];

  @IsOptional()
  @IsIn(IMPORT_SCOPES, {
    message: 'Invalid default_scope. Expected private, shared, or household.',
  })
  default_scope?: string;
}
