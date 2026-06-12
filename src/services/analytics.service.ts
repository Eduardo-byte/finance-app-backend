import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

interface AnalyticsTransaction {
  amount: number;
  type: string;
  expense_nature?: string | null;
  categories:
    | {
        name: string;
        icon?: string;
      }
    | { name: string; icon?: string }[]
    | null;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly supabaseService: SupabaseService) {
    // Initialized
  }

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAnalytics(month?: string, year?: string) {
    const activeMonth = month || (new Date().getMonth() + 1).toString();
    const activeYear = year || new Date().getFullYear().toString();

    const startDate = new Date(
      parseInt(activeYear),
      parseInt(activeMonth) - 1,
      1,
    ).toISOString();
    const endDate = new Date(
      parseInt(activeYear),
      parseInt(activeMonth),
      1,
    ).toISOString();

    const { data, error: categoryError } = await this.getClient()
      .from('transactions')
      .select('amount, type, expense_nature, categories(name, icon)')
      .gte('date', startDate)
      .lt('date', endDate);

    if (categoryError) throw categoryError;

    const categoryData = data as AnalyticsTransaction[] | null;

    const byCategoryMap: Record<string, { value: number; color?: string }> = {};
    const byNatureMap: Record<string, { value: number; color?: string }> = {};
    const colors = [
      '#10b981',
      '#a855f7',
      '#f97316',
      '#ef4444',
      '#eab308',
      '#14b8a6',
      '#8b5cf6',
      '#f43f5e',
      '#ec4899',
      '#78716c',
    ];
    let colorIdx = 0;
    let natureColorIdx = 0;

    categoryData?.forEach((t) => {
      if (t.type === 'expense') {
        const catRaw = t.categories;
        const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
        const catName = cat?.name || 'Uncategorized';
        if (!byCategoryMap[catName]) {
          byCategoryMap[catName] = {
            value: 0,
            color: colors[colorIdx % colors.length],
          };
          colorIdx++;
        }
        byCategoryMap[catName].value += Math.abs(t.amount);

        const natureName = t.expense_nature || 'one-off';
        const formattedNatureName =
          natureName.charAt(0).toUpperCase() + natureName.slice(1);
        if (!byNatureMap[formattedNatureName]) {
          byNatureMap[formattedNatureName] = {
            value: 0,
            color: colors[natureColorIdx % colors.length],
          };
          natureColorIdx++;
        }
        byNatureMap[formattedNatureName].value += Math.abs(t.amount);
      }
    });

    const categoryList = Object.entries(byCategoryMap)
      .map(([name, dataItem]) => ({
        name,
        value: dataItem.value,
        color: dataItem.color,
      }))
      .sort((a, b) => b.value - a.value);

    const natureList = Object.entries(byNatureMap)
      .map(([name, dataItem]) => ({
        name,
        value: dataItem.value,
        color: dataItem.color,
      }))
      .sort((a, b) => b.value - a.value);

    const totalIncome =
      categoryData
        ?.filter((t) => t.type === 'income')
        .reduce((sum, t) => sum + Math.abs(t.amount), 0) || 0;

    const totalExpense =
      categoryData
        ?.filter((t) => t.type === 'expense')
        .reduce((sum, t) => sum + Math.abs(t.amount), 0) || 0;

    return {
      byCategory: categoryList,
      byNature: natureList,
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
      },
    };
  }
}
