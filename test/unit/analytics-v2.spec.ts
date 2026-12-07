import { BadRequestException } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import {
  AnalyticsV2Input,
  calculateAnalyticsV2,
} from 'src/utils/analytics/analytics-v2.util';

const USER_ID = 'user-eduardo';

function buildBaseAnalyticsInput(
  overrides: Partial<AnalyticsV2Input> = {},
): AnalyticsV2Input {
  return {
    currentUserId: USER_ID,
    filter: 'my_share',
    cycleMode: 'calendar',
    periodStartDate: '2026-08-01',
    periodEndDate: '2026-09-01',
    todayDate: '2026-08-22',
    daysUntilPayday: 3,
    minimumSafeBufferMinor: 25000, // £250
    currentTransactions: [
      {
        id: 'tx-salary',
        user_id: USER_ID,
        account_id: 'acc-checking',
        amount_minor: 244000, // £2,440
        type: 'income',
        category_id: null,
        date: '2026-08-01',
        note: 'Acme Tech Salary',
        categories: null,
      },
      {
        id: 'tx-bills',
        user_id: USER_ID,
        account_id: 'acc-checking',
        linked_recurring_id: 'rec-octopus',
        amount_minor: 22000, // £220 fixed essential recurring
        type: 'expense',
        expense_nature: 'recurring',
        category_id: 'cat-bills',
        date: '2026-08-05',
        note: 'DD OCTOPUS ENERGY LTD',
        merchant_normalized: 'Octopus Energy',
        categories: { name: 'Bills & Utilities' },
      },
      {
        id: 'tx-groceries',
        user_id: USER_ID,
        account_id: 'acc-checking',
        amount_minor: 45000, // £450 variable essential
        type: 'expense',
        expense_nature: 'variable',
        category_id: 'cat-groceries',
        date: '2026-08-10',
        note: 'VIS TESCO STORES 2345',
        merchant_normalized: 'Tesco',
        categories: { name: 'Groceries' },
      },
      {
        id: 'tx-dining-1',
        user_id: USER_ID,
        account_id: 'acc-checking',
        amount_minor: 24000, // £240 variable discretionary (spiked vs £100 hist avg!)
        type: 'expense',
        expense_nature: 'variable',
        category_id: 'cat-dining',
        date: '2026-08-12',
        note: 'Deliveroo London',
        merchant_normalized: 'Deliveroo',
        categories: { name: 'Dining Out' },
      },
      {
        id: 'tx-dining-refund',
        user_id: USER_ID,
        account_id: 'acc-checking',
        amount_minor: 4000, // -£40 refund nets Dining Out to £200 & Deliveroo to £200
        type: 'refund',
        expense_nature: 'variable',
        category_id: 'cat-dining',
        date: '2026-08-13',
        note: 'Deliveroo Refund',
        merchant_normalized: 'Deliveroo',
        categories: { name: 'Dining Out' },
      },
      {
        id: 'tx-internal-transfer',
        user_id: USER_ID,
        account_id: 'acc-checking',
        transfer_to_account_id: 'acc-savings',
        amount_minor: 30000, // £300 internal transfer (MUST NOT count as expense!)
        type: 'transfer',
        category_id: null,
        date: '2026-08-15',
        note: 'Transfer to Savings',
        categories: null,
      },
    ],
    currentAllocations: [
      { transaction_id: 'tx-bills', user_id: USER_ID, amount_minor: 22000 },
      { transaction_id: 'tx-groceries', user_id: USER_ID, amount_minor: 45000 },
      { transaction_id: 'tx-dining-1', user_id: USER_ID, amount_minor: 24000 },
      {
        transaction_id: 'tx-dining-refund',
        user_id: USER_ID,
        amount_minor: 4000,
      },
    ],
    historicalTransactions: [
      // June 2026: £150 recurring bills + £400 groceries + £100 dining = £650
      {
        id: 'h-jun-bills',
        user_id: USER_ID,
        linked_recurring_id: 'rec-octopus',
        amount_minor: 15000,
        type: 'expense',
        expense_nature: 'recurring',
        category_id: 'cat-bills',
        date: '2026-06-05',
        categories: { name: 'Bills & Utilities' },
      },
      {
        id: 'h-jun-groc',
        user_id: USER_ID,
        amount_minor: 40000,
        type: 'expense',
        expense_nature: 'variable',
        category_id: 'cat-groceries',
        date: '2026-06-10',
        categories: { name: 'Groceries' },
      },
      {
        id: 'h-jun-dine',
        user_id: USER_ID,
        amount_minor: 10000,
        type: 'expense',
        expense_nature: 'variable',
        category_id: 'cat-dining',
        date: '2026-06-15',
        categories: { name: 'Dining Out' },
      },
      // July 2026: £150 recurring bills + £400 groceries + £100 dining = £650
      {
        id: 'h-jul-bills',
        user_id: USER_ID,
        linked_recurring_id: 'rec-octopus',
        amount_minor: 15000,
        type: 'expense',
        expense_nature: 'recurring',
        category_id: 'cat-bills',
        date: '2026-07-05',
        categories: { name: 'Bills & Utilities' },
      },
      {
        id: 'h-jul-groc',
        user_id: USER_ID,
        amount_minor: 40000,
        type: 'expense',
        expense_nature: 'variable',
        category_id: 'cat-groceries',
        date: '2026-07-10',
        categories: { name: 'Groceries' },
      },
      {
        id: 'h-jul-dine',
        user_id: USER_ID,
        amount_minor: 10000,
        type: 'expense',
        expense_nature: 'variable',
        category_id: 'cat-dining',
        date: '2026-07-15',
        categories: { name: 'Dining Out' },
      },
    ],
    historicalAllocations: [
      { transaction_id: 'h-jun-bills', user_id: USER_ID, amount_minor: 15000 },
      { transaction_id: 'h-jun-groc', user_id: USER_ID, amount_minor: 40000 },
      { transaction_id: 'h-jun-dine', user_id: USER_ID, amount_minor: 10000 },
      { transaction_id: 'h-jul-bills', user_id: USER_ID, amount_minor: 15000 },
      { transaction_id: 'h-jul-groc', user_id: USER_ID, amount_minor: 40000 },
      { transaction_id: 'h-jul-dine', user_id: USER_ID, amount_minor: 10000 },
    ],
    accounts: [
      {
        id: 'acc-checking',
        user_id: USER_ID,
        name: 'HSBC Main',
        type: 'checking',
        account_purpose: 'spending',
        balance_minor: -12000, // -£120 overdrawn!
        overdraft_limit_minor: 50000,
        included_in_safe_to_spend: true,
        is_joint: false,
      },
      {
        id: 'acc-savings',
        user_id: USER_ID,
        name: 'Chase Emergency Fund',
        type: 'savings',
        account_purpose: 'emergency_fund',
        balance_minor: 300000, // £3,000
        included_in_safe_to_spend: false,
        is_joint: false,
      },
    ],
    memberships: [
      {
        account_id: 'acc-checking',
        user_id: USER_ID,
        ownership_percentage: 100,
      },
      {
        account_id: 'acc-savings',
        user_id: USER_ID,
        ownership_percentage: 100,
      },
    ],
    debts: [
      {
        id: 'debt-barclaycard',
        user_id: USER_ID,
        creditor: 'Barclaycard 0%',
        debt_type: 'credit_card',
        repayment_structure: 'revolving',
        owner_scope: 'personal',
        original_amount_minor: 200000,
        outstanding_balance_minor: 120000, // £1,200 remaining
        apr_bps: 2490,
        promo_apr_bps: 0,
        promo_expiry_date: '2026-09-15', // 24 days away!
        min_monthly_payment_minor: 5000,
        agreed_monthly_payment_minor: 10000, // won't clear before Sep 15!
        payment_day: 10,
        status: 'active',
      },
    ],
    debtPayments: [
      {
        id: 'dp-1',
        debt_id: 'debt-barclaycard',
        user_id: USER_ID,
        payment_date: '2026-08-10',
        total_minor: 10000, // £100 debt payment (tracked separately from consumption spend!)
      },
    ],
    savingGoals: [
      {
        id: 'goal-ef',
        user_id: USER_ID,
        name: 'Emergency Fund',
        target_amount: 6000,
        current_amount: 3000,
        is_shared: false,
        goal_type: 'emergency_fund',
        monthly_contribution_minor: 50000, // £500/mo planned target
        linked_account_id: 'acc-savings',
        is_protected: true,
      },
    ],
    savingContributions: [
      // Two emergency withdrawals in trailing 90 days + only £200 net saved in August -> shortfall & repeated withdrawal!
      {
        id: 'sc-1',
        goal_id: 'goal-ef',
        user_id: USER_ID,
        amount_minor: -10000,
        reason_kind: 'ordinary_spending_cover',
        created_at: '2026-07-10T10:00:00.000Z',
      },
      {
        id: 'sc-2',
        goal_id: 'goal-ef',
        user_id: USER_ID,
        amount_minor: -10000,
        reason_kind: 'ordinary_spending_cover',
        created_at: '2026-08-05T10:00:00.000Z',
      },
      {
        id: 'sc-3',
        goal_id: 'goal-ef',
        user_id: USER_ID,
        amount_minor: 30000,
        reason_kind: 'goal_transfer',
        created_at: '2026-08-15T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('Analytics v2 Breakdowns & Factual Insights (Milestone 9.1)', () => {
  it('computes all 9 cash-flow breakdowns accurately in integer pence with refund netting and transfer exclusion', () => {
    const result = calculateAnalyticsV2(buildBaseAnalyticsInput());

    // Backwards-compatible summary (transfers excluded, £40 Deliveroo refund netted!)
    expect(result.summary.totalIncome).toBe(2440);
    expect(result.summary.totalExpense).toBe(870); // £220 bills + £450 groceries + (£240 - £40) dining
    expect(result.summary.netBalance).toBe(1570);

    // 1. Fixed vs Variable
    expect(result.fixedVsVariable.fixedMinor).toBe(22000); // £220
    expect(result.fixedVsVariable.variableMinor).toBe(65000); // £450 + £200
    expect(
      result.fixedVsVariable.fixedPercent +
        result.fixedVsVariable.variablePercent,
    ).toBeCloseTo(100, 1);

    // 2. Essential vs Discretionary
    expect(result.essentialVsDiscretionary.essentialMinor).toBe(67000); // £220 bills + £450 groceries
    expect(result.essentialVsDiscretionary.discretionaryMinor).toBe(20000); // £200 net dining

    // 3. Top Merchants (refund netted cleanly on Deliveroo!)
    expect(result.topMerchants[0]).toMatchObject({
      merchant: 'Tesco',
      totalMinor: 45000,
      primaryCategory: 'Groceries',
    });
    expect(result.topMerchants[1]).toMatchObject({
      merchant: 'Octopus Energy',
      totalMinor: 22000,
    });
    expect(result.topMerchants[2]).toMatchObject({
      merchant: 'Deliveroo',
      totalMinor: 20000, // £240 - £40 refund!
    });

    // 4–7. Average Spend, Debt Repayments, Actual Net Savings & Net Cash Flow
    expect(result.cashFlowSummary.averageMonthlySpendMinor).toBe(65000); // (£650 + £650) / 2
    expect(result.cashFlowSummary.spendVsAverageDeltaMinor).toBe(22000); // £870 - £650
    expect(result.cashFlowSummary.monthlyDebtRepaymentsMinor).toBe(10000); // £100
    expect(result.cashFlowSummary.actualNetSavingsMinor).toBe(20000); // +£300 - £100 in Aug
    expect(result.cashFlowSummary.plannedMonthlySavingsMinor).toBe(50000); // £500
    expect(result.cashFlowSummary.netCashFlowMinor).toBe(
      244000 - 87000 - 10000,
    );

    // 8. Net Financial Position (-£120 spendable + £3,000 savings - £1,200 debt = £1,680)
    expect(result.netFinancialPosition).toMatchObject({
      liquidSpendableMinor: -12000,
      totalSavingsMinor: 300000,
      totalDebtMinor: 120000,
      netPositionMinor: 168000,
      netPosition: 1680,
    });

    // 9. Recurring Expense Change Trend (£220 vs £150 prior avg = +£70 / +46.7% rising)
    expect(result.recurringTrend).toMatchObject({
      currentRecurringMinor: 22000,
      previousAverageRecurringMinor: 15000,
      changeMinor: 7000,
      direction: 'rising',
    });
  });

  it('surfaces all 7 factual, explainable, emoji-free insights without arbitrary health scores (Rule F13)', () => {
    const result = calculateAnalyticsV2(buildBaseAnalyticsInput());
    const kinds = new Set(result.insights.map((i) => i.kind));

    expect(kinds.has('pre_payday_low_balance')).toBe(true);
    expect(kinds.has('overdraft_usage')).toBe(true);
    expect(kinds.has('repeated_emergency_withdrawal')).toBe(true);
    expect(kinds.has('rising_recurring_commitments')).toBe(true);
    expect(kinds.has('upcoming_promo_expiry')).toBe(true);
    expect(kinds.has('category_spike')).toBe(true);
    expect(kinds.has('savings_shortfall_risk')).toBe(true);

    // Strictly factual, non-judgmental copy with zero emojis and no arbitrary health score
    const emojiRegex = /\p{Extended_Pictographic}/u;
    for (const insight of result.insights) {
      expect(emojiRegex.test(insight.title)).toBe(false);
      expect(emojiRegex.test(insight.summary)).toBe(false);
      expect(insight.explanation.length).toBeGreaterThan(10);
    }
    expect('healthScore' in result).toBe(false);
  });

  it('does NOT trigger false distress alerts for healthy on-track 0% instalment plans (Rule F13)', () => {
    const result = calculateAnalyticsV2(
      buildBaseAnalyticsInput({
        daysUntilPayday: 15,
        accounts: [
          {
            id: 'acc-checking',
            user_id: USER_ID,
            name: 'HSBC Main',
            type: 'checking',
            account_purpose: 'spending',
            balance_minor: 150000, // £1,500 healthy balance
            overdraft_limit_minor: 50000,
            included_in_safe_to_spend: true,
            is_joint: false,
          },
          {
            id: 'acc-savings',
            user_id: USER_ID,
            name: 'Chase Emergency Fund',
            type: 'savings',
            account_purpose: 'emergency_fund',
            balance_minor: 300000,
            included_in_safe_to_spend: false,
            is_joint: false,
          },
        ],
        debts: [
          {
            id: 'debt-0pct-sofa',
            user_id: USER_ID,
            creditor: 'DFS 0% Finance',
            debt_type: 'interest_free_instalment',
            repayment_structure: 'fixed_term',
            owner_scope: 'personal',
            original_amount_minor: 120000,
            outstanding_balance_minor: 60000,
            apr_bps: 0,
            promo_apr_bps: 0,
            promo_expiry_date: null,
            min_monthly_payment_minor: 10000,
            agreed_monthly_payment_minor: 10000,
            expected_completion_date: '2027-02-15',
            status: 'active',
          },
          {
            id: 'debt-0pct-phone',
            user_id: USER_ID,
            creditor: 'Apple 0% Instalments',
            debt_type: 'interest_free_instalment',
            repayment_structure: 'fixed_term',
            owner_scope: 'personal',
            original_amount_minor: 96000,
            outstanding_balance_minor: 48000,
            apr_bps: 0,
            promo_apr_bps: 0,
            promo_expiry_date: null,
            min_monthly_payment_minor: 4000,
            agreed_monthly_payment_minor: 4000,
            expected_completion_date: '2027-08-15',
            status: 'active',
          },
        ],
        savingContributions: [
          {
            id: 'sc-ok',
            goal_id: 'goal-ef',
            user_id: USER_ID,
            amount_minor: 50000,
            reason_kind: 'goal_transfer',
            created_at: '2026-08-15T10:00:00.000Z',
          },
        ],
      }),
    );

    expect(
      result.insights.some((i) => i.kind === 'upcoming_promo_expiry'),
    ).toBe(false);
    expect(result.insights.some((i) => i.kind === 'overdraft_usage')).toBe(
      false,
    );
    expect(
      result.insights.some((i) => i.kind === 'repeated_emergency_withdrawal'),
    ).toBe(false);
    expect(
      result.insights.some((i) => i.kind === 'savings_shortfall_risk'),
    ).toBe(false);
  });

  it('supports payday cycle_mode and rejects invalid filter/cycle_mode in AnalyticsService', async () => {
    const queryBuilder = {
      select: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      lt: jest.fn().mockResolvedValue({ data: [], error: null }),
    };

    const supabaseSvc = {
      getClient: jest.fn(() => ({
        auth: {
          getUser: jest
            .fn()
            .mockResolvedValue({ data: { user: { id: USER_ID } } }),
        },
        from: jest.fn(() => queryBuilder),
      })),
    } as unknown as SupabaseService;

    const userRepo = {
      fetchUserProfile: jest.fn().mockResolvedValue({
        payday_day: 25,
        minimum_safe_buffer: 250,
        payday_weekend_adjustment: 'none',
      }),
    } as unknown as UserRepository;

    const txRepo = {
      fetchAllocations: jest.fn().mockResolvedValue([]),
      fetchActiveRecurring: jest.fn().mockResolvedValue([]),
    } as unknown as TransactionsRepository;

    const service = new AnalyticsService(supabaseSvc, userRepo, txRepo);

    await expect(
      service.getAnalytics('8', '2026', 'invalid_filter'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.getAnalytics('8', '2026', 'combined', 'invalid_cycle'),
    ).rejects.toThrow(BadRequestException);

    const paydayResult = await service.getAnalytics(
      undefined,
      undefined,
      'my_share',
      'payday',
      new Date('2026-08-10T12:00:00.000Z'),
    );

    expect(paydayResult.period).toEqual({
      cycleMode: 'payday',
      filter: 'my_share',
      startDate: '2026-07-25',
      endDate: '2026-08-25',
    });
    expect(queryBuilder.gte).toHaveBeenCalledWith('date', '2026-07-25');
    expect(queryBuilder.lt).toHaveBeenCalledWith('date', '2026-08-25');
  });
});
