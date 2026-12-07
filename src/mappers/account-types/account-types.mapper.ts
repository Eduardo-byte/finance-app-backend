import { Injectable } from '@nestjs/common';
import {
  AccountTypeResponseDto,
  CreateAccountTypeDto,
  UpdateAccountTypeDto,
} from 'src/models/account-types.dto';

@Injectable()
export class AccountTypesMapper {
  toResponse(row: Record<string, unknown>): AccountTypeResponseDto {
    return { ...row };
  }

  toListResponse(rows: Record<string, unknown>[]): AccountTypeResponseDto[] {
    return rows.map((row) => this.toResponse(row));
  }

  toCreatePersistence(
    dto: CreateAccountTypeDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  toUpdatePersistence(
    dto: UpdateAccountTypeDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  private pickAllowedColumns(
    dto: CreateAccountTypeDto | UpdateAccountTypeDto | Record<string, unknown>,
  ): Record<string, unknown> {
    const source = dto as Record<string, unknown>;
    const payload: Record<string, unknown> = {};

    if (source.name !== undefined) {
      payload.name =
        typeof source.name === 'string' ? source.name.trim() : source.name;
    }

    return payload;
  }
}
