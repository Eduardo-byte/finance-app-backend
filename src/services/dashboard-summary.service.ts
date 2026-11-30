import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/services/ai.service';
import { buildDashboardInsightsPrompt } from './ai/prompts';
import { UserRepository } from 'src/repositories/user.repository';
import { AccountsRepository } from 'src/repositories/accounts.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { BudgetsRepository } from 'src/repositories/budgets.repository';
import { getUtcMonthBounds } from 'src/utils/date.util';

interface DashboardAccount {
  id: string;
  user_id: string;
  name: string;
  type: string;
  balance_minor: number;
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

interface TransactionAllocation {
  transaction_id: string;
  user_id: string;
  amount_minor: number;
}

interface SettlementItem {
  from_user_id: string;
  to_user_id: string;
  amount_minor: number;
}

interface DashboardTransaction {
  id: string;
  user_id: string;
  account_id: string;
  category_id: string | null;
  amount_minor: number;
  type: 'income' | 'expense' | 'refund' | 'transfer' | 'settlement';
  date: string;
  note: string | null;
  paid_by_id: string | null;
}

interface DashboardBudget {
  amount: number;
  category_id: string;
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
    private readonly userRepository: UserRepository,
    private readonly accountsRepository: AccountsRepository,
    private readonly transactionsRepository: TransactionsRepository,
    private readonly budgetsRepository: BudgetsRepository,
    private readonly aiService: AiService,
  ) {
    // Initialized
  }

  async getDashboardSummary(skipAi = false): Promise<any> {
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth() + 1;

    // 1. Fetch User and Household Profiles
    const {
      data: { user },
    } = await this.supabaseService.getClient().auth.getUser();
    if (!user) throw new Error('Unauthenticated user in summary service');
    const currentUserId = user.id;

    // Fetch canonical household member list
    const householdId =
      await this.userRepository.fetchHouseholdId(currentUserId);
    let householdMembers: string[] = [];
    if (householdId) {
      householdMembers =
        await this.userRepository.fetchHouseholdMembers(householdId);
    } else {
      householdMembers = [currentUserId];
    }

    const partnerId =
      householdMembers.find((id) => id !== currentUserId) || null;

    // Get partner's display first name or email (null when no partner is linked)
    let partnerName: string | null = null;
    if (partnerId) {
      partnerName = 'Partner';
      const partnerProfile =
        await this.userRepository.fetchPartnerProfile(partnerId);
      if (partnerProfile) {
        partnerName =
          partnerProfile.first_name ||
          partnerProfile.email?.split('@')[0] ||
          'Partner';
        partnerName =
          partnerName.charAt(0).toUpperCase() + partnerName.slice(1);
      }
    }

    // 2. Fetch User Profile for Payday and Buffer
    const profile = await this.userRepository.fetchUserProfile(currentUserId);

    const paydayDay = profile?.payday_day ?? 1;
    const minimumSafeBuffer = Number(profile?.minimum_safe_buffer ?? 0);

    // 3. Fetch Accounts & Memberships (Applying Snapshot Balances)
    const accounts =
      (await this.accountsRepository.fetchAccountsWithBalances()) as unknown as DashboardAccount[];

    const accountIds = accounts.map((a) => a.id);
    const memberships =
      await this.accountsRepository.fetchAccountMemberships(accountIds);

    // Calculate total net worth and safeToSpendBalance scaling by ownership percentage
    let totalBalanceMinor = 0;
    let safeToSpendBalanceMinor = 0;

    for (const acc of accounts) {
      const accountMembership = memberships.find(
        (m) => m.account_id === acc.id && m.user_id === currentUserId,
      );
      if (!accountMembership) continue;

      const ownership = accountMembership.ownership_percentage ?? 100;
      const myAllocatedBalanceMinor =
        (Number(acc.balance_minor || 0) * ownership) / 100;

      totalBalanceMinor += myAllocatedBalanceMinor;

      if (acc.included_in_safe_to_spend !== false) {
        safeToSpendBalanceMinor += myAllocatedBalanceMinor;
      }
    }

    const totalBalance = totalBalanceMinor / 100;
    const safeToSpendBalance = safeToSpendBalanceMinor / 100;

    // 4. Fetch All Transactions for current cycle & allocations
    const { startDate: firstDayOfMonthStr } = getUtcMonthBounds(
      currentYear,
      currentMonth,
    );

    const transactions =
      (await this.transactionsRepository.getAll()) as unknown as DashboardTransaction[];

    const txIds = transactions.map((t) => t.id);
    const allocations = (await this.transactionsRepository.fetchAllocations(
      txIds,
    )) as unknown as TransactionAllocation[];

    // 5. Compute Monthly Income & Expenses (My personal allocated shares; refunds net off expenses)
    const rawMonthlyExpensesMinor = transactions
      .filter(
        (t) =>
          (t.type === 'expense' || t.type === 'refund') &&
          t.date >= firstDayOfMonthStr,
      )
      .reduce((sum, t) => {
        const myAlloc = allocations.find(
          (a) => a.transaction_id === t.id && a.user_id === currentUserId,
        );
        const allocMinor = Number(myAlloc?.amount_minor || 0);
        return t.type === 'refund' ? sum - allocMinor : sum + allocMinor;
      }, 0);
    const monthlyExpensesMinor = Math.max(0, rawMonthlyExpensesMinor);

    const monthlyIncomeMinor = transactions
      .filter((t) => t.type === 'income' && t.date >= firstDayOfMonthStr)
      .reduce((sum, t) => {
        const myAlloc = allocations.find(
          (a) => a.transaction_id === t.id && a.user_id === currentUserId,
        );
        if (myAlloc) return sum + Number(myAlloc.amount_minor);
        return t.user_id === currentUserId
          ? sum + Number(t.amount_minor || 0)
          : sum;
      }, 0);

    const monthlyExpenses = monthlyExpensesMinor / 100;
    const monthlyIncome = monthlyIncomeMinor / 100;

    // 6. Fetch Budgets & Compute Remaining Budgets
    const budgets = (await this.budgetsRepository.fetchActiveBudgets(
      currentMonth,
      currentYear,
    )) as unknown as DashboardBudget[];

    let totalBudgetedMinor = 0;
    let remainingBudgetMinorSum = 0;

    for (const b of budgets) {
      const budgetAmountMinor = Math.round(Number(b.amount || 0) * 100);
      totalBudgetedMinor += budgetAmountMinor;

      // Spent on user's allocations in this category this month (refunds net off category spend)
      const rawCategorySpentMinor = transactions
        .filter(
          (t) =>
            (t.type === 'expense' || t.type === 'refund') &&
            t.category_id === b.category_id &&
            t.date >= firstDayOfMonthStr,
        )
        .reduce((sum, t) => {
          const myAlloc = allocations.find(
            (a) => a.transaction_id === t.id && a.user_id === currentUserId,
          );
          const allocMinor = Number(myAlloc?.amount_minor || 0);
          return t.type === 'refund' ? sum - allocMinor : sum + allocMinor;
        }, 0);
      const categorySpentMinor = Math.max(0, rawCategorySpentMinor);

      const remainingBudgetMinor = Math.max(
        0,
        budgetAmountMinor - categorySpentMinor,
      );
      remainingBudgetMinorSum += remainingBudgetMinor;
    }

    const totalBudgeted = totalBudgetedMinor / 100;
    const remainingReservedBudgets = remainingBudgetMinorSum / 100;

    // 7. Fetch Recurring Expenses
    const recurring =
      (await this.transactionsRepository.fetchActiveRecurring()) as unknown as DashboardRecurring[];

    const totalRecurring = recurring
      .filter((r) => r.type === 'expense')
      .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

    // 8. Compute Safe to Spend (Precision Formula)
    // Safe-to-Spend = Eligible Spending Balances - Remaining Reserved Budgets - Upcoming Bills - User Buffer
    const safeToSpend =
      safeToSpendBalance -
      remainingReservedBudgets -
      totalRecurring -
      minimumSafeBuffer;

    // 9. Compute Budget Health
    const spentRatio = totalBudgeted > 0 ? monthlyExpenses / totalBudgeted : 0;
    const budgetHealth =
      totalBudgeted > 0
        ? Math.max(0, Math.min(100, Math.round((1 - spentRatio) * 100)))
        : 100;

    // 10. Compute Payday Metrics
    const { daysUntilPayday, paydayProgress, nextPaydayDate } =
      this.calculatePaydayMetrics(now, paydayDay);

    // 11. Fetch Recent Transactions
    const recentTransactions = await this.transactionsRepository.getAll({
      limit: 5,
    });

    // 12. Calculate Symmetrical Who-Owes-Who Debt from Allocations & Settlements
    let expenseContributionBalanceMinor = 0;

    for (const tx of transactions) {
      if (tx.type !== 'expense' && tx.type !== 'refund') continue;

      const txAllocations = allocations.filter(
        (a) => a.transaction_id === tx.id,
      );
      const partnerAlloc =
        txAllocations.find((a) => a.user_id === partnerId)?.amount_minor || 0;
      const myAlloc =
        txAllocations.find((a) => a.user_id === currentUserId)?.amount_minor ||
        0;

      const payerId = tx.paid_by_id;
      const direction = tx.type === 'refund' ? -1 : 1;

      if (payerId === currentUserId) {
        // Expense: partner owes me their share (+); Refund received by me: nets off what partner owes me (-)
        expenseContributionBalanceMinor += direction * Number(partnerAlloc);
      } else if (partnerId && payerId === partnerId) {
        // Expense: I owe partner my share (-); Refund received by partner: nets off what I owe partner (+)
        expenseContributionBalanceMinor -= direction * Number(myAlloc);
      }
    }

    // Query Settlements in canonical settlements table
    const settlements =
      (await this.transactionsRepository.fetchSettlements()) as unknown as SettlementItem[];

    const settlementsPaidByMeMinor = settlements
      .filter(
        (s) => s.from_user_id === currentUserId && s.to_user_id === partnerId,
      )
      .reduce((sum, s) => sum + Number(s.amount_minor), 0);

    const settlementsPaidByPartnerMinor = settlements
      .filter(
        (s) => s.from_user_id === partnerId && s.to_user_id === currentUserId,
      )
      .reduce((sum, s) => sum + Number(s.amount_minor), 0);

    const netOwedToMeMinor =
      expenseContributionBalanceMinor +
      settlementsPaidByMeMinor -
      settlementsPaidByPartnerMinor;
    const netOwedToMe = netOwedToMeMinor / 100;

    const partnerDebt = {
      netOwedToMe,
      partnerName,
    };

    // 13. Generate AI Insights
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
              const typeLabel =
                castTx.type === 'income'
                  ? 'Income'
                  : castTx.type === 'refund'
                    ? 'Refund'
                    : 'Expense';
              return `- ${typeLabel}: £${castTx.amount} on ${castTx.date} for "${noteOrCat}" (${accName})`;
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
      partnerDebt,
    };
  }

  private calculatePaydayMetrics(
    now: Date,
    paydayDay: number,
  ): { daysUntilPayday: number; paydayProgress: number; nextPaydayDate: Date } {
    const todayYear = now.getUTCFullYear();
    const todayMonth = now.getUTCMonth();
    const todayDay = now.getUTCDate();
    const today = new Date(Date.UTC(todayYear, todayMonth, todayDay));

    const getMaxDaysInMonth = (year: number, monthIndex: number) =>
      new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

    // 1. Find Next Payday (on payday itself, nextPaydayDate is today -> 0 days left)
    let nextPaydayYear = todayYear;
    let nextPaydayMonth = todayMonth;
    let nextTargetDay = Math.min(
      paydayDay,
      getMaxDaysInMonth(nextPaydayYear, nextPaydayMonth),
    );

    if (todayDay > nextTargetDay) {
      nextPaydayMonth += 1;
      if (nextPaydayMonth > 11) {
        nextPaydayMonth = 0;
        nextPaydayYear += 1;
      }
      nextTargetDay = Math.min(
        paydayDay,
        getMaxDaysInMonth(nextPaydayYear, nextPaydayMonth),
      );
    }
    const nextPaydayDate = new Date(
      Date.UTC(nextPaydayYear, nextPaydayMonth, nextTargetDay),
    );

    // 2. Find Previous Payday (on payday itself, previous payday is last month's payday -> progress = 1.0)
    let prevPaydayYear = todayYear;
    let prevPaydayMonth = todayMonth;
    let prevTargetDay = Math.min(
      paydayDay,
      getMaxDaysInMonth(prevPaydayYear, prevPaydayMonth),
    );

    if (todayDay <= prevTargetDay) {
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
      Date.UTC(prevPaydayYear, prevPaydayMonth, prevTargetDay),
    );

    // 3. Calculate Differences (pure UTC midnight math avoids DST 23h/25h drift)
    const msInDay = 1000 * 60 * 60 * 24;
    const daysUntilPayday = Math.max(
      0,
      Math.round((nextPaydayDate.getTime() - today.getTime()) / msInDay),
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
