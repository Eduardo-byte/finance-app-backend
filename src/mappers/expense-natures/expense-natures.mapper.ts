import { Injectable } from '@nestjs/common';
import {
  CreateExpenseNatureDto,
  ExpenseNatureResponseDto,
  UpdateExpenseNatureDto,
} from 'src/models/expense-natures.dto';

@Injectable()
export class ExpenseNaturesMapper {
  toResponse(row: Record<string, unknown>): ExpenseNatureResponseDto {
    return { ...row };
  }

  toListResponse(rows: Record<string, unknown>[]): ExpenseNatureResponseDto[] {
    return rows.map((row) => this.toResponse(row));
  }

  toCreatePersistence(
    dto: CreateExpenseNatureDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  toUpdatePersistence(
    dto: UpdateExpenseNatureDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  private pickAllowedColumns(
    dto:
      | CreateExpenseNatureDto
      | UpdateExpenseNatureDto
      | Record<string, unknown>,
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
