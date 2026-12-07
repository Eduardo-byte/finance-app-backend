import { Injectable } from '@nestjs/common';
import {
  AccountResponseDto,
  CreateAccountDto,
  UpdateAccountDto,
} from 'src/models/accounts.dto';

@Injectable()
export class AccountsMapper {
  toResponse(row: Record<string, unknown>): AccountResponseDto {
    return { ...row };
  }

  toListResponse(rows: Record<string, unknown>[]): AccountResponseDto[] {
    return rows.map((row) => this.toResponse(row));
  }

  toCreatePersistence(
    dto: CreateAccountDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  toUpdatePersistence(
    dto: UpdateAccountDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  private pickAllowedColumns(
    dto: CreateAccountDto | UpdateAccountDto | Record<string, unknown>,
  ): Record<string, unknown> {
    const source = dto as Record<string, unknown>;
    const payload: Record<string, unknown> = {};

    const allowedKeys = [
      'name',
      'type',
      'balance',
      'is_joint',
      'included_in_safe_to_spend',
      'account_purpose',
      'credit_limit_minor',
      'overdraft_limit_minor',
      'institution',
    ] as const;

    for (const key of allowedKeys) {
      if (source[key] !== undefined) {
        payload[key] = source[key];
      }
    }

    return payload;
  }
}
