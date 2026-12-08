import { Injectable } from '@nestjs/common';
import {
  CategoryResponseDto,
  CreateCategoryDto,
  UpdateCategoryDto,
} from 'src/models/categories.dto';

@Injectable()
export class CategoriesMapper {
  toResponse(row: Record<string, unknown>): CategoryResponseDto {
    return { ...row };
  }

  toListResponse(rows: Record<string, unknown>[]): CategoryResponseDto[] {
    return rows.map((row) => this.toResponse(row));
  }

  toCreatePersistence(
    dto: CreateCategoryDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  toUpdatePersistence(
    dto: UpdateCategoryDto | Record<string, unknown>,
  ): Record<string, unknown> {
    return this.pickAllowedColumns(dto);
  }

  private pickAllowedColumns(
    dto: CreateCategoryDto | UpdateCategoryDto | Record<string, unknown>,
  ): Record<string, unknown> {
    const source = dto as Record<string, unknown>;
    const payload: Record<string, unknown> = {};

    if (source.name !== undefined) {
      payload.name =
        typeof source.name === 'string' ? source.name.trim() : source.name;
    }
    if (source.type !== undefined) {
      payload.type = source.type;
    }
    if (source.icon !== undefined) {
      payload.icon = source.icon;
    }
    if (source.default_expense_kind !== undefined) {
      payload.default_expense_kind = source.default_expense_kind;
    }
    if (source.default_priority !== undefined) {
      payload.default_priority = source.default_priority;
    }

    return payload;
  }
}
