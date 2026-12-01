import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { UserRepository } from 'src/repositories/user.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { getUtcMonthBounds } from 'src/utils/date.util';

interface AnalyticsTransaction {
  id: string;
  user_id: string;
  amount_minor: number;
  type: 'income' | 'expense' | 'refund' | 'transfer' | 'settlement';
  expense_nature?: string | null;
  category_id: string | null;
  categories: {
    name: string;
    icon?: string;
  } | null;
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly userRepository: UserRepository,
    private readonly transactionsRepository: TransactionsRepository,
  ) {}

  async getAnalytics(
    month?: string,
    year?: string,
    filter?: 'my_share' | 'household' | 'combined',
  ) {
    const now = new Date();
    const activeMonth = month || (now.getUTCMonth() + 1).toString();
    const activeYear = year || now.getUTCFullYear().toString();

    const { startDate: startDateStr, endDate: endDateStr } = getUtcMonthBounds(
      parseInt(activeYear, 10),
      parseInt(activeMonth, 10),
    );

    // 1. Fetch current user
    const {
      data: { user },
    } = await this.supabaseService.getClient().auth.getUser();
    if (!user) throw new Error('Unauthenticated user in analytics service');
    const currentUserId = user.id;

    // 2. Fetch visible transactions in the date range
    const { data: transactionsRaw } = await this.supabaseService
      .getClient()
      .from('transactions')
      .select(
        'id, user_id, amount_minor, type, expense_nature, category_id, categories(name, icon)',
      )
      .gte('date', startDateStr)
      .lt('date', endDateStr);

    const transactions: AnalyticsTransaction[] =
      (transactionsRaw as any[] as AnalyticsTransaction[]) || [];

    // 3. Fetch allocations for these transactions
    const txIds = transactions.map((t) => t.id);
    const allocations =
      await this.transactionsRepository.fetchAllocations(txIds);

    const byCategoryMap: Record<
      string,
      { valueMinor: number; color?: string }
    > = {};
    const byNatureMap: Record<string, { valueMinor: number; color?: string }> =
      {};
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

    const activeFilter = filter || 'combined';
    let totalIncomeMinor = 0;
    let totalExpenseMinor = 0;

    for (const t of transactions) {
      // Settlements and transfers never participate in spending or income analytics (Rule F4)
      if (t.type === 'settlement' || t.type === 'transfer') continue;

      const txAllocations = allocations.filter(
        (a) => a.transaction_id === t.id,
      );
      const isSharedTx = txAllocations.length > 1;

      // Calculate scoped transaction amount based on filter
      let applicableAmountMinor = 0;

      if (activeFilter === 'my_share') {
        // Only sum my allocated portion (income rows have empty allocations, so fall back to owner)
        const myAlloc = txAllocations.find((a) => a.user_id === currentUserId);
        if (myAlloc) {
          applicableAmountMinor = Number(myAlloc.amount_minor || 0);
        } else if (t.type === 'income' && t.user_id === currentUserId) {
          applicableAmountMinor = Number(t.amount_minor || 0);
        }
      } else if (activeFilter === 'household') {
        // Only include household (shared/joint) transactions, counted once at full value
        if (isSharedTx) {
          applicableAmountMinor = Number(t.amount_minor || 0);
        }
      } else {
        // combined: include everything once at full value
        applicableAmountMinor = Number(t.amount_minor || 0);
      }

      if (applicableAmountMinor <= 0) continue;

      if (t.type === 'income') {
        totalIncomeMinor += applicableAmountMinor;
      } else if (t.type === 'expense' || t.type === 'refund') {
        const sign = t.type === 'refund' ? -1 : 1;
        totalExpenseMinor += sign * applicableAmountMinor;

        // Populate breakdowns (refunds net off category & nature spending)
        const cat = t.categories;
        const catName = cat?.name || 'Uncategorized';

        if (!byCategoryMap[catName]) {
          byCategoryMap[catName] = {
            valueMinor: 0,
            color: colors[colorIdx % colors.length],
          };
          colorIdx++;
        }
        byCategoryMap[catName].valueMinor += sign * applicableAmountMinor;

        const natureName = t.expense_nature || 'one-off';
        const formattedNatureName =
          natureName.charAt(0).toUpperCase() + natureName.slice(1);

        if (!byNatureMap[formattedNatureName]) {
          byNatureMap[formattedNatureName] = {
            valueMinor: 0,
            color: colors[natureColorIdx % colors.length],
          };
          natureColorIdx++;
        }
        byNatureMap[formattedNatureName].valueMinor +=
          sign * applicableAmountMinor;
      }
    }

    const categoryList = Object.entries(byCategoryMap)
      .filter(([, dataItem]) => dataItem.valueMinor > 0)
      .map(([name, dataItem]) => ({
        name,
        value: Math.round(dataItem.valueMinor) / 100,
        color: dataItem.color,
      }))
      .sort((a, b) => b.value - a.value);

    const natureList = Object.entries(byNatureMap)
      .filter(([, dataItem]) => dataItem.valueMinor > 0)
      .map(([name, dataItem]) => ({
        name,
        value: Math.round(dataItem.valueMinor) / 100,
        color: dataItem.color,
      }))
      .sort((a, b) => b.value - a.value);

    const clampedExpenseMinor = Math.max(0, totalExpenseMinor);
    const totalIncome = totalIncomeMinor / 100;
    const totalExpense = clampedExpenseMinor / 100;

    return {
      byCategory: categoryList,
      byNature: natureList,
      summary: {
        totalIncome,
        totalExpense,
        netBalance: Math.round((totalIncome - totalExpense) * 100) / 100,
      },
    };
  }
}
