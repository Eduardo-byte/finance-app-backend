import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/services/ai.service';

interface DashboardAccount {
  balance: number;
}

interface DashboardTransaction {
  amount: number;
}

export interface RecentTransactionItem {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  note?: string;
  categories:
    | {
        name: string;
        icon?: string;
      }
    | { name: string; icon?: string }[]
    | null;
  accounts: { name: string } | { name: string }[] | null;
}

interface DashboardBudget {
  amount: number;
}

interface DashboardRecurring {
  id: string;
  amount: number;
  frequency: string;
  next_run_date: string;
  note?: string;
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
export class DashboardService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly aiService: AiService,
  ) {
    // Initialized
  }

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getDashboardStats(skipAi = false): Promise<any> {
    const now = new Date();
    const firstDayOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1,
    ).toISOString();

    // 1. Fetch Accounts
    const { data: accountsRaw, error: accountsError } = await this.getClient()
      .from('accounts')
      .select('balance');

    if (accountsError) throw accountsError;
    const accounts: DashboardAccount[] | null = accountsRaw;
    const totalBalance =
      accounts?.reduce((acc, curr) => acc + (curr.balance || 0), 0) || 0;

    // 2. Fetch Monthly Income
    const { data: incomeRaw, error: incomeError } = await this.getClient()
      .from('transactions')
      .select('amount')
      .eq('type', 'income')
      .gte('date', firstDayOfMonth);

    if (incomeError) throw incomeError;
    const incomeData: DashboardTransaction[] | null = incomeRaw;
    const monthlyIncome =
      incomeData?.reduce((acc, curr) => acc + (curr.amount || 0), 0) || 0;

    // 3. Fetch Monthly Expenses
    const { data: expenseRaw, error: expenseError } = await this.getClient()
      .from('transactions')
      .select('amount')
      .eq('type', 'expense')
      .gte('date', firstDayOfMonth);

    if (expenseError) throw expenseError;
    const expenseData: DashboardTransaction[] | null = expenseRaw;
    const monthlyExpenses =
      expenseData?.reduce((acc, curr) => acc + (curr.amount || 0), 0) || 0;

    // 4. Fetch Recent Transactions
    const { data: recentRaw, error: recentError } = await this.getClient()
      .from('transactions')
      .select('*, categories(name, icon), accounts(name)')
      .order('date', { ascending: false })
      .limit(5);

    if (recentError) throw recentError;
    const recentTransactions: RecentTransactionItem[] | null = recentRaw;

    // 5. Fetch Budgets
    const { data: budgetsRaw } = await this.getClient()
      .from('budgets')
      .select('amount')
      .eq('month', now.getMonth() + 1)
      .eq('year', now.getFullYear());
    const budgets: DashboardBudget[] | null = budgetsRaw;
    const totalBudgeted =
      budgets?.reduce((acc, curr) => acc + (curr.amount || 0), 0) || 0;

    // 6. Fetch Recurring Transactions
    const { data: recurringRaw } = await this.getClient()
      .from('recurring_transactions')
      .select('*')
      .eq('is_active', true);
    const recurring: DashboardRecurring[] | null = recurringRaw;
    const totalRecurring =
      recurring?.reduce((acc, curr) => acc + (curr.amount || 0), 0) || 0;

    // 7. Compute Safe to Spend
    const safeToSpend = totalBalance - totalBudgeted - totalRecurring;

    // 8. Compute Budget Health
    const spentRatio = totalBudgeted > 0 ? monthlyExpenses / totalBudgeted : 0;
    const budgetHealth =
      totalBudgeted > 0
        ? Math.max(0, Math.min(100, Math.round((1 - spentRatio) * 100)))
        : 100;

    /**
     * Category: AI Page-Specific Insight Generator.
     *
     * How Page-Specific Insights work:
     * When the dashboard stats are retrieved, the backend uses a specialized system prompt
     * instructing the AI to output exactly 3 main dashboard insights, and exactly 4 page-specific insights:
     * - Accounts Page Insight: Critical Net Worth / Asset allocation assessment.
     * - Budgets Page Insight: Analysis of category caps and overspending warnings.
     * - Transactions Page Insight: Highlighting cash leakage or velocity of spend.
     * - Analytics Page Insight: Evaluates spending concentrations by Category & Nature of Expense. 📈
     *
     * This maps directly to your frontend pages to give contextual AI coaching headers!
     */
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

    const accountsCount = accounts?.length || 0;
    let aiInsightsGenerated = false;

    if (accountsCount > 0 && !skipAi) {
      try {
        const formattedTransactions =
          recentTransactions
            ?.map((tx) => {
              const catRaw = tx.categories;
              const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
              const accRaw = tx.accounts;
              const acc = Array.isArray(accRaw) ? accRaw[0] : accRaw;
              const noteOrCat = tx.note || cat?.name || 'Uncategorized';
              const accName = acc?.name || 'Unknown Account';
              return `- ${tx.type === 'income' ? 'Income' : 'Expense'}: $${tx.amount} on ${tx.date} for "${noteOrCat}" (${accName})`;
            })
            .join('\n') || 'No recent transactions';

        const formattedBills =
          recurring
            ?.map(
              (r) =>
                `- Bill: $${r.amount} (${r.frequency}), Next due: ${r.next_run_date || 'N/A'}`,
            )
            .join('\n') || 'No recurring bills';

        const systemPrompt = `You are a Senior Portfolio Wealth Strategist and Premium Finance Expert. Analyze the user's real-time financial stats with high mathematical rigor and generate expert-grade, personalized advice.
Return your response STRICTLY as a JSON object with this exact structure:
{
  "insights": [
    "Insight 1 (dashboard: expert wealth advice, starting with an emoji, 1 sentence max)",
    "Insight 2 (dashboard: budget efficiency evaluation, starting with an emoji, 1 sentence max)",
    "Insight 3 (dashboard: cashflow liquidity optimization, starting with an emoji, 1 sentence max)"
  ],
  "pageInsights": {
    "accounts": "A mathematically rigorous wealth-coaching insight starting with an emoji analyzing savings pot targets, liquidity distributions, or net worth composition based on their accounts.",
    "budgets": "An analytical budget critique starting with an emoji mapping category caps, overspending warnings, or budget health efficiency scores, giving concrete recommendations on what to trim.",
    "transactions": "A speed-of-spend / transaction behavior analysis starting with an emoji, highlighting cash leakage, note reviews, or transaction frequency insights.",
    "analytics": "A high-end trend analysis starting with an emoji evaluating their spending distributions by Category and Nature of Expense, pointing out where cash flows are highly concentrated."
  }
}

Rules:
1. Every single insight must start with a highly contextual emoji.
2. Every insight must contain actual financial intelligence: cite concrete numbers (balances, specific transaction notes, budget scores, etc.) when relevant, rather than generic tips.
3. Keep each response blazingly short, sophisticated, and direct (exactly 1 sentence maximum per key).
4. Strictly write in English and use "$" for currency.
5. Do not include any markdown format blocks, backticks, or JSON commentary. Return ONLY the valid raw JSON.
`;

        const userPrompt = `
Here is my current financial status:
- Total cash balance: $${totalBalance.toFixed(2)}
- Income logged this month: $${monthlyIncome.toFixed(2)}
- Expenses logged this month: $${monthlyExpenses.toFixed(2)}
- Safe to Spend balance: $${safeToSpend.toFixed(2)}
- Budget Health Score: ${budgetHealth}/100
- Total budgeted for categories: $${totalBudgeted.toFixed(2)}
- Total recurring bills: $${totalRecurring.toFixed(2)}

Recent transactions:
${formattedTransactions}

Upcoming recurring bills:
${formattedBills}
`;

        // Leverage the smart, fault-tolerant AiService (Ollama -> Gemini -> OpenAI)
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

    // Fallback static insights if AI failed or accountsCount === 0
    if (!aiInsightsGenerated) {
      console.log('Generating fallback static rule-based insights...');
      if (accountsCount === 0) {
        insights.push(
          '🏦 Your command center is ready but empty! Connect your cash, bank cards, or Joint accounts to unlock live safe-to-spend tracking.',
        );
        insights.push(
          '💡 Tip: Setting a monthly category limit cap helps you control Dining Out, Groceries, and other expenditures.',
        );
      } else {
        if (monthlyIncome === 0 && monthlyExpenses === 0) {
          insights.push(
            "✨ Clean slate! No monthly expenses or incomes logged for this period yet. Tap '+' on the dashboard to record your first transaction.",
          );
        } else {
          if (monthlyIncome > 0 && monthlyExpenses > 0) {
            const savings = monthlyIncome - monthlyExpenses;
            const savingsRate = Math.round((savings / monthlyIncome) * 100);
            if (savings > 0) {
              insights.push(
                `💰 Exceptional saving power! You've retained $${savings.toFixed(2)} this month—a premium savings rate of ${savingsRate}%.`,
              );
            } else {
              insights.push(
                "⚠️ Liquidity check: This month's expenses have consumed 100%+ of your recorded income. Try trimming non-essential categories.",
              );
            }
          } else if (monthlyIncome > 0 && monthlyExpenses === 0) {
            insights.push(
              `📈 Income of $${monthlyIncome.toFixed(2)} loaded! Excellent start—keep expenses budgeted to supercharge your savings.`,
            );
          } else if (monthlyIncome === 0 && monthlyExpenses > 0) {
            insights.push(
              `💸 Recorded spending is $${monthlyExpenses.toFixed(2)} but no monthly paycheck/income is logged yet. Remember to track your salary!`,
            );
          }
        }

        if (totalBudgeted > 0) {
          const progressPercent = Math.round(
            (monthlyExpenses / totalBudgeted) * 100,
          );
          if (monthlyExpenses > totalBudgeted) {
            insights.push(
              `🚨 Budget limit exceeded! You are overspent by $${(monthlyExpenses - totalBudgeted).toFixed(2)} across your limit caps.`,
            );
          } else if (monthlyExpenses > totalBudgeted * 0.8) {
            insights.push(
              `⚠️ Caution: Monthly spending has consumed ${progressPercent}% of your total allocated category budgets.`,
            );
          } else if (monthlyExpenses > 0) {
            insights.push(
              `🟢 Great work! Your spend is at a highly disciplined ${progressPercent}% of your active category limits.`,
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

      if (totalRecurring > 0) {
        insights.push(
          `📅 Subscriptions and recurring bills total $${totalRecurring.toFixed(2)} monthly.`,
        );
      }
    }

    const upcomingBills = recurring
      ? recurring
          .map((r) => ({
            id: r.id,
            name: r.note || 'Recurring Bill',
            amount: r.amount,
            dueDate: r.next_run_date,
            frequency: r.frequency,
          }))
          .sort(
            (a, b) =>
              new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
          )
          .slice(0, 3)
      : [];

    return {
      totalBalance,
      monthlyIncome,
      monthlyExpenses,
      recentTransactions,
      safeToSpend,
      budgetHealth,
      insights,
      pageInsights,
      upcomingBills,
    };
  }

  /**
   * Robust helper to clean up LLM Markdown codeblocks (e.g. ```json ... ```)
   * and parse raw JSON safely.
   */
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
          // Ignore and throw original
        }
      }
      throw err;
    }
  }
}
