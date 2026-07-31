import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { UserRepository } from 'src/repositories/user.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';

interface AnalyticsTransaction {
  id: string;
  user_id: string;
  amount_minor: number;
  type: 'income' | 'expense' | 'settlement';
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

    const startDateStr = startDate.split('T')[0];
    const endDateStr = endDate.split('T')[0];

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

    const activeFilter = filter || 'combined';
    let totalIncomeMinor = 0;
    let totalExpenseMinor = 0;

    for (const t of transactions) {
      if (t.type === 'settlement') continue; // Settlements do not participate in spending graphs

      const txAllocations = allocations.filter(
        (a) => a.transaction_id === t.id,
      );
      const isSharedTx = txAllocations.length > 1;

      // Calculate scoped transaction amount based on filter
      let applicableAmountMinor = 0;

      if (activeFilter === 'my_share') {
        // Only sum my allocated portion
        const myAlloc = txAllocations.find((a) => a.user_id === currentUserId);
        applicableAmountMinor = Number(myAlloc?.amount_minor || 0);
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
      } else if (t.type === 'expense') {
        totalExpenseMinor += applicableAmountMinor;

        // Populate breakdowns
        const cat = t.categories;
        const catName = cat?.name || 'Uncategorized';

        if (!byCategoryMap[catName]) {
          byCategoryMap[catName] = {
            value: 0,
            color: colors[colorIdx % colors.length],
          };
          colorIdx++;
        }
        byCategoryMap[catName].value += applicableAmountMinor / 100;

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
        byNatureMap[formattedNatureName].value += applicableAmountMinor / 100;
      }
    }

    const categoryList = Object.entries(byCategoryMap)
      .map(([name, dataItem]) => ({
        name,
        value: Math.round(dataItem.value * 100) / 100, // round safely to cents
        color: dataItem.color,
      }))
      .sort((a, b) => b.value - a.value);

    const natureList = Object.entries(byNatureMap)
      .map(([name, dataItem]) => ({
        name,
        value: Math.round(dataItem.value * 100) / 100,
        color: dataItem.color,
      }))
      .sort((a, b) => b.value - a.value);

    const totalIncome = totalIncomeMinor / 100;
    const totalExpense = totalExpenseMinor / 100;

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
