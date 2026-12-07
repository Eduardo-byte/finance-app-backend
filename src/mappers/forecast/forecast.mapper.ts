import { Injectable } from '@nestjs/common';
import {
  ForecastBudgetInput,
  ForecastResult,
} from 'src/utils/forecast/forecast.util';

export interface RawForecastBudgetRow {
  id?: string;
  user_id?: string;
  category_id?: string | null;
  amount: number | string;
  month?: number | string | null;
  year?: number | string | null;
  is_shared?: boolean;
  expense_kind?: string | null;
  categories?: { name?: string } | { name?: string }[] | null;
}

function extractCategoryName(
  relation: { name?: string } | { name?: string }[] | null | undefined,
): string | null {
  if (!relation) return null;
  if (Array.isArray(relation)) return relation[0]?.name ?? null;
  return relation.name ?? null;
}

@Injectable()
export class ForecastMapper {
  toBudgetInputs(rows: RawForecastBudgetRow[]): ForecastBudgetInput[] {
    return rows.map((row) => ({
      id: row.id ? String(row.id) : undefined,
      user_id: row.user_id ? String(row.user_id) : undefined,
      category_id: row.category_id ?? null,
      category_name: extractCategoryName(row.categories),
      amount: row.amount,
      is_shared: row.is_shared,
      expense_kind: row.expense_kind ?? 'variable',
    }));
  }

  toResponse(result: ForecastResult): ForecastResult {
    return result;
  }
}
