import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/services/ai.service';
import { buildDashboardInsightsPrompt } from './ai/prompts';

interface DashboardAccount {
  balance: number;
  included_in_safe_to_spend: boolean;
}

interface DashboardRecurring {
  id: string;
  amount: number;
  frequency: string;
  next_run_date: string;
  note?: string;
  type: 'income' | 'expense';
}

interface AiDashboardData {
  insights?: string[];
  pageInsights?: {
    accounts?: string;
    budgets?: string;
    transactions?: string;
    analytics?: string;
  };
}

@Injectable()
export class DashboardSummaryService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly aiService: AiService,
  ) {
    // Initialized
  }

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getDashboardSummary(skipAi = false): Promise<any> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    // 1. Fetch User Profile for Payday and Buffer
    const { data: profile } = (await this.getClient()
      .from('profiles')
      .select('payday_day, minimum_safe_buffer')
      .single()) as {
      data: { payday_day: number; minimum_safe_buffer: number };
    };

    const paydayDay = profile?.payday_day ?? 1;
    const minimumSafeBuffer = Number(profile?.minimum_safe_buffer ?? 0);

    // 2. Fetch Accounts
    const { data: accountsRaw, error: accountsError } = await this.getClient()
      .from('accounts')
      .select('balance, included_in_safe_to_spend');

    if (accountsError) throw accountsError;
    const accounts: DashboardAccount[] = accountsRaw || [];

    const totalBalance = accounts.reduce(
      (acc, curr) => acc + Number(curr.balance || 0),
      0,
    );
    const safeToSpendBalance = accounts
      .filter((acc) => acc.included_in_safe_to_spend !== false)
      .reduce((acc, curr) => acc + Number(curr.balance || 0), 0);

    // 3. Fetch Monthly Income & Expenses
    const firstDayOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1,
    ).toISOString();

    const { data: incomeRaw } = await this.getClient()
      .from('transactions')
      .select('amount')
      .eq('type', 'income')
      .gte('date', firstDayOfMonth);

    const monthlyIncome =
      (incomeRaw as { amount: number }[])?.reduce(
        (acc, curr) => acc + Number(curr.amount || 0),
        0,
      ) || 0;

    const { data: expenseRaw } = await this.getClient()
      .from('transactions')
      .select('amount')
      .eq('type', 'expense')
      .gte('date', firstDayOfMonth);

    const monthlyExpenses =
      (expenseRaw as { amount: number }[])?.reduce(
        (acc, curr) => acc + Number(curr.amount || 0),
        0,
      ) || 0;

    // 4. Fetch Budgets
    const { data: budgetsRaw } = await this.getClient()
      .from('budgets')
      .select('amount')
      .eq('month', currentMonth)
      .eq('year', currentYear);

    const totalBudgeted =
      (budgetsRaw as { amount: number }[])?.reduce(
        (acc, curr) => acc + Number(curr.amount || 0),
        0,
      ) || 0;

    // 5. Fetch Recurring Expenses
    const { data: recurringRaw } = await this.getClient()
      .from('recurring_transactions')
      .select('*')
      .eq('is_active', true);

    const recurring: DashboardRecurring[] =
      (recurringRaw as DashboardRecurring[]) || [];
    const totalRecurring = recurring
      .filter((r) => r.type === 'expense')
      .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

    // 6. Compute Safe to Spend
    // Formula: Combined Balances (included) - Active Budgets - Upcoming Bills - User Buffer
    const safeToSpend =
      safeToSpendBalance - totalBudgeted - totalRecurring - minimumSafeBuffer;

    // 7. Compute Budget Health
    const spentRatio = totalBudgeted > 0 ? monthlyExpenses / totalBudgeted : 0;
    const budgetHealth =
      totalBudgeted > 0
        ? Math.max(0, Math.min(100, Math.round((1 - spentRatio) * 100)))
        : 100;

    // 8. Compute Payday Metrics
    const { daysUntilPayday, paydayProgress, nextPaydayDate } =
      this.calculatePaydayMetrics(now, paydayDay);

    // 9. Fetch Recent Transactions
    const { data: recentRaw } = await this.getClient()
      .from('transactions')
      .select('*, categories(name, icon), accounts(name)')
      .order('date', { ascending: false })
      .limit(5);

    const recentTransactions = (recentRaw as any[]) || [];

    // 10. Generate AI Insights
    const insights: string[] = [];
    const pageInsights: Record<string, string> = {
      accounts:
        '🏦 Maintain custom savings pots and link accounts securely to track net worth.',
      budgets:
        '📊 Set targeted category caps to avoid overspending and enforce monthly savings.',
      transactions:
        '🔍 Monitor recent logs and transaction notes to track splitted balances.',
      analytics:
        '📈 Double-chart spending splits Category and Nature values dynamically.',
    };

    let aiInsightsGenerated = false;

    if (accounts.length > 0 && !skipAi) {
      try {
        const formattedTransactions =
          recentTransactions
            ?.map((tx) => {
              const castTx = tx as {
                categories:
                  | { name: string; icon?: string }
                  | { name: string; icon?: string }[];
                accounts: { name: string } | { name: string }[];
                note: string;
                type: string;
                amount: number;
                date: string;
              };
              const catRaw = castTx.categories;
              const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
              const accRaw = castTx.accounts;
              const acc = Array.isArray(accRaw) ? accRaw[0] : accRaw;
              const noteOrCat = castTx.note || cat?.name || 'Uncategorized';
              const accName = acc?.name || 'Unknown Account';
              return `- ${
                castTx.type === 'income' ? 'Income' : 'Expense'
              }: £${castTx.amount} on ${castTx.date} for "${noteOrCat}" (${accName})`;
            })
            .join('\n') || 'No recent transactions';

        const formattedBills =
          recurring
            ?.map(
              (r) =>
                `- Bill: £${r.amount} (${r.frequency}), Next due: ${
                  r.next_run_date || 'N/A'
                }`,
            )
            .join('\n') || 'No recurring bills';

        const systemPrompt = buildDashboardInsightsPrompt();

        const userPrompt = `
Here is my current financial status:
- Total cash balance: £${totalBalance.toFixed(2)}
- Income logged this month: £${monthlyIncome.toFixed(2)}
- Expenses logged this month: £${monthlyExpenses.toFixed(2)}
- Safe to Spend balance: £${safeToSpend.toFixed(2)}
- Budget Health Score: ${budgetHealth}/100
- Total budgeted for categories: £${totalBudgeted.toFixed(2)}
- Total recurring bills: £${totalRecurring.toFixed(2)}

Recent transactions:
${formattedTransactions}

Upcoming recurring bills:
${formattedBills}
`;

        const { responseText, providerUsed } =
          await this.aiService.getAiCompletion(
            systemPrompt,
            userPrompt,
            'local',
          );

        console.log(
          `Smart dashboard insights generated successfully via ${providerUsed}!`,
        );

        const aiData = this.cleanAndParseJson(responseText) as AiDashboardData;
        if (
          aiData?.insights &&
          Array.isArray(aiData.insights) &&
          aiData.insights.length > 0
        ) {
          insights.push(...aiData.insights.slice(0, 3));

          if (aiData.pageInsights) {
            if (aiData.pageInsights.accounts)
              pageInsights.accounts = aiData.pageInsights.accounts;
            if (aiData.pageInsights.budgets)
              pageInsights.budgets = aiData.pageInsights.budgets;
            if (aiData.pageInsights.transactions)
              pageInsights.transactions = aiData.pageInsights.transactions;
            if (aiData.pageInsights.analytics)
              pageInsights.analytics = aiData.pageInsights.analytics;
          }
          aiInsightsGenerated = true;
        }
      } catch (err) {
        console.warn(
          'Could not generate AI insights for dashboard:',
          err instanceof Error ? err.message : err,
        );
      }
    }

    // Fallback static insights
    if (!aiInsightsGenerated) {
      if (accounts.length === 0) {
        insights.push(
          '🏦 Your command center is ready but empty! Connect your cash or bank accounts to unlock live safe-to-spend tracking.',
        );
      } else {
        if (monthlyIncome === 0 && monthlyExpenses === 0) {
          insights.push(
            "✨ Clean slate! No monthly expenses or incomes logged for this period yet. Tap '+' on the dashboard to record your first transaction.",
          );
        } else if (monthlyIncome > 0 && monthlyExpenses > 0) {
          const savings = monthlyIncome - monthlyExpenses;
          if (savings > 0) {
            insights.push(
              `💰 Exceptional saving power! You've retained £${savings.toFixed(
                2,
              )} this month.`,
            );
          } else {
            insights.push(
              "⚠️ Liquidity check: This month's expenses have consumed 100%+ of your recorded income. Try trimming non-essential categories.",
            );
          }
        }

        if (totalBudgeted > 0) {
          const progressPercent = Math.round(
            (monthlyExpenses / totalBudgeted) * 100,
          );
          if (monthlyExpenses > totalBudgeted) {
            insights.push(
              `🚨 Budget limit exceeded! You are overspent by £${(
                monthlyExpenses - totalBudgeted
              ).toFixed(2)} across your limit caps.`,
            );
          } else if (monthlyExpenses > totalBudgeted * 0.8) {
            insights.push(
              `⚠️ Caution: Monthly spending has consumed ${progressPercent}% of your total allocated category budgets.`,
            );
          }
        }

        if (totalBalance > 0) {
          if (safeToSpend > totalBalance * 0.5) {
            insights.push(
              '💪 Safe to Spend is highly liquid! Your future bills and budgets are fully covered.',
            );
          } else if (safeToSpend < 0) {
            insights.push(
              '⚠️ Liquidity caution: Safe to Spend is negative. High risk of overdrawing against upcoming bills.',
            );
          }
        }
      }
    }

    const upcomingBills = recurring
      .map((r) => ({
        id: r.id,
        name: r.note || 'Recurring Bill',
        amount: r.amount,
        dueDate: r.next_run_date,
        frequency: r.frequency,
      }))
      .sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
      )
      .slice(0, 3);

    return {
      totalBalance,
      safeToSpendBalance,
      monthlyIncome,
      monthlyExpenses,
      safeToSpend,
      budgetHealth,
      daysUntilPayday,
      paydayProgress,
      nextPaydayDate: nextPaydayDate.toISOString().split('T')[0],
      insights,
      pageInsights,
      upcomingBills,
      recentTransactions,
    };
  }

  private calculatePaydayMetrics(
    now: Date,
    paydayDay: number,
  ): { daysUntilPayday: number; paydayProgress: number; nextPaydayDate: Date } {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const getMaxDaysInMonth = (y: number, m: number) =>
      new Date(y, m + 1, 0).getDate();

    // 1. Find Next Payday
    let nextPaydayYear = today.getFullYear();
    let nextPaydayMonth = today.getMonth();
    let nextTargetDay = Math.min(
      paydayDay,
      getMaxDaysInMonth(nextPaydayYear, nextPaydayMonth),
    );
    let nextPaydayDate = new Date(
      nextPaydayYear,
      nextPaydayMonth,
      nextTargetDay,
    );

    if (today.getDate() >= nextTargetDay) {
      nextPaydayMonth += 1;
      if (nextPaydayMonth > 11) {
        nextPaydayMonth = 0;
        nextPaydayYear += 1;
      }
      nextTargetDay = Math.min(
        paydayDay,
        getMaxDaysInMonth(nextPaydayYear, nextPaydayMonth),
      );
      nextPaydayDate = new Date(nextPaydayYear, nextPaydayMonth, nextTargetDay);
    }

    // 2. Find Previous Payday
    let prevPaydayYear = today.getFullYear();
    let prevPaydayMonth = today.getMonth();
    let prevTargetDay = Math.min(
      paydayDay,
      getMaxDaysInMonth(prevPaydayYear, prevPaydayMonth),
    );

    if (today.getDate() < prevTargetDay) {
      prevPaydayMonth -= 1;
      if (prevPaydayMonth < 0) {
        prevPaydayMonth = 11;
        prevPaydayYear -= 1;
      }
      prevTargetDay = Math.min(
        paydayDay,
        getMaxDaysInMonth(prevPaydayYear, prevPaydayMonth),
      );
    }
    const prevPaydayDate = new Date(
      prevPaydayYear,
      prevPaydayMonth,
      prevTargetDay,
    );

    // 3. Calculate Differences
    const msInDay = 1000 * 60 * 60 * 24;
    const daysUntilPayday = Math.max(
      0,
      Math.ceil((nextPaydayDate.getTime() - today.getTime()) / msInDay),
    );

    const cycleTotalDays = Math.max(
      1,
      Math.round(
        (nextPaydayDate.getTime() - prevPaydayDate.getTime()) / msInDay,
      ),
    );
    const cycleDaysElapsed = Math.max(
      0,
      Math.round((today.getTime() - prevPaydayDate.getTime()) / msInDay),
    );

    const paydayProgress = Math.max(
      0,
      Math.min(1.0, cycleDaysElapsed / cycleTotalDays),
    );

    return {
      daysUntilPayday,
      paydayProgress,
      nextPaydayDate,
    };
  }

  private cleanAndParseJson(text: string): Record<string, unknown> {
    let cleaned = text.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/, '')
        .trim();
    }
    try {
      return JSON.parse(cleaned) as Record<string, unknown>;
    } catch (err) {
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        try {
          const extracted = cleaned.substring(firstBrace, lastBrace + 1);
          return JSON.parse(extracted) as Record<string, unknown>;
        } catch {
          // Ignore
        }
      }
      throw err;
    }
  }
}
