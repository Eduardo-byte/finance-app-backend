import { Injectable } from '@nestjs/common';
import { AnalyticsV2Result } from 'src/utils/analytics/analytics-v2.util';
import { ResilienceBudgetInput } from 'src/utils/savings/savings-resilience.util';

export interface RawAnalyticsBudgetRow {
  id?: string;
  user_id?: string;
  category_id?: string | null;
  amount: number | string;
  expense_kind?: string | null;
  categories?: { name?: string } | { name?: string }[] | null;
}

function extractCategoryName(
  rel: { name?: string } | { name?: string }[] | null | undefined,
): string | null {
  if (!rel) return null;
  if (Array.isArray(rel)) return rel[0]?.name ?? null;
  return rel.name ?? null;
}

@Injectable()
export class AnalyticsMapper {
  toBudgetInputs(rows: RawAnalyticsBudgetRow[]): ResilienceBudgetInput[] {
    return rows.map((row) => ({
      id: row.id,
      user_id: row.user_id,
      category_id: row.category_id ?? null,
      category_name: extractCategoryName(row.categories),
      amount: row.amount,
      expense_kind: row.expense_kind ?? 'variable',
    }));
  }

  toResponse(result: AnalyticsV2Result): AnalyticsV2Result {
    return result;
  }
}
