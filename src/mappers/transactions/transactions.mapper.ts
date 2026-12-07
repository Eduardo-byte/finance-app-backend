import { Injectable } from '@nestjs/common';
import { TransactionResponseDto } from 'src/models/transactions.dto';

const ALLOWED_TRANSACTION_WRITE_KEYS = [
  'account_id',
  'category_id',
  'amount',
  'type',
  'date',
  'note',
  'expense_nature',
  'is_hidden',
  'scope',
  'paid_by_id',
  'transfer_to_account_id',
  'linked_recurring_id',
  'responsibility_type',
  'status',
  'merchant_normalized',
  'import_fingerprint',
] as const;

const ALLOWED_RECURRING_WRITE_KEYS = [
  'account_id',
  'category_id',
  'amount',
  'type',
  'expense_nature',
  'note',
  'frequency',
  'next_run_date',
  'is_active',
  'is_shared',
  'responsibility_type',
  'event_type',
  'scope',
] as const;

@Injectable()
export class TransactionsMapper {
  toResponse(row: Record<string, unknown>): TransactionResponseDto {
    return { ...row };
  }

  toListResponse(rows: Record<string, unknown>[]): TransactionResponseDto[] {
    return rows.map((row) => this.toResponse(row));
  }

  toPersistencePayload(
    body: Record<string, unknown>,
    stripOwnershipFields = false,
  ): Record<string, unknown> {
    const cleaned: Record<string, unknown> = {};
    for (const key of ALLOWED_TRANSACTION_WRITE_KEYS) {
      if (body[key] !== undefined) {
        cleaned[key] = body[key];
      }
    }
    if (!stripOwnershipFields) {
      if (body.user_id !== undefined) cleaned.user_id = body.user_id;
      if (body.created_by_id !== undefined) {
        cleaned.created_by_id = body.created_by_id;
      }
    }
    return cleaned;
  }

  toRecurringResponse(row: Record<string, unknown>): Record<string, unknown> {
    return { ...row };
  }

  toRecurringListResponse(
    rows: Record<string, unknown>[],
  ): Record<string, unknown>[] {
    return rows.map((row) => this.toRecurringResponse(row));
  }

  toRecurringPersistence(
    body: Record<string, unknown>,
  ): Record<string, unknown> {
    const cleaned: Record<string, unknown> = {};
    for (const key of ALLOWED_RECURRING_WRITE_KEYS) {
      if (body[key] !== undefined) {
        cleaned[key] = body[key];
      }
    }
    return cleaned;
  }
}
