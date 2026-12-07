import { BadRequestException } from '@nestjs/common';
import { DashboardController } from 'src/controllers/dashboard/dashboard.controller';
import { SupabaseService } from 'src/db/supabase.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { AiService } from 'src/ai/services/ai.service';
import { DashboardService } from 'src/services/dashboard/dashboard.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { calculateFinancialCycleWindow } from 'src/utils/common/payday-cycle.util';
import { calculateSafeToSpendV2 } from 'src/utils/dashboard/safe-to-spend.util';
import { calculateTemporaryBudgetAffordability } from 'src/utils/budgets/temporary-budget.util';

describe('Safe-to-Spend v2 & Section 19 Exact-Penny Acceptance Suite (Milestone 4.3)', () => {
  const EDUARDO_ID = 'eduardo-uuid';
  const MONICA_ID = 'monica-uuid';
  const ACC_HSBC = 'acc-eduardo-hsbc';
  const ACC_EMERGENCY = 'acc-eduardo-emergency';
  const ACC_MONICA = 'acc-monica-monzo';
  const CAT_GROCERIES = 'cat-groceries';
  const CAT_FUEL = 'cat-fuel';
  const CAT_BILLS = 'cat-bills';
  const CAT_LOAN = 'cat-loan';
  const CAT_RENT = 'cat-rent';

  describe('Section 19 Acceptance Checks 1–4 & 7–8 (Exact Penny Fixtures)', () => {
    it('passes Checks 1–4 in Personal View: fixed £866.73, before groceries/fuel £1,573.27, after groceries/fuel £873.27, after savings £373.27, partner debt £0.00', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-06-05T10:00:00Z')); // Day after 4th payday

      const mockSupabaseService = {
        getClient: jest.fn(() => ({
          auth: {
            getUser: jest.fn().mockResolvedValue({
              data: { user: { id: EDUARDO_ID } },
              error: null,
            }),
          },
        })),
      };

      const mockUserRepo = {
        fetchHouseholdId: jest.fn().mockResolvedValue('hh-1'),
        fetchHouseholdMembers: jest
          .fn()
          .mockResolvedValue([EDUARDO_ID, MONICA_ID]),
        fetchPartnerProfile: jest
          .fn()
          .mockResolvedValue({ first_name: 'Monica', email: 'm@test.com' }),
        fetchUserProfile: jest.fn().mockResolvedValue({
          payday_day: 4,
          minimum_safe_buffer: 0,
          payday_weekend_adjustment: 'none',
          reporting_cycle_mode: 'payday',
        }),
      };

      const mockIncomeRepo = {
        getAll: jest
          .fn()
          .mockImplementation((_userId: string, includeHousehold: boolean) => {
            const own = [
              {
                id: 'inc-eduardo',
                user_id: EDUARDO_ID,
                account_id: ACC_HSBC,
                name: 'Eduardo Salary',
                expected_amount_minor: 244000, // £2,440.00
                frequency: 'monthly',
                payday_day: 4,
                weekend_adjustment: 'none',
                next_expected_date: '2026-07-04',
                is_primary: true,
                is_household_visible: false,
                is_active: true,
              },
            ];
            if (!includeHousehold) return Promise.resolve(own);
            return Promise.resolve([
              ...own,
              {
                id: 'inc-monica',
                user_id: MONICA_ID,
                account_id: ACC_MONICA,
                name: 'Monica Salary',
                expected_amount_minor: 200000, // £2,000.00 (MUST NOT appear in Personal view!)
                frequency: 'monthly',
                payday_day: 25,
                weekend_adjustment: 'none',
                next_expected_date: '2026-06-25',
                is_primary: true,
                is_household_visible: true,
                is_active: true,
              },
            ]);
          }),
      };

      const mockAccountsRepo = {
        fetchAccountsWithBalances: jest.fn().mockResolvedValue([
          {
            id: ACC_HSBC,
            user_id: EDUARDO_ID,
            name: 'HSBC Main',
            type: 'bank',
            account_purpose: 'spending',
            balance_minor: 244000, // £2,440.00 fresh salary balance
            credit_limit_minor: 0,
            overdraft_limit_minor: 50000, // £500 overdraft limit ignored
            included_in_safe_to_spend: true,
          },
          {
            id: ACC_EMERGENCY,
            user_id: EDUARDO_ID,
            name: 'Emergency Fund',
            type: 'savings',
            account_purpose: 'emergency_fund',
            balance_minor: 380000, // £3,800.00 protected savings excluded
            credit_limit_minor: 0,
            overdraft_limit_minor: 0,
            included_in_safe_to_spend: true,
          },
          {
            id: ACC_MONICA,
            user_id: MONICA_ID,
            name: 'Monica Current',
            type: 'bank',
            account_purpose: 'spending',
            balance_minor: 150000, // £1,500.00 partner account excluded from Personal view
            included_in_safe_to_spend: true,
          },
        ]),
        fetchAccountMemberships: jest.fn().mockResolvedValue([
          {
            account_id: ACC_HSBC,
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
          {
            account_id: ACC_EMERGENCY,
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
          {
            account_id: ACC_MONICA,
            user_id: MONICA_ID,
            ownership_percentage: 100,
          },
        ]),
      };

      const mockTxRepo = {
        getAll: jest
          .fn()
          .mockResolvedValueOnce([
            // Salary posted on payday 2026-06-04
            {
              id: 'tx-salary',
              user_id: EDUARDO_ID,
              account_id: ACC_HSBC,
              category_id: null,
              amount_minor: 244000,
              type: 'income',
              responsibility_type: 'personal',
              status: 'posted',
              date: '2026-06-04',
              paid_by_id: EDUARDO_ID,
            },
            // Partner-paid rent (£1,200 agreed_responsibility -> £0 partner debt & excluded from Personal view)
            {
              id: 'tx-partner-rent',
              user_id: MONICA_ID,
              account_id: ACC_MONICA,
              category_id: CAT_RENT,
              amount_minor: 120000,
              type: 'expense',
              responsibility_type: 'agreed_responsibility',
              status: 'posted',
              date: '2026-06-04',
              paid_by_id: MONICA_ID,
            },
          ])
          .mockResolvedValueOnce([]),
        fetchAllocations: jest.fn().mockResolvedValue([
          {
            transaction_id: 'tx-partner-rent',
            user_id: MONICA_ID,
            amount_minor: 120000,
          },
        ]),
        fetchActiveRecurring: jest.fn().mockResolvedValue([
          // User household bills £710.73 (agreed_responsibility)
          {
            id: 'rec-hh-bills',
            user_id: EDUARDO_ID,
            category_id: CAT_BILLS,
            amount: 710.73,
            type: 'expense',
            frequency: 'monthly',
            next_run_date: '2026-06-15',
            note: 'Household Bills',
            is_active: true,
          },
          // Personal recurring £156.00 (includes £127.23 personal loan)
          {
            id: 'rec-personal',
            user_id: EDUARDO_ID,
            category_id: CAT_LOAN,
            amount: 156,
            type: 'expense',
            frequency: 'monthly',
            next_run_date: '2026-06-20',
            note: 'Personal Recurring & Loan',
            is_active: true,
          },
          // Partner-paid rent recurring £1,200 (MUST be excluded in Personal view!)
          {
            id: 'rec-partner-rent',
            user_id: MONICA_ID,
            category_id: CAT_RENT,
            amount: 1200,
            type: 'expense',
            frequency: 'monthly',
            next_run_date: '2026-06-28',
            note: 'Rent',
            is_active: true,
          },
        ]),
        fetchSettlements: jest.fn().mockResolvedValue([]),
      };

      const mockBudgetsRepo = {
        fetchActiveBudgets: jest.fn().mockResolvedValue([
          {
            id: 'b-groceries',
            user_id: EDUARDO_ID,
            category_id: CAT_GROCERIES,
            amount: 600,
            expense_kind: 'variable',
          },
          {
            id: 'b-fuel',
            user_id: EDUARDO_ID,
            category_id: CAT_FUEL,
            amount: 100,
            expense_kind: 'variable',
          },
        ]),
      };

      const dashboardService = new DashboardSummaryService(
        mockSupabaseService as unknown as SupabaseService,
        mockUserRepo as unknown as UserRepository,
        mockAccountsRepo as unknown as AccountsRepository,
        mockTxRepo as unknown as TransactionsRepository,
        mockBudgetsRepo as unknown as BudgetsRepository,
        { getAiCompletion: jest.fn() } as unknown as AiService,
        mockIncomeRepo as unknown as IncomeSourcesRepository,
      );

      const summary = (await dashboardService.getDashboardSummary(true, {
        view: 'personal',
        cycle: 'payday',
        plannedSavingsContributionMinor: 50000, // £500.00 monthly savings target
      })) as Record<string, unknown>;

      const liquidity = summary.liquidityMetrics as Record<string, number>;

      // Exact Penny Section 19 Checks 1–4:
      expect(liquidity.fixedCommitmentsTotal).toBe(866.73); // £710.73 + £156.00 (excludes partner's £1,200 rent!)
      expect(liquidity.disposableAfterFixed).toBe(1573.27); // £2,440.00 - £866.73
      expect(liquidity.disposableAfterVariableBudgets).toBe(873.27); // £1,573.27 - £600 - £100
      expect(liquidity.disposableAfterSavings).toBe(373.27); // £873.27 - £500

      // 5 Distinct Safe-to-Spend v2 Metrics:
      expect(summary.availableCashToday).toBe(2440); // Excludes £3,800 emergency savings & £500 overdraft
      expect(summary.committedBeforePayday).toBe(2066.73); // £866.73 + £700 + £500
      expect(summary.safeToSpendToday).toBe(373.27);
      expect(summary.safeToSpend).toBe(373.27);
      expect(summary.projectedBeforePayday).toBe(373.27);
      expect(summary.projectedAfterPayday).toBe(2813.27); // £373.27 + £2,440 next personal salary (NOT partner salary!)
      expect(summary.excludedNonSpendableBalance).toBe(3800);

      // Partner debt = £0.00 (agreed responsibilities do not create partner debt)
      expect((summary.partnerDebt as { netOwedToMe: number }).netOwedToMe).toBe(
        0,
      );

      // Arbitrary budgetHealth score removed; expandable breakdown present
      expect(summary.budgetHealth).toBeUndefined();
      expect(
        Array.isArray(summary.safeToSpendBreakdown) &&
          summary.safeToSpendBreakdown.length >= 6,
      ).toBe(true);

      jest.useRealTimers();
    });

    it('passes Checks 7–8 (Holiday Override Parity): £1,213.27 before savings/holiday and £613.27 available holiday budget', () => {
      const holiday = calculateTemporaryBudgetAffordability({
        expectedIncomeMinor: 244000,
        baseFixedCommitmentsMinor: 86673,
        savingsContributionMinor: 50000,
        safetyBufferMinor: 10000,
        standardVariableBudgets: [
          { category_id: CAT_GROCERIES, amount_minor: 60000 },
          { category_id: CAT_FUEL, amount_minor: 10000 },
        ],
        items: [
          {
            category_id: CAT_GROCERIES,
            label: 'Holiday month groceries & nappies',
            item_kind: 'override_expense',
            planned_amount_minor: 27000,
            replaces_standard_category: true,
          },
          {
            category_id: CAT_FUEL,
            label: 'Holiday month fuel',
            item_kind: 'override_expense',
            planned_amount_minor: 4000,
            replaces_standard_category: true,
          },
          {
            label: 'Other planned expenses',
            item_kind: 'override_expense',
            planned_amount_minor: 5000,
          },
        ],
      });

      expect(holiday.availableBeforeSavingsAndHoliday).toBe(1213.27);
      expect(holiday.availableHolidayBudget).toBe(613.27);
    });
  });

  describe('Zero Double-Counting, Pending Transactions & Personal vs Household Isolation (Rules F4 & F8)', () => {
    const cycleWindow = calculateFinancialCycleWindow({
      now: new Date('2026-06-15T12:00:00Z'),
      paydayDay: 4,
      weekendAdjustment: 'none',
      cycleMode: 'payday',
    });

    it('skips already-paid bills, never double-counts overlapping recurring + category budgets, deducts pending outflows, and nets completed savings transfers', () => {
      const result = calculateSafeToSpendV2({
        viewMode: 'personal',
        currentUserId: EDUARDO_ID,
        cycleWindow,
        accounts: [
          {
            id: ACC_HSBC,
            user_id: EDUARDO_ID,
            name: 'HSBC Main',
            type: 'bank',
            account_purpose: 'spending',
            balance_minor: 150000, // £1,500 posted balance
            included_in_safe_to_spend: true,
          },
          {
            id: ACC_EMERGENCY,
            user_id: EDUARDO_ID,
            name: 'Savings Pot',
            type: 'savings',
            account_purpose: 'savings',
            balance_minor: 380000, // excluded from cash today
            included_in_safe_to_spend: false,
          },
        ],
        memberships: [
          {
            account_id: ACC_HSBC,
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
          {
            account_id: ACC_EMERGENCY,
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
        ],
        transactions: [
          // Already paid Council Tax (£150) linked to rec-council-tax -> MUST NOT subtract again!
          {
            id: 'tx-paid-bill',
            user_id: EDUARDO_ID,
            account_id: ACC_HSBC,
            linked_recurring_id: 'rec-council-tax',
            category_id: CAT_BILLS,
            amount_minor: 15000,
            type: 'expense',
            status: 'posted',
            date: '2026-06-10',
            paid_by_id: EDUARDO_ID,
          },
          // Pending £45 card payment -> deducts from availableCashToday!
          {
            id: 'tx-pending',
            user_id: EDUARDO_ID,
            account_id: ACC_HSBC,
            category_id: CAT_GROCERIES,
            amount_minor: 4500,
            type: 'expense',
            status: 'pending',
            date: '2026-06-15',
            paid_by_id: EDUARDO_ID,
          },
          // Completed £200 savings transfer this cycle -> reduces unfulfilled savings £500 -> £300!
          {
            id: 'tx-sav-transfer',
            user_id: EDUARDO_ID,
            account_id: ACC_HSBC,
            transfer_to_account_id: ACC_EMERGENCY,
            category_id: null,
            amount_minor: 20000,
            type: 'transfer',
            status: 'posted',
            date: '2026-06-06',
            paid_by_id: EDUARDO_ID,
          },
        ],
        allocations: [
          {
            transaction_id: 'tx-paid-bill',
            user_id: EDUARDO_ID,
            amount_minor: 15000,
          },
        ],
        recurringBills: [
          // Paid bill -> skipped!
          {
            id: 'rec-council-tax',
            user_id: EDUARDO_ID,
            category_id: CAT_BILLS,
            amount: 150,
            type: 'expense',
            next_run_date: '2026-06-10',
            is_active: true,
          },
          // Unpaid bill in CAT_BILLS (£200) overlapping with £350 Bills budget -> NO double-count!
          {
            id: 'rec-energy',
            user_id: EDUARDO_ID,
            category_id: CAT_BILLS,
            amount: 200,
            type: 'expense',
            next_run_date: '2026-06-22',
            is_active: true,
          },
          // Future cycle bill (July 10 >= July 4 cycleEndDate) -> NOT subtracted this cycle!
          {
            id: 'rec-next-cycle',
            user_id: EDUARDO_ID,
            category_id: CAT_LOAN,
            amount: 99,
            type: 'expense',
            next_run_date: '2026-07-10',
            is_active: true,
          },
        ],
        budgets: [
          // Bills budget £350: £150 already spent + £200 unpaid recurring = £0 extra budget reservation!
          {
            id: 'b-bills',
            user_id: EDUARDO_ID,
            category_id: CAT_BILLS,
            amount: 350,
            expense_kind: 'fixed',
          },
        ],
        minimumSafeBufferMinor: 10000, // £100 buffer
        expectedNextPaydayIncomeMinor: 244000, // £2,440 (ONLY affects projectedAfterPayday!)
        plannedSavingsContributionMinor: 50000, // £500 target - £200 transferred = £300 remaining
      });

      expect(result.availableCashToday).toBe(1455); // £1,500 - £45 pending
      expect(result.outstandingBills).toBe(200); // ONLY unpaid Energy (£200); paid Council Tax & future cycle skipped
      expect(result.remainingReservedBudgets).toBe(0); // £350 - £150 spent - £200 unpaid recurring = £0 (no double-count!)
      expect(result.unfulfilledSavings).toBe(300); // £500 - £200 transferred
      expect(result.committedBeforePayday).toBe(500); // £200 + £0 + £300
      expect(result.safeToSpendToday).toBe(855); // £1,455 - £500 - £100 buffer (expected £2,440 income NOT included today!)
      expect(result.projectedBeforePayday).toBe(955); // £1,455 - £500
      expect(result.projectedAfterPayday).toBe(3395); // £955 + £2,440
      expect(result.liquidityMetrics.paidBillsCount).toBe(1);
      expect(result.liquidityMetrics.outstandingBillsCount).toBe(1);
    });

    it('includes partner household spending cash, bills, and income ONLY in Household view', () => {
      const commonInput = {
        currentUserId: EDUARDO_ID,
        cycleWindow,
        accounts: [
          {
            id: ACC_HSBC,
            user_id: EDUARDO_ID,
            name: 'HSBC',
            type: 'bank',
            account_purpose: 'spending',
            balance_minor: 100000, // £1,000
            included_in_safe_to_spend: true,
          },
          {
            id: ACC_MONICA,
            user_id: MONICA_ID,
            name: 'Monzo',
            type: 'bank',
            account_purpose: 'spending',
            balance_minor: 200000, // £2,000
            included_in_safe_to_spend: true,
          },
        ],
        memberships: [
          {
            account_id: ACC_HSBC,
            user_id: EDUARDO_ID,
            ownership_percentage: 100,
          },
          {
            account_id: ACC_MONICA,
            user_id: MONICA_ID,
            ownership_percentage: 100,
          },
        ],
        transactions: [],
        allocations: [],
        recurringBills: [
          {
            id: 'rec-rent',
            user_id: MONICA_ID,
            amount: 1200,
            type: 'expense' as const,
            next_run_date: '2026-06-28',
            is_active: true,
          },
        ],
        budgets: [],
        minimumSafeBufferMinor: 10000,
      };

      const personal = calculateSafeToSpendV2({
        ...commonInput,
        viewMode: 'personal',
        expectedNextPaydayIncomeMinor: 244000,
      });
      expect(personal.availableCashToday).toBe(1000);
      expect(personal.committedBeforePayday).toBe(0);
      expect(personal.projectedAfterPayday).toBe(3440);

      const household = calculateSafeToSpendV2({
        ...commonInput,
        viewMode: 'household',
        expectedNextPaydayIncomeMinor: 444000, // Eduardo £2,440 + Monica £2,000
      });
      expect(household.availableCashToday).toBe(3000);
      expect(household.committedBeforePayday).toBe(1200);
      expect(household.projectedBeforePayday).toBe(1800);
      expect(household.projectedAfterPayday).toBe(6240);
    });

    it('validates view & cycle params on DashboardController and defaults to instant deterministic insights', async () => {
      const mockSummarySvc = {
        getDashboardSummary: jest.fn().mockResolvedValue({ ok: true }),
      };
      const controller = new DashboardController(
        {} as unknown as DashboardService,
        mockSummarySvc as unknown as DashboardSummaryService,
      );

      await controller.getDashboardSummary({
        view: 'household',
        cycle: 'payday',
      });
      expect(mockSummarySvc.getDashboardSummary).toHaveBeenCalledWith(true, {
        view: 'household',
        cycle: 'payday',
      });

      await controller.getDashboardSummary({
        showAiInsights: 'true',
        view: 'personal',
        cycle: 'calendar',
      });
      expect(mockSummarySvc.getDashboardSummary).toHaveBeenCalledWith(false, {
        view: 'personal',
        cycle: 'calendar',
      });

      await expect(
        controller.getDashboardSummary({ view: 'invalid_view' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        controller.getDashboardSummary({
          view: 'personal',
          cycle: 'quarterly',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
