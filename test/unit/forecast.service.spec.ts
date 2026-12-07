import { BadRequestException } from '@nestjs/common';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { CalendarRepository } from 'src/repositories/calendar/calendar.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { SavingsRepository } from 'src/repositories/savings/savings.repository';
import { TemporaryBudgetsRepository } from 'src/repositories/temporary-budgets/temporary-budgets.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { ForecastService } from 'src/services/forecast/forecast.service';
import {
  calculateCashflowForecast,
  ForecastInput,
} from 'src/utils/forecast/forecast.util';

const USER_ID = 'user-eduardo';
const PARTNER_ID = 'user-monica';

/**
 * Builds the PRD Section 7.2 / Section 19 mandatory deterministic acceptance fixture.
 * Values live strictly in test fixtures (never hardcoded in production).
 */
function buildSection19Fixture(
  overrides: Partial<ForecastInput> = {},
): ForecastInput {
  return {
    viewMode: 'personal',
    mode: 'expected',
    currentUserId: USER_ID,
    startDate: '2026-08-01',
    months: 24,
    includeDaily: true,
    minimumSafeBufferMinor: 25000, // £250.00
    savingsContributionDay: 28,
    accounts: [
      {
        id: 'acc-checking',
        user_id: USER_ID,
        name: 'HSBC Main',
        type: 'checking',
        account_purpose: 'spending',
        balance_minor: 200000, // £2,000.00
        included_in_safe_to_spend: true,
        is_joint: false,
      },
      {
        id: 'acc-savings',
        user_id: USER_ID,
        name: 'Chase Savings',
        type: 'savings',
        account_purpose: 'emergency_fund',
        balance_minor: 380000, // £3,800.00
        included_in_safe_to_spend: false,
        is_joint: false,
      },
      {
        id: 'acc-partner-checking',
        user_id: PARTNER_ID,
        name: 'Monzo Private',
        type: 'checking',
        account_purpose: 'spending',
        balance_minor: 150000, // £1,500.00
        included_in_safe_to_spend: true,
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
      {
        account_id: 'acc-partner-checking',
        user_id: PARTNER_ID,
        ownership_percentage: 100,
      },
    ],
    incomeSources: [
      {
        id: 'inc-user-salary',
        user_id: USER_ID,
        account_id: 'acc-checking',
        name: 'Primary Salary',
        expected_amount_minor: 244000, // £2,440.00
        frequency: 'monthly',
        payday_day: 25,
        weekend_adjustment: 'none',
        next_expected_date: '2026-08-25',
        is_household_visible: true,
        is_active: true,
      },
      {
        id: 'inc-partner-salary',
        user_id: PARTNER_ID,
        account_id: 'acc-partner-checking',
        name: 'Partner Salary',
        expected_amount_minor: 220000, // £2,200.00 (excluded in Personal view!)
        frequency: 'monthly',
        payday_day: 25,
        weekend_adjustment: 'none',
        next_expected_date: '2026-08-25',
        is_household_visible: true,
        is_active: true,
      },
    ],
    recurringBills: [
      {
        id: 'rec-user-household-bills',
        user_id: USER_ID,
        account_id: 'acc-checking',
        category_id: 'cat-bills',
        amount: 710.73, // £710.73 agreed household bills paid by user
        type: 'expense',
        note: 'Agreed Household Bills',
        frequency: 'monthly',
        next_run_date: '2026-08-05',
        is_active: true,
        is_shared: true,
        responsibility_type: 'agreed_responsibility',
        event_type: 'direct_debit',
      },
      {
        id: 'rec-user-personal-subs',
        user_id: USER_ID,
        account_id: 'acc-checking',
        category_id: 'cat-subs',
        amount: 28.77, // £28.77 + £127.23 personal loan = £156.00 personal commitments
        type: 'expense',
        note: 'Personal Commitments (Mobile & Gym)',
        frequency: 'monthly',
        next_run_date: '2026-08-10',
        is_active: true,
        is_shared: false,
        responsibility_type: 'personal',
        event_type: 'direct_debit',
      },
      {
        id: 'rec-partner-rent',
        user_id: PARTNER_ID,
        account_id: 'acc-partner-checking',
        category_id: 'cat-rent',
        amount: 1200.0, // £1,200.00 partner-paid rent (excluded in Personal view!)
        type: 'expense',
        note: 'Partner Paid Rent',
        frequency: 'monthly',
        next_run_date: '2026-08-01',
        is_active: true,
        is_shared: true,
        responsibility_type: 'agreed_responsibility',
        event_type: 'standing_order',
      },
    ],
    budgets: [
      {
        id: 'bud-groceries',
        user_id: USER_ID,
        category_id: 'cat-groceries',
        category_name: 'Groceries',
        amount: 600.0, // £600.00
        is_shared: true,
        expense_kind: 'variable',
      },
      {
        id: 'bud-fuel',
        user_id: USER_ID,
        category_id: 'cat-fuel',
        category_name: 'Fuel',
        amount: 100.0, // £100.00
        is_shared: true,
        expense_kind: 'variable',
      },
    ],
    savingGoals: [
      {
        id: 'goal-emergency',
        user_id: USER_ID,
        name: 'Emergency Fund',
        target_amount: 10000.0,
        current_amount: 3800.0, // linked to Chase Savings (£3,800) — zero double counting
        is_shared: false,
        goal_type: 'emergency_fund',
        monthly_contribution_minor: 50000, // £500.00/mo
        linked_account_id: 'acc-savings',
        is_protected: true,
      },
    ],
    debts: [
      {
        id: 'debt-user-loan',
        user_id: USER_ID,
        creditor: 'Personal Loan',
        debt_type: 'personal_loan',
        repayment_structure: 'fixed_term',
        owner_scope: 'personal',
        outstanding_balance_minor: 12723 * 12, // 12 payments remaining: Aug 2026 .. Jul 2027
        apr_bps: 0,
        min_monthly_payment_minor: 12723,
        agreed_monthly_payment_minor: 12723, // £127.23/mo
        payment_day: 15,
        expected_completion_date: '2027-07-15',
        status: 'active',
      },
      {
        id: 'debt-partner-credit',
        user_id: PARTNER_ID,
        creditor: 'Partner Credit Plan',
        debt_type: 'interest_free_instalment',
        repayment_structure: 'fixed_term',
        owner_scope: 'household', // visible in Household view, excluded in Personal view!
        outstanding_balance_minor: 10000 * 12, // 12 payments remaining: Aug 2026 .. Jul 2027
        apr_bps: 0,
        min_monthly_payment_minor: 10000,
        agreed_monthly_payment_minor: 10000, // £100.00/mo
        payment_day: 18,
        expected_completion_date: '2027-07-18',
        status: 'active',
      },
    ],
    ...overrides,
  };
}

describe('Forecast Engine & ForecastService (Milestone 7.2)', () => {
  it('verifies PRD Section 19 Acceptance Check 5 (Personal View: exact standard month + Aug 2027 +£127.23 recovery)', () => {
    const result = calculateCashflowForecast(
      buildSection19Fixture({ viewMode: 'personal', mode: 'expected' }),
    );

    expect(result.monthsCount).toBe(24);
    expect(result.months).toHaveLength(24);
    expect(result.startDate).toBe('2026-08-01');
    expect(result.endDate).toBe('2028-07-31');

    // Starting snapshot must strictly exclude partner checking (£1,500) and partner debt (£1,200)
    expect(result.startingSnapshot.spendableBalanceMinor).toBe(200000);
    expect(result.startingSnapshot.savingsBalanceMinor).toBe(380000);
    expect(result.startingSnapshot.debtBalanceMinor).toBe(12723 * 12);
    expect(result.startingSnapshot.netFinancialPositionMinor).toBe(
      200000 + 380000 - 12723 * 12,
    );

    // Standard month (Aug 2026): exact penny assertions from PRD Section 7.2
    const aug2026 = result.months[0];
    expect(aug2026.month).toBe('2026-08');
    expect(aug2026.expectedIncomeMinor).toBe(244000); // £2,440.00 (no partner salary!)
    expect(aug2026.fixedExpensesMinor).toBe(73950); // £710.73 + £28.77 (no partner £1,200 rent!)
    expect(aug2026.debtRepaymentsMinor).toBe(12723); // £127.23 (no partner £100 credit!)
    expect(aug2026.totalFixedCommitmentsMinor).toBe(86673); // £866.73
    expect(aug2026.disposableBeforeVariableMinor).toBe(157327); // £1,573.27
    expect(aug2026.variableSpendingMinor).toBe(70000); // £600 groceries + £100 fuel
    expect(aug2026.disposableAfterVariableMinor).toBe(87327); // £873.27
    expect(aug2026.savingsContributionsMinor).toBe(50000); // £500.00
    expect(aug2026.disposableAfterSavingsMinor).toBe(37327); // £373.27

    // July 2027: final payment of user's personal loan -> loan_completion milestone emitted
    const jul2027 = result.months.find((m) => m.month === '2027-07')!;
    expect(jul2027.debtRepaymentsMinor).toBe(12723);
    expect(jul2027.closingDebtBalanceMinor).toBe(0);
    const loanCompletion = jul2027.milestones.filter(
      (ms) => ms.type === 'loan_completion',
    );
    expect(loanCompletion).toHaveLength(1);
    expect(loanCompletion[0].entityId).toBe('debt-user-loan');
    expect(loanCompletion[0].monthlyDisposableRecoveredMinor).toBe(12723);

    // August 2027: personal loan automatically stops -> disposable income increases by EXACT +£127.23 (+12,723p)!
    const aug2027 = result.months.find((m) => m.month === '2027-08')!;
    expect(aug2027.debtRepaymentsMinor).toBe(0);
    expect(aug2027.totalFixedCommitmentsMinor).toBe(73950);
    expect(aug2027.disposableBeforeVariableMinor).toBe(157327 + 12723);
    expect(aug2027.disposableAfterVariableMinor).toBe(87327 + 12723);
    expect(aug2027.disposableAfterSavingsMinor).toBe(37327 + 12723);
    expect(aug2027.disposableIncomeDeltaFromPriorMonthMinor).toBe(12723);
    expect(aug2027.disposableIncomeDeltaFromPriorMonth).toBe(127.23);

    // All months after Aug 2027 keep £0 debt repayment
    const sep2027 = result.months.find((m) => m.month === '2027-09')!;
    expect(sep2027.debtRepaymentsMinor).toBe(0);
    expect(sep2027.disposableAfterVariableMinor).toBe(87327 + 12723);
  });

  it('verifies PRD Section 19 Acceptance Check 6 (Household View: Aug 2027 +£227.23 recovery across both partners)', () => {
    const result = calculateCashflowForecast(
      buildSection19Fixture({ viewMode: 'household', mode: 'expected' }),
    );

    const jul2027 = result.months.find((m) => m.month === '2027-07')!;
    const aug2027 = result.months.find((m) => m.month === '2027-08')!;

    // Household view includes both partner incomes (£2,440 + £2,200 = £4,640) and both debts (£127.23 + £100.00 = £227.23)
    expect(jul2027.expectedIncomeMinor).toBe(244000 + 220000);
    expect(jul2027.debtRepaymentsMinor).toBe(12723 + 10000);
    expect(jul2027.closingDebtBalanceMinor).toBe(0);

    const completionMilestones = jul2027.milestones.filter(
      (ms) => ms.type === 'loan_completion',
    );
    expect(completionMilestones).toHaveLength(2);
    expect(
      completionMilestones.reduce(
        (sum, ms) => sum + (ms.monthlyDisposableRecoveredMinor || 0),
        0,
      ),
    ).toBe(22723);

    // August 2027: BOTH fixed-term commitments stop -> disposable jumps by EXACT +£227.23 (+22,723p)!
    expect(aug2027.debtRepaymentsMinor).toBe(0);
    expect(aug2027.disposableIncomeDeltaFromPriorMonthMinor).toBe(22723);
    expect(aug2027.disposableIncomeDeltaFromPriorMonth).toBe(227.23);
    expect(
      aug2027.disposableAfterVariableMinor -
        jul2027.disposableAfterVariableMinor,
    ).toBe(22723);
  });

  it('maintains 24-month balance continuity, net worth integrity, and 0p drift between daily and monthly series', () => {
    const result = calculateCashflowForecast(
      buildSection19Fixture({ viewMode: 'personal', includeDaily: true }),
    );

    expect(result.daily).toBeDefined();
    expect(result.daily!.length).toBeGreaterThanOrEqual(730);

    for (let idx = 0; idx < result.months.length; idx += 1) {
      const m = result.months[idx];

      // Continuity across consecutive months
      if (idx > 0) {
        const prev = result.months[idx - 1];
        expect(m.openingSpendableBalanceMinor).toBe(
          prev.closingSpendableBalanceMinor,
        );
        expect(m.openingSavingsBalanceMinor).toBe(
          prev.closingSavingsBalanceMinor,
        );
        expect(m.openingDebtBalanceMinor).toBe(prev.closingDebtBalanceMinor);
      }

      // Exact net financial position accounting (savings transfer never destroys net worth)
      expect(m.netFinancialPositionMinor).toBe(
        m.closingSpendableBalanceMinor +
          m.closingSavingsBalanceMinor -
          m.closingDebtBalanceMinor,
      );

      // Daily projection last day of month matches monthly closingSpendableBalanceMinor to 0p!
      const monthDaily = result.daily!.filter((d) => d.month === m.month);
      expect(monthDaily.length).toBeGreaterThan(0);
      expect(monthDaily[0].openingSpendableBalanceMinor).toBe(
        m.openingSpendableBalanceMinor,
      );
      expect(
        monthDaily[monthDaily.length - 1].closingSpendableBalanceMinor,
      ).toBe(m.closingSpendableBalanceMinor);

      // Inspectable derivation includes opening, income, commitments, variable, savings, closing
      const closingDerivation = m.derivation.find(
        (line) => line.key === 'closing_spendable',
      );
      expect(closingDerivation?.amountMinor).toBe(
        m.closingSpendableBalanceMinor,
      );
    }

    // Savings goal (£3,800 -> £10,000 at £500/mo) reaches target after 13 months (2027-08)
    const goalReached = result.milestones.find(
      (ms) => ms.type === 'savings_goal_reached',
    );
    expect(goalReached).toBeDefined();
    expect(goalReached!.month).toBe('2027-08');
  });

  it('applies explicit optimistic, expected, and conservative assumption modes deterministically', () => {
    const optimistic = calculateCashflowForecast(
      buildSection19Fixture({ mode: 'optimistic', months: 6 }),
    );
    const expected = calculateCashflowForecast(
      buildSection19Fixture({ mode: 'expected', months: 6 }),
    );
    const conservative = calculateCashflowForecast(
      buildSection19Fixture({ mode: 'conservative', months: 6 }),
    );

    // Income is never fabricated higher in optimistic mode
    expect(optimistic.months[0].expectedIncomeMinor).toBe(244000);
    expect(expected.months[0].expectedIncomeMinor).toBe(244000);
    expect(conservative.months[0].expectedIncomeMinor).toBe(244000);

    // Variable baseline (£700.00): optimistic 90% (£630), expected 100% (£700), conservative 115% (£805)
    expect(optimistic.months[0].variableSpendingMinor).toBe(63000);
    expect(expected.months[0].variableSpendingMinor).toBe(70000);
    expect(conservative.months[0].variableSpendingMinor).toBe(80500);

    expect(optimistic.endingSnapshot.spendableBalanceMinor).toBeGreaterThan(
      expected.endingSnapshot.spendableBalanceMinor,
    );
    expect(expected.endingSnapshot.spendableBalanceMinor).toBeGreaterThan(
      conservative.endingSnapshot.spendableBalanceMinor,
    );
  });

  it('models revolving 0% promo cliffs, non-destructive holiday budget overrides, and cash shortages', () => {
    const result = calculateCashflowForecast(
      buildSection19Fixture({
        months: 6,
        debts: [
          {
            id: 'debt-promo-card',
            user_id: USER_ID,
            creditor: 'Barclaycard 0%',
            debt_type: 'credit_card',
            repayment_structure: 'revolving',
            owner_scope: 'personal',
            outstanding_balance_minor: 240000, // £2,400.00
            apr_bps: 2490, // 24.90% standard APR after promo
            promo_apr_bps: 0,
            promo_expiry_date: '2026-10-20',
            min_monthly_payment_minor: 5000,
            agreed_monthly_payment_minor: 10000, // £100/mo — will NOT clear before Oct 2026!
            payment_day: 15,
            expected_completion_date: null,
            status: 'active',
          },
        ],
        temporaryBudgetPlans: [
          {
            id: 'temp-holiday-oct',
            user_id: USER_ID,
            name: 'October Holiday',
            cycle_start: '2026-10-01',
            cycle_end: '2026-10-31',
            safety_buffer_minor: 10000,
            savings_contribution_minor: 50000,
            expected_income_override_minor: null,
            fixed_commitments_override_minor: null,
            is_shared: false,
            status: 'active',
            items: [
              {
                plan_id: 'temp-holiday-oct',
                category_id: 'cat-groceries',
                label: 'Reduced Groceries',
                item_kind: 'groceries',
                planned_amount_minor: 27000, // £270 replaces £600 standard groceries
                planned_date: '2026-10-10',
                replaces_standard_category: true,
              },
              {
                plan_id: 'temp-holiday-oct',
                category_id: 'cat-fuel',
                label: 'Reduced Fuel',
                item_kind: 'fuel',
                planned_amount_minor: 4000, // £40 replaces £100 standard fuel
                planned_date: '2026-10-12',
                replaces_standard_category: true,
              },
              {
                plan_id: 'temp-holiday-oct',
                category_id: null,
                label: 'Holiday Extras',
                item_kind: 'other',
                planned_amount_minor: 5000, // £50 one-off
                planned_date: '2026-10-15',
                replaces_standard_category: false,
              },
            ],
          },
        ],
        plannedEvents: [
          {
            id: 'evt-large-repair',
            user_id: USER_ID,
            title: 'Unexpected Boiler Replacement',
            event_type: 'one_off',
            direction: 'outflow',
            amount_minor: 400000, // £4,000 outflow in Sep 2026 -> triggers cash shortage!
            due_date: '2026-09-12',
            status: 'planned',
            scope: 'shared',
          },
        ],
      }),
    );

    // Sep 2026 cash shortage detected deterministically
    const sep2026 = result.months.find((m) => m.month === '2026-09')!;
    expect(sep2026.hasCashShortage).toBe(true);
    expect(sep2026.cashShortageAmountMinor).toBeGreaterThan(0);
    expect(result.summary.firstCashShortageDate).toBe('2026-09-12');
    expect(result.cashShortages.length).toBeGreaterThan(0);

    // Oct 2026: promo_expiry milestone emitted + temporary holiday budget applied strictly to Oct 2026
    const oct2026 = result.months.find((m) => m.month === '2026-10')!;
    expect(oct2026.temporaryBudgetPlanApplied).toBe('October Holiday');
    expect(oct2026.variableSpendingMinor).toBe(31000); // £270 + £40 (standard £700 replaced!)
    expect(oct2026.oneOffPlannedExpensesMinor).toBe(5000); // £50 holiday extras
    expect(oct2026.debtInterestPaidMinor).toBe(0); // Oct 15 <= Oct 20 promo expiry -> still 0%
    const promoMilestone = oct2026.milestones.find(
      (ms) => ms.type === 'promo_expiry',
    );
    expect(promoMilestone).toBeDefined();
    expect(promoMilestone!.standardAprBps).toBe(2490);
    expect(promoMilestone!.amountMinor).toBe(220000); // £2,400 - £100 (Aug) - £100 (Sep)

    // Nov 2026: standard £700 variable budget restored untouched (Rule F11) + standard 24.90% APR interest starts!
    const nov2026 = result.months.find((m) => m.month === '2026-11')!;
    expect(nov2026.temporaryBudgetPlanApplied).toBeNull();
    expect(nov2026.variableSpendingMinor).toBe(70000);
    expect(nov2026.debtInterestPaidMinor).toBeGreaterThan(0);
    expect(nov2026.closingDebtBalanceMinor).toBeGreaterThan(0);
  });

  it('validates query parameters, enforces RLS repo scoping, and falls back to historical variable spend in ForecastService', async () => {
    const accountsRepository = {
      fetchAccountsWithBalances: jest.fn().mockResolvedValue([
        {
          id: 'acc-1',
          user_id: USER_ID,
          name: 'HSBC Main',
          type: 'checking',
          account_purpose: 'spending',
          balance_minor: 150000,
          included_in_safe_to_spend: true,
          is_joint: false,
        },
      ]),
      fetchAccountMemberships: jest.fn().mockResolvedValue([
        {
          account_id: 'acc-1',
          user_id: USER_ID,
          ownership_percentage: 100,
        },
      ]),
    } as unknown as AccountsRepository;

    const transactionsRepository = {
      getAll: jest.fn().mockResolvedValue([
        // Trailing 2 months of variable spend (£400 + £600 -> £500/mo historical average)
        {
          id: 'tx-1',
          user_id: USER_ID,
          account_id: 'acc-1',
          category_id: 'cat-food',
          linked_recurring_id: null,
          amount_minor: 40000,
          type: 'expense',
          status: 'posted',
          date: '2026-06-15',
          scope: 'shared',
        },
        {
          id: 'tx-2',
          user_id: USER_ID,
          account_id: 'acc-1',
          category_id: 'cat-food',
          linked_recurring_id: null,
          amount_minor: 60000,
          type: 'expense',
          status: 'posted',
          date: '2026-07-15',
          scope: 'shared',
        },
      ]),
      fetchActiveRecurring: jest.fn().mockResolvedValue([]),
    } as unknown as TransactionsRepository;

    const incomeSourcesRepository = {
      getAll: jest.fn().mockResolvedValue([
        {
          id: 'inc-1',
          user_id: USER_ID,
          account_id: 'acc-1',
          name: 'Salary',
          expected_amount_minor: 200000,
          frequency: 'monthly',
          payday_day: 25,
          weekend_adjustment: 'none',
          next_expected_date: '2026-08-25',
          is_household_visible: false,
          is_active: true,
        },
      ]),
    } as unknown as IncomeSourcesRepository;

    const calendarRepository = {
      findEventsInRange: jest.fn().mockResolvedValue([]),
    } as unknown as CalendarRepository;

    const budgetsRepository = {
      getAll: jest.fn().mockResolvedValue([]), // No budgets -> triggers historical average fallback!
    } as unknown as BudgetsRepository;

    const temporaryBudgetsRepository = {
      getAllPlans: jest.fn().mockResolvedValue([]),
      getItemsByPlanIds: jest.fn().mockResolvedValue([]),
    } as unknown as TemporaryBudgetsRepository;

    const savingsRepository = {
      getAll: jest.fn().mockResolvedValue([]),
    } as unknown as SavingsRepository;

    const debtsRepository = {
      getAll: jest.fn().mockResolvedValue([]),
    } as unknown as DebtsRepository;

    const userRepository = {
      fetchUserProfile: jest.fn().mockResolvedValue({
        payday_day: 25,
        minimum_safe_buffer: 300, // £300 -> 30,000p
      }),
    } as unknown as UserRepository;

    const service = new ForecastService(
      accountsRepository,
      transactionsRepository,
      incomeSourcesRepository,
      calendarRepository,
      budgetsRepository,
      temporaryBudgetsRepository,
      savingsRepository,
      debtsRepository,
      userRepository,
    );

    // Validation guards
    await expect(service.getForecast(USER_ID, { months: 0 })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.getForecast(USER_ID, { months: 48 })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.getForecast(USER_ID, { view: 'family' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.getForecast(USER_ID, { mode: 'wild' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.getForecast(USER_ID, { start_date: 'not-a-date' }),
    ).rejects.toThrow(BadRequestException);

    // Successful orchestration with historical average fallback
    const forecast = await service.getForecast(
      USER_ID,
      {
        months: 24,
        view: 'personal',
        mode: 'expected',
        start_date: '2026-08-01',
      },
      new Date('2026-08-01T00:00:00.000Z'),
    );

    expect(forecast.monthsCount).toBe(24);
    expect(forecast.minimumSafeBufferMinor).toBe(30000);
    expect(forecast.assumptions.variableBaselineSource).toBe(
      'historical_average',
    );
    expect(forecast.assumptions.monthlyVariableBaselineMinor).toBe(50000); // (£400 + £600) / 2
    expect(forecast.months[0].variableSpendingMinor).toBe(50000);
    expect(incomeSourcesRepository.getAll).toHaveBeenCalledWith(USER_ID, false);
    expect(debtsRepository.getAll).toHaveBeenCalledWith(
      USER_ID,
      false,
      'active',
    );
  });
});
