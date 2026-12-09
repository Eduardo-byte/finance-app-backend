import { Injectable, Optional } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/ai/services/ai.service';
import { AiCredentialsService } from 'src/ai/services/ai-credentials.service';
import { buildDashboardInsightsPrompt } from '../../ai/core/prompts';
import { UserRepository } from 'src/repositories/user/user.repository';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { SavingsRepository } from 'src/repositories/savings/savings.repository';
import {
  calculateDebtPortfolioSummary,
  calculateUpcomingDebtPaymentsBeforePaydayMinor,
} from 'src/utils/debts/debt-calculations.util';
import { calculateSavingsResilience } from 'src/utils/savings/savings-resilience.util';
import { normalizeRecurringToMonthlyMinor } from 'src/utils/accounts/account-eligibility.util';
import {
  addUtcDays,
  calculateFinancialCycleWindow,
  formatUtcDate,
  parseUtcDate,
  PaydayWeekendAdjustment,
  ReportingCycleMode,
  VALID_PAYDAY_WEEKEND_ADJUSTMENTS,
  VALID_REPORTING_CYCLE_MODES,
} from 'src/utils/common/payday-cycle.util';
import {
  calculateSafeToSpendV2,
  DashboardViewMode,
  SafeToSpendAccountInput,
  SafeToSpendAllocationInput,
  SafeToSpendBudgetInput,
  SafeToSpendRecurringInput,
  SafeToSpendTransactionInput,
} from 'src/utils/dashboard/safe-to-spend.util';

export interface DashboardSummaryOptions {
  view?: DashboardViewMode;
  cycle?: ReportingCycleMode;
  plannedSavingsContributionMinor?: number;
  upcomingDebtPaymentsMinor?: number;
  remainingPlannedExpensesMinor?: number;
}

interface SettlementItem {
  from_user_id: string;
  to_user_id: string;
  amount_minor: number;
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
    @Optional()
    private readonly incomeSourcesRepository?: IncomeSourcesRepository,
    @Optional()
    private readonly debtsRepository?: DebtsRepository,
    @Optional()
    private readonly savingsRepository?: SavingsRepository,
    @Optional()
    private readonly aiCredentialsService?: AiCredentialsService,
  ) {
    // Initialized
  }

  async getDashboardSummary(
    skipAi = true,
    options: DashboardSummaryOptions = {},
  ): Promise<any> {
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth() + 1;
    const viewMode: DashboardViewMode = options.view ?? 'personal';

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

    // 2. Fetch User Profile & Active Income Sources (strictly isolated by Personal vs Household view — Rule F4)
    const [profile, incomeSources] = await Promise.all([
      this.userRepository.fetchUserProfile(currentUserId),
      this.incomeSourcesRepository
        ? this.incomeSourcesRepository.getAll(
            currentUserId,
            viewMode === 'household',
          )
        : Promise.resolve([]),
    ]);

    const activePrimaryOwnIncome =
      incomeSources.find(
        (src) =>
          src.user_id === currentUserId && src.is_primary && src.is_active,
      ) ?? null;

    const paydayDay =
      activePrimaryOwnIncome?.payday_day ?? profile?.payday_day ?? 1;
    const minimumSafeBuffer = Number(profile?.minimum_safe_buffer ?? 0);
    const minimumSafeBufferMinor = Math.max(
      0,
      Math.round(minimumSafeBuffer * 100),
    );

    const rawWeekendAdjustment =
      activePrimaryOwnIncome?.weekend_adjustment ??
      profile?.payday_weekend_adjustment ??
      'none';
    const paydayWeekendAdjustment: PaydayWeekendAdjustment =
      VALID_PAYDAY_WEEKEND_ADJUSTMENTS.has(rawWeekendAdjustment)
        ? (rawWeekendAdjustment as PaydayWeekendAdjustment)
        : 'none';

    let cycleMode: ReportingCycleMode = 'calendar';
    if (options.cycle && VALID_REPORTING_CYCLE_MODES.has(options.cycle)) {
      cycleMode = options.cycle;
    } else if (
      profile?.reporting_cycle_mode &&
      VALID_REPORTING_CYCLE_MODES.has(profile.reporting_cycle_mode)
    ) {
      cycleMode = profile.reporting_cycle_mode as ReportingCycleMode;
    }

    const cycleWindow = calculateFinancialCycleWindow({
      now,
      paydayDay,
      weekendAdjustment: paydayWeekendAdjustment,
      cycleMode,
      manualNextPaydayDate: activePrimaryOwnIncome?.next_expected_date ?? null,
    });

    const expectedNextPaydayIncomeMinor = incomeSources
      .filter((src) => src.is_active)
      .reduce(
        (sum, src) =>
          sum +
          normalizeRecurringToMonthlyMinor(
            Number(src.expected_amount_minor || 0),
            src.frequency,
          ),
        0,
      );

    // 3. Fetch Accounts, Memberships, Transactions, Allocations, Budgets & Recurring Bills
    const accounts =
      (await this.accountsRepository.fetchAccountsWithBalances()) as unknown as SafeToSpendAccountInput[];

    const accountIds = accounts.map((a) => a.id);
    const memberships =
      await this.accountsRepository.fetchAccountMemberships(accountIds);

    const transactions =
      (await this.transactionsRepository.getAll()) as unknown as SafeToSpendTransactionInput[];

    const txIds = transactions.map((t) => t.id);
    const allocations = (await this.transactionsRepository.fetchAllocations(
      txIds,
    )) as unknown as SafeToSpendAllocationInput[];

    const budgets = (await this.budgetsRepository.fetchActiveBudgets(
      currentMonth,
      currentYear,
    )) as unknown as SafeToSpendBudgetInput[];

    const recurring =
      (await this.transactionsRepository.fetchActiveRecurring()) as unknown as SafeToSpendRecurringInput[];

    // 3b. Active Debts & Current-Cycle Repayments (Safe-to-Spend v2 integration & dashboard debtSummary)
    const todayDate = formatUtcDate(now);
    const activeAndHistoricalDebts = this.debtsRepository
      ? await this.debtsRepository.getAll(
          currentUserId,
          viewMode === 'household',
        )
      : [];
    const cycleDebtPayments = this.debtsRepository
      ? await this.debtsRepository.getPaymentsSince(cycleWindow.cycleStartDate)
      : [];
    const scopedDebts =
      viewMode === 'personal'
        ? activeAndHistoricalDebts.filter((d) => d.user_id === currentUserId)
        : activeAndHistoricalDebts;

    const computedUpcomingDebtPaymentsMinor =
      options.upcomingDebtPaymentsMinor !== undefined
        ? options.upcomingDebtPaymentsMinor
        : calculateUpcomingDebtPaymentsBeforePaydayMinor(
            scopedDebts,
            cycleDebtPayments,
            cycleWindow.cycleStartDate,
            cycleWindow.nextPaydayDate,
            todayDate,
          );

    const portfolioDebtSummary = calculateDebtPortfolioSummary(
      activeAndHistoricalDebts,
      viewMode,
      currentUserId,
      todayDate,
    );

    // 3c. Savings & Emergency Fund Resilience Summary (PRD Section 5.1 emergencyFundMonths)
    let savingsResilienceSummary: {
      totalSavings: number;
      protectedSavings: number;
      allocatedSavings: number;
      unallocatedSavings: number;
      emergencyFundCoverageMonths: number | null;
      repeatedEmergencyWithdrawalDetected: boolean;
      resilienceNotice: string | null;
    } | null = null;

    if (this.savingsRepository) {
      const lookbackIso = `${formatUtcDate(addUtcDays(parseUtcDate(todayDate)!, -95))}T00:00:00.000Z`;
      const [savingGoals, savingContributions] = await Promise.all([
        this.savingsRepository.getAll(),
        this.savingsRepository.getContributionsSince(lookbackIso),
      ]);
      const resilience = calculateSavingsResilience({
        viewMode,
        currentUserId,
        todayDate,
        goals: savingGoals,
        contributions: savingContributions,
        accounts: accounts,
        memberships,
        recurringBills: recurring,
        budgets: budgets,
        monthlyDebtCommitmentsMinor:
          portfolioDebtSummary.monthlyDebtCommitmentsMinor,
      });
      savingsResilienceSummary = {
        totalSavings: resilience.totalSavings,
        protectedSavings: resilience.protectedSavings,
        allocatedSavings: resilience.allocatedSavings,
        unallocatedSavings: resilience.unallocatedSavings,
        emergencyFundCoverageMonths: resilience.emergencyFundCoverageMonths,
        repeatedEmergencyWithdrawalDetected:
          resilience.repeatedEmergencyWithdrawalDetected,
        resilienceNotice: resilience.resilienceNotice,
      };
    }

    // 4. Compute Safe-to-Spend v2 (Rules F1, F4, F5, F8, F9)
    const v2 = calculateSafeToSpendV2({
      viewMode,
      currentUserId,
      cycleWindow,
      accounts,
      memberships,
      transactions,
      allocations,
      recurringBills: recurring,
      budgets,
      minimumSafeBufferMinor,
      expectedNextPaydayIncomeMinor,
      plannedSavingsContributionMinor:
        options.plannedSavingsContributionMinor ?? 0,
      upcomingDebtPaymentsMinor: computedUpcomingDebtPaymentsMinor,
      remainingPlannedExpensesMinor: options.remainingPlannedExpensesMinor ?? 0,
    });

    const {
      totalBalance,
      safeToSpendBalance,
      excludedNonSpendableBalance,
      cycleIncome: monthlyIncome,
      cycleExpenses: monthlyExpenses,
      safeToSpendToday: safeToSpend,
      liquidityMetrics,
    } = v2;
    const totalBudgeted = liquidityMetrics.totalBudgeted;
    const totalRecurring = v2.outstandingBills;

    // 5. Fetch Recent Transactions
    const recentTransactions = await this.transactionsRepository.getAll({
      limit: 5,
    });

    // 6. Calculate Symmetrical Who-Owes-Who Debt from Reimbursable Splits & Settlements (Rule F3)
    //    Agreed household responsibilities and personal expenses accrue £0 partner debt.
    let expenseContributionBalanceMinor = 0;

    for (const tx of transactions) {
      if (tx.type !== 'expense' && tx.type !== 'refund') continue;
      if (tx.responsibility_type !== 'reimbursable_split') continue;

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

    // 7. Generate Insights (100% deterministic & factual by default; optional AI only when explicitly requested)
    const insights: string[] = [];
    const pageInsights: Record<string, string> = {
      accounts:
        'Keep spending accounts separate from protected savings and credit limits for accurate liquidity.',
      budgets:
        'Track category caps across your cycle without double-counting recurring bills.',
      transactions:
        'Review recent spending, refunds, and agreed vs reimbursable household splits.',
      analytics:
        'Compare your spending by category and nature across personal and household views.',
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
                    : castTx.type === 'transfer'
                      ? 'Transfer'
                      : castTx.type === 'settlement'
                        ? 'Settlement'
                        : 'Expense';
              return `- ${typeLabel}: £${castTx.amount} on ${castTx.date} for "${noteOrCat}" (${accName})`;
            })
            .join('\n') || 'No recent transactions';

        const formattedBills =
          recurring
            ?.map(
              (r) =>
                `- Bill: £${r.amount} (${r.frequency || 'monthly'}), Next due: ${
                  r.next_run_date || 'N/A'
                }`,
            )
            .join('\n') || 'No recurring bills';

        const systemPrompt = buildDashboardInsightsPrompt();

        const userPrompt = `
Here is my current financial status (${viewMode} view, ${cycleMode} cycle):
- Available cash today: £${v2.availableCashToday.toFixed(2)}
- Committed before payday: £${v2.committedBeforePayday.toFixed(2)}
- Safe to Spend today: £${v2.safeToSpendToday.toFixed(2)}
- Projected balance before payday: £${v2.projectedBeforePayday.toFixed(2)}
- Projected balance after payday: £${v2.projectedAfterPayday.toFixed(2)}
- Income logged this cycle: £${monthlyIncome.toFixed(2)}
- Expenses logged this cycle: £${monthlyExpenses.toFixed(2)}
- Budget utilization: ${liquidityMetrics.budgetUtilizationPercent}% (£${liquidityMetrics.budgetSpent.toFixed(2)} of £${totalBudgeted.toFixed(2)})
- Unpaid bills before payday: £${totalRecurring.toFixed(2)}

Recent transactions:
${formattedTransactions}

Upcoming recurring bills:
${formattedBills}
`;

        const authUser = this.aiCredentialsService
          ? await this.supabaseService
              .getClient()
              .auth.getUser()
              .catch(() => null)
          : null;
        const callerId = authUser?.data?.user?.id;
        const policy =
          this.aiCredentialsService && callerId
            ? await this.aiCredentialsService.resolveExecutionPolicy(callerId)
            : undefined;

        const { responseText, providerUsed } = policy
          ? await this.aiService.getAiCompletion(
              systemPrompt,
              userPrompt,
              'local',
              undefined,
              undefined,
              { policy },
            )
          : await this.aiService.getAiCompletion(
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

    // Factual, calm deterministic insights (Rule F13 — no arbitrary scores, no emojis)
    if (!aiInsightsGenerated) {
      if (accounts.length === 0) {
        insights.push(
          'Add your spending and savings accounts to see your live Safe to Spend breakdown.',
        );
      } else {
        if (liquidityMetrics.projectedOverdraftRisk) {
          insights.push(
            `Projected cash before payday on ${cycleWindow.nextPaydayDate} is -£${Math.abs(v2.projectedBeforePayday).toFixed(2)} after £${v2.committedBeforePayday.toFixed(2)} in remaining commitments.`,
          );
        } else if (!liquidityMetrics.isBufferProtected) {
          insights.push(
            `Remaining commitments bring your projected balance £${liquidityMetrics.bufferShortfall.toFixed(2)} below your £${minimumSafeBuffer.toFixed(2)} safety buffer before ${cycleWindow.nextPaydayDate}.`,
          );
        } else {
          insights.push(
            `You have £${v2.safeToSpendToday.toFixed(2)} safe to spend before ${cycleWindow.nextPaydayDate} with £${v2.committedBeforePayday.toFixed(2)} reserved for remaining commitments.`,
          );
        }

        if (totalBudgeted > 0) {
          insights.push(
            `You have used ${liquidityMetrics.budgetUtilizationPercent}% (£${liquidityMetrics.budgetSpent.toFixed(2)} of £${totalBudgeted.toFixed(2)}) of your category budgets this cycle.`,
          );
        } else if (monthlyIncome === 0 && monthlyExpenses === 0) {
          insights.push(
            'No income or expenses have been recorded in the current cycle yet.',
          );
        }

        if (excludedNonSpendableBalance > 0) {
          insights.push(
            `£${excludedNonSpendableBalance.toFixed(2)} in savings or protected accounts is excluded from Safe to Spend.`,
          );
        }
      }
    }

    const upcomingBills = recurring
      .filter(
        (r) =>
          r.type === 'expense' &&
          (viewMode === 'household' ||
            r.user_id === undefined ||
            r.user_id === currentUserId),
      )
      .map((r) => ({
        id: r.id,
        name: r.note || 'Recurring Bill',
        amount: r.amount,
        dueDate: r.next_run_date || '',
        frequency: r.frequency || 'monthly',
      }))
      .sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
      )
      .slice(0, 3);

    return {
      viewMode,
      cycleWindow,
      // Backwards-compatible summary fields
      totalBalance,
      safeToSpendBalance,
      excludedNonSpendableBalance,
      monthlyIncome,
      monthlyExpenses,
      safeToSpend,
      // Safe-to-Spend v2 — 5 Distinct Metrics + Expandable Breakdown
      availableCashToday: v2.availableCashToday,
      committedBeforePayday: v2.committedBeforePayday,
      safeToSpendToday: v2.safeToSpendToday,
      projectedBeforePayday: v2.projectedBeforePayday,
      projectedAfterPayday: v2.projectedAfterPayday,
      safeToSpendBreakdown: v2.safeToSpendBreakdown,
      liquidityMetrics,
      // Payday countdown
      daysUntilPayday: cycleWindow.daysUntilPayday,
      paydayProgress: cycleWindow.paydayProgress,
      nextPaydayDate: cycleWindow.nextPaydayDate,
      // Insights & lists
      insights,
      pageInsights,
      upcomingBills,
      recentTransactions,
      partnerDebt,
      debtSummary: {
        activeCount: portfolioDebtSummary.activeCount,
        totalOutstanding: portfolioDebtSummary.totalOutstanding,
        monthlyDebtCommitments: portfolioDebtSummary.monthlyDebtCommitments,
        upcomingPromoDeadlines: portfolioDebtSummary.upcomingPromoDeadlines,
        upcomingPayoffMilestones: portfolioDebtSummary.upcomingPayoffMilestones,
      },
      emergencyFundMonths:
        savingsResilienceSummary?.emergencyFundCoverageMonths ?? null,
      savingsResilienceSummary,
    };
  }

  private calculatePaydayMetrics(
    now: Date,
    paydayDay: number,
    weekendAdjustment: PaydayWeekendAdjustment = 'none',
  ): { daysUntilPayday: number; paydayProgress: number; nextPaydayDate: Date } {
    const window = calculateFinancialCycleWindow({
      now,
      paydayDay,
      weekendAdjustment,
      cycleMode: 'payday',
    });

    return {
      daysUntilPayday: window.daysUntilPayday,
      paydayProgress: window.paydayProgress,
      nextPaydayDate: parseUtcDate(window.nextPaydayDate) ?? now,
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
