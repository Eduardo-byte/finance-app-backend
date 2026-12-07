import { Injectable } from '@nestjs/common';
import {
  BudgetResponseDto,
  CreateBudgetDto,
  UpdateBudgetDto,
} from 'src/models/budgets.dto';

@Injectable()
export class BudgetsMapper {
  toResponse(row: Record<string, unknown>): BudgetResponseDto {
    return { ...row };
  }

  toListResponse(rows: Record<string, unknown>[]): BudgetResponseDto[] {
    return rows.map((row) => this.toResponse(row));
  }

  toCreatePersistence(
    dto: CreateBudgetDto | Record<string, unknown>,
  ): Record<string, unknown> {
    const source = dto as Record<string, unknown>;
    const payload: Record<string, unknown> = {};
    const allowedKeys = [
      'category_id',
      'amount',
      'month',
      'year',
      'is_shared',
      'expense_kind',
    ] as const;

    for (const key of allowedKeys) {
      if (source[key] !== undefined) {
        payload[key] = source[key];
      }
    }

    return payload;
  }

  toUpdatePersistence(
    dto: UpdateBudgetDto | Record<string, unknown>,
  ): Record<string, unknown> {
    const source = dto as Record<string, unknown>;
    const payload: Record<string, unknown> = {};
    const allowedKeys = ['amount', 'is_shared', 'expense_kind'] as const;

    for (const key of allowedKeys) {
      if (source[key] !== undefined) {
        payload[key] = source[key];
      }
    }

    return payload;
  }
}
