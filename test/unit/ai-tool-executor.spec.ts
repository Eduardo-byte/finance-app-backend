import { buildSystemPrompt } from 'src/ai/core/prompts';
import {
  AiChatMapper,
  createEmptyAiFetchedState,
} from 'src/ai/mappers/ai-chat.mapper';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiActionRouter } from 'src/ai/services/action-router.service';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiToolExecutorService } from 'src/ai/services/ai-tool-executor.service';
import { AiService } from 'src/ai/services/ai.service';
import { AiToolRegistry } from 'src/ai/services/tool-registry.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { AccountTypesService } from 'src/services/account-types/account-types.service';
import { AccountsService } from 'src/services/accounts/accounts.service';
import { AlertsService } from 'src/services/alerts/alerts.service';
import { AnalyticsService } from 'src/services/analytics/analytics.service';
import { BudgetsService } from 'src/services/budgets/budgets.service';
import { CalendarService } from 'src/services/calendar/calendar.service';
import { CategoriesService } from 'src/services/categories/categories.service';
import { DashboardSummaryService } from 'src/services/dashboard-summary/dashboard-summary.service';
import { DebtsService } from 'src/services/debts/debts.service';
import { ExpenseNaturesService } from 'src/services/expense-natures/expense-natures.service';
import { ForecastService } from 'src/services/forecast/forecast.service';
import { HouseholdService } from 'src/services/household/household.service';
import { IncomeSourcesService } from 'src/services/income-sources/income-sources.service';
import { SavingsService } from 'src/services/savings/savings.service';
import { ScenariosService } from 'src/services/scenarios/scenarios.service';
import { SettlementsService } from 'src/services/settlements/settlements.service';
import { TemporaryBudgetsService } from 'src/services/temporary-budgets/temporary-budgets.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import { UserService } from 'src/services/user/user.service';

describe('Phase 9B, Milestone 9B.2 — Service-Backed Read Tools & UUID-Complete Context', () => {
  const caller = {
    id: 'user-edu-uuid',
    email: 'eduardo@example.com',
  };
  const fixedNow = new Date('2026-12-07T12:00:00.000Z');

  function buildMockServices() {
    return {
      dashboardSummaryService: {
        getDashboardSummary: jest.fn().mockResolvedValue({
          viewMode: 'personal',
          cycleMode: 'payday',
          daysUntilPayday: 12,
          cycleWindow: { startDate: '2026-12-04', endDate: '2027-01-03' },
          availableCashToday: 1250.5,
          committedBeforePayday: 420.0,
          safeToSpendToday: 630.5,
          projectedBeforePayday: 830.5,
          projectedAfterPayday: 3630.5,
          minimumSafeBuffer: 200.0,
          emergencyFundMonths: 3.4,
          partnerDebt: { direction: 'settled', amount: 0 },
          safeToSpendBreakdown: [
            { label: 'HSBC Current', amount: 1250.5, type: 'cash' },
          ],
        }),
      },
      accountsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'acc-hsbc-uuid',
            name: 'HSBC Current',
            type: 'bank',
            account_purpose: 'spending',
            balance: 1250.5,
            included_in_safe_to_spend: true,
            is_joint: false,
            institution: 'hsbc',
          },
        ]),
      },
      accountTypesService: {
        getAll: jest
          .fn()
          .mockResolvedValue([
            { id: 'atype-bank-uuid', name: 'Current Account' },
          ]),
      },
      categoriesService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'cat-groceries-uuid',
            name: 'Groceries',
            type: 'expense',
            nature_of_expense: 'Essential',
          },
        ]),
      },
      expenseNaturesService: {
        getAll: jest
          .fn()
          .mockResolvedValue([{ id: 'nat-ess-uuid', name: 'Essential' }]),
      },
      transactionsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'tx-tesco-uuid',
            type: 'expense',
            amount: 48.25,
            date: '2026-12-06',
            account_id: 'acc-hsbc-uuid',
            scope: 'shared',
            responsibility_type: 'agreed_responsibility',
            note: 'Tesco Extra',
            categories: { name: 'Groceries' },
          },
        ]),
        getRecurring: jest.fn().mockResolvedValue([
          {
            id: 'rec-netflix-uuid',
            note: 'Netflix',
            amount: 15.99,
            frequency: 'monthly',
            type: 'expense',
            next_run_date: '2026-12-15',
          },
        ]),
      },
      budgetsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'bud-groceries-uuid',
            category_id: 'cat-groceries-uuid',
            amount: 400,
            month: 12,
            year: 2026,
            is_shared: true,
            expense_kind: 'variable',
            categories: { name: 'Groceries' },
          },
        ]),
      },
      temporaryBudgetsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'temp-portugal-uuid',
            name: 'Portugal Holiday',
            cycle_start: '2027-07-04',
            cycle_end: '2027-08-03',
            status: 'active',
            is_shared: true,
          },
        ]),
        getAffordability: jest.fn().mockResolvedValue({
          safeHolidayAllocation: 850,
          totalHolidayItems: 720,
          remainingHeadroom: 130,
        }),
      },
      incomeSourcesService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'inc-salary-uuid',
            name: 'Main Salary',
            expected_amount_minor: 320000,
            frequency: 'monthly',
            payday_day: 4,
            next_expected_date: '2027-01-04',
            is_household_visible: false,
          },
        ]),
        getCycleWindow: jest.fn().mockResolvedValue({
          cycleStartDate: '2026-12-04',
          cycleEndDate: '2027-01-03',
          nextPaydayDate: '2027-01-04',
          daysUntilPayday: 28,
        }),
      },
      calendarService: {
        getEvents: jest.fn().mockResolvedValue([
          {
            id: 'ev-council-uuid',
            title: 'Council Tax',
            event_type: 'direct_debit',
            direction: 'outflow',
            status: 'planned',
            due_date: '2026-12-15',
            amount: 165,
          },
        ]),
        getProjection: jest.fn().mockResolvedValue({
          from: '2026-12-07',
          to: '2027-01-06',
          view: 'personal',
          startingBalance: 1250.5,
          endingBalance: 3420.5,
          lowestBalance: 310.0,
          lowestBalanceDate: '2027-01-02',
          lowBufferDates: [],
        }),
      },
      debtsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'debt-barclaycard-uuid',
            creditor: 'Barclaycard 0%',
            debt_type: 'credit_card',
            repayment_structure: 'revolving',
            owner_scope: 'personal',
            status: 'active',
            outstanding_balance: 1800,
            agreed_monthly_payment: 150,
            apr_percent: 24.9,
            promo_expiry_date: '2027-06-30',
            metrics: {
              requiredMonthlyToClearPromoMinor: 30000,
            },
          },
        ]),
        getSummary: jest.fn().mockResolvedValue({
          totalOutstandingDebt: 1800,
          totalMonthlyCommitments: 150,
          upcomingPromoDeadlines: [
            {
              debtId: 'debt-barclaycard-uuid',
              creditor: 'Barclaycard 0%',
              outstandingBalance: 1800,
              promoExpiryDate: '2027-06-30',
              daysUntilPromoExpiry: 205,
              requiredMonthlyToClearPromo: 300,
            },
          ],
          completionMilestones: [
            {
              debtId: 'debt-laptop-uuid',
              creditor: 'Laptop 0%',
              completionDate: '2027-07-15',
              monthlyDisposableRecovered: 127.23,
            },
          ],
        }),
        simulateBalanceTransfer: jest.fn().mockResolvedValue({
          transferFee: 54,
          newTransferredBalance: 1854,
          requiredMonthlyPaymentToClearPromo: 103,
          transferTotalCost: 54,
          currentTrajectoryTotalCost: 340,
          netInterestSavings: 286,
          monthlyCashFlowDelta: 47,
          unconfirmedAssumptions: [
            'Credit card balance transfer approval is not guaranteed.',
          ],
        }),
      },
      savingsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'goal-efund-uuid',
            name: 'Emergency Fund',
            goal_type: 'emergency_fund',
            is_protected: true,
            current_amount: 4500,
            target_amount: 6000,
            monthly_contribution_minor: 25000,
            target_date: '2027-06-01',
          },
        ]),
        getResilience: jest.fn().mockResolvedValue({
          emergencyFundCoverageMonths: 3.4,
          essentialMonthlyExpenses: 1323.5,
          protectedSavings: 4500,
          allocatedSavings: 1200,
          unallocatedSavings: 300,
          plannedMonthlySavings: 250,
          actualNetMonthlySavings: 250,
          hasRepeatedEmergencyWithdrawals: false,
        }),
      },
      settlementsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'settle-1-uuid',
            amount: 120,
            from_user_id: 'user-edu-uuid',
            to_user_id: 'user-monica-uuid',
            date: '2026-12-01',
            note: 'November utilities',
          },
        ]),
      },
      householdService: {
        getHouseholdStatus: jest.fn().mockResolvedValue({
          householdId: 'hh-1-uuid',
          partner: {
            id: 'user-monica-uuid',
            displayName: 'Monica',
          },
          incomingInvites: [],
          sentInvites: [],
        }),
        getJointTopUp: jest.fn().mockResolvedValue({
          recommendedTotalTopUp: 900,
          myContribution: { recommendedTopUp: 450 },
          fundingGap: 200,
        }),
      },
      userService: {
        getProfile: jest.fn().mockResolvedValue({
          id: 'user-edu-uuid',
          first_name: 'Eduardo',
          payday_day: 4,
          payday_weekend_adjustment: 'previous_working_day',
          reporting_cycle_mode: 'payday',
          minimum_safe_buffer: 200,
        }),
      },
      forecastService: {
        getForecast: jest.fn().mockResolvedValue({
          view: 'personal',
          mode: 'expected',
          summary: {
            startingSpendableCash: 1250.5,
            endingSpendableCash: 8420.0,
            endingSavings: 10500.0,
            endingDebt: 0,
            endingNetPosition: 18920.0,
            lowestProjectedBalance: 310.0,
            lowestBalanceMonth: '2027-01',
            cashShortageMonths: 0,
          },
          milestones: [
            {
              month: '2027-08',
              description: 'Laptop 0% finishes (+£127.23/mo)',
            },
          ],
          months: [
            {
              month: '2026-12',
              endingSpendableCash: 1650,
              monthlyDisposableIncome: 620,
              endingDebt: 1800,
              netPosition: 4350,
            },
          ],
        }),
      },
      scenariosService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'scen-sofa-uuid',
            name: 'New Sofa 0%',
            scenario_type: 'purchase',
            assumptions_mode: 'expected',
            owner_scope: 'household',
            converted_at: null,
          },
        ]),
        simulate: jest.fn().mockResolvedValue({
          mutatedRealData: false,
          comparison: {
            endingSpendableCashDelta: -1200,
            endingSavingsDelta: 0,
            endingDebtDelta: 0,
            endingNetPositionDelta: -1200,
            firstMonthDisposableDelta: -100,
            averageMonthlyDisposableDelta: -50,
            introducesCashShortage: false,
          },
          unconfirmedAssumptions: [
            'Assumes 0% retail finance approval for 12 months.',
          ],
        }),
      },
      analyticsService: {
        getAnalytics: jest.fn().mockResolvedValue({
          filter: 'personal',
          cycleMode: 'payday',
          cashFlowSummary: {
            totalIncome: 3200,
            totalExpenses: 1850,
            netCashFlow: 1350,
            fixedSpend: 1100,
            variableSpend: 750,
            essentialSpend: 1320,
            discretionarySpend: 530,
            debtRepayments: 150,
            actualNetSavings: 250,
          },
          topMerchants: [{ merchant: 'Tesco', total: 240 }],
          factualInsights: [
            { severity: 'info', message: 'Groceries is 10% below average.' },
          ],
        }),
      },
      alertsService: {
        getAlerts: jest.fn().mockResolvedValue({
          alerts: [
            {
              id: 'alert-promo-uuid',
              severity: 'notice',
              alert_type: 'promo_expiry',
              trigger_date: '2027-06-30',
              is_dismissed: false,
              title: 'Barclaycard promo ends soon',
              message: '£1,800.00 left before 0% ends.',
            },
          ],
        }),
        getPreferences: jest.fn().mockResolvedValue({
          promo_expiry_notice_days: [90, 60, 30, 7],
          upcoming_bill_notice_days: 3,
          low_balance_threshold: 100,
          notify_overdraft_risk: true,
          notify_loan_completion: true,
          notify_missed_savings: true,
          notify_annual_expenses: true,
        }),
      },
    };
  }

  function createExecutor(mocks = buildMockServices()) {
    const executor = new AiToolExecutorService(
      mocks.dashboardSummaryService as unknown as DashboardSummaryService,
      mocks.accountsService as unknown as AccountsService,
      mocks.accountTypesService as unknown as AccountTypesService,
      mocks.categoriesService as unknown as CategoriesService,
      mocks.expenseNaturesService as unknown as ExpenseNaturesService,
      mocks.transactionsService as unknown as TransactionsService,
      mocks.budgetsService as unknown as BudgetsService,
      mocks.temporaryBudgetsService as unknown as TemporaryBudgetsService,
      mocks.incomeSourcesService as unknown as IncomeSourcesService,
      mocks.calendarService as unknown as CalendarService,
      mocks.debtsService as unknown as DebtsService,
      mocks.savingsService as unknown as SavingsService,
      mocks.settlementsService as unknown as SettlementsService,
      mocks.householdService as unknown as HouseholdService,
      mocks.userService as unknown as UserService,
      mocks.forecastService as unknown as ForecastService,
      mocks.scenariosService as unknown as ScenariosService,
      mocks.analyticsService as unknown as AnalyticsService,
      mocks.alertsService as unknown as AlertsService,
    );
    return { executor, mocks };
  }

  it('dispatches all 25+ service-backed read & simulation tools cleanly through real NestJS Services and formats exact UUIDs in context', async () => {
    const { executor, mocks } = createExecutor();
    const state = createEmptyAiFetchedState();
    const mapper = new AiChatMapper();

    const members = await executor.preloadCoreContext(state, caller);
    expect(members).toEqual([
      { id: 'user-edu-uuid', display_name: 'Eduardo' },
      { id: 'user-monica-uuid', display_name: 'Monica' },
    ]);

    const toolsToRun = [
      {
        type: 'get_dashboard_summary',
        parameters: { view: 'personal', cycle: 'payday' },
      },
      { type: 'get_accounts', parameters: {} },
      { type: 'get_account_types', parameters: {} },
      { type: 'get_categories', parameters: {} },
      { type: 'get_expense_natures', parameters: {} },
      { type: 'get_transactions', parameters: { limit: 10 } },
      { type: 'get_recurring_bills', parameters: {} },
      { type: 'get_budgets', parameters: { month: 12, year: 2026 } },
      { type: 'get_temporary_budgets', parameters: {} },
      { type: 'get_income_sources', parameters: { view: 'personal' } },
      { type: 'get_calendar_events', parameters: { view: 'personal' } },
      { type: 'get_calendar_projection', parameters: { view: 'personal' } },
      { type: 'get_debts', parameters: { view: 'personal' } },
      { type: 'get_debt_summary', parameters: { view: 'personal' } },
      {
        type: 'simulate_balance_transfer',
        parameters: {
          debt_id: 'debt-barclaycard-uuid',
          transfer_fee_percent: 3,
          new_promo_months: 18,
        },
      },
      { type: 'get_saving_goals', parameters: {} },
      { type: 'get_savings_resilience', parameters: { view: 'personal' } },
      { type: 'get_settlements', parameters: {} },
      { type: 'get_household', parameters: {} },
      {
        type: 'get_forecast',
        parameters: { months: 24, view: 'personal', mode: 'expected' },
      },
      { type: 'get_scenarios', parameters: {} },
      {
        type: 'simulate_what_if',
        parameters: { scenario_type: 'purchase', name: 'New Sofa 0%' },
      },
      {
        type: 'get_analytics',
        parameters: { view: 'personal', cycle: 'payday' },
      },
      { type: 'get_alerts', parameters: { view: 'personal' } },
      { type: 'get_alert_preferences', parameters: {} },
    ];

    for (const action of toolsToRun) {
      const ok = await executor.executeReadTool(
        action,
        state,
        caller,
        fixedNow,
      );
      expect(ok).toBe(true);
    }

    // Verify real domain Services were invoked
    expect(
      mocks.dashboardSummaryService.getDashboardSummary,
    ).toHaveBeenCalledWith(true, { view: 'personal', cycle: 'payday' });
    expect(mocks.budgetsService.getAll).toHaveBeenCalledWith('user-edu-uuid', {
      month: 12,
      year: 2026,
    });
    expect(mocks.temporaryBudgetsService.getAffordability).toHaveBeenCalledWith(
      'temp-portugal-uuid',
      'user-edu-uuid',
    );
    expect(mocks.debtsService.simulateBalanceTransfer).toHaveBeenCalled();
    expect(mocks.scenariosService.simulate).toHaveBeenCalled();
    expect(mocks.alertsService.getAlerts).toHaveBeenCalled();

    // Format into system prompt and verify exact UUIDs + GBP £ + Facts vs Projections separation
    const systemContext = mapper.toSystemContext(state, members);
    const prompt = buildSystemPrompt(systemContext);

    const expectedUuids = [
      'acc-hsbc-uuid',
      'atype-bank-uuid',
      'cat-groceries-uuid',
      'nat-ess-uuid',
      'tx-tesco-uuid',
      'rec-netflix-uuid',
      'bud-groceries-uuid',
      'temp-portugal-uuid',
      'inc-salary-uuid',
      'ev-council-uuid',
      'debt-barclaycard-uuid',
      'goal-efund-uuid',
      'settle-1-uuid',
      'scen-sofa-uuid',
      'alert-promo-uuid',
    ];
    for (const uuid of expectedUuids) {
      expect(prompt).toContain(`[UUID: "${uuid}"]`);
    }

    expect(prompt).toContain('=== CONFIRMED FINANCIAL FACTS');
    expect(prompt).toContain('=== DETERMINISTIC PROJECTIONS & SIMULATIONS');
    expect(prompt).toContain(
      'Credit card balance transfer approval is not guaranteed.',
    );
    expect(prompt).toContain(
      'Assumes 0% retail finance approval for 12 months.',
    );
    expect(prompt).toContain('Safe to Spend Today: £630.50');
    expect(/\p{Extended_Pictographic}/u.test(prompt)).toBe(false);
  });

  it('runs a multi-turn ReAct chat calling service-backed read tools without touching AiChatRepository raw reads', async () => {
    const { executor, mocks } = createExecutor();
    const mockAiService = {
      getAiChatCompletion: jest
        .fn()
        .mockResolvedValueOnce({
          responseText: JSON.stringify({
            reply: '',
            actions: [
              {
                type: 'get_dashboard_summary',
                parameters: { view: 'personal' },
              },
              { type: 'get_debts', parameters: { view: 'personal' } },
            ],
            choices: null,
          }),
          providerUsed: 'openai',
          modelUsed: 'gpt-5.4-mini',
        })
        .mockResolvedValueOnce({
          responseText: JSON.stringify({
            reply:
              'Your Safe to Spend Today is £630.50 and your Barclaycard 0% balance is £1,800.00.',
            actions: null,
            choices: [
              {
                text: 'Simulate a 0% transfer',
                value: 'Simulate a 0% balance transfer for Barclaycard',
              },
            ],
          }),
          providerUsed: 'openai',
          modelUsed: 'gpt-5.4-mini',
        }),
    } as unknown as AiService;

    const mockRepo = {
      getUser: jest.fn(),
    } as unknown as AiChatRepository;

    const registry = new AiToolRegistry();
    const router = new AiActionRouter(registry);
    const chatService = new AiChatService(
      mockAiService,
      mockRepo,
      {} as AccountsRepository,
      registry,
      router,
      new AiChatMapper(),
      executor,
    );

    const response = await chatService.processChat(
      'What is my safe to spend and debt?',
      [],
      'auto',
      'default',
      ['openai', 'gemini', 'ollama'],
      caller,
    );

    expect(
      mocks.dashboardSummaryService.getDashboardSummary,
    ).toHaveBeenCalledTimes(1);
    expect(mocks.debtsService.getAll).toHaveBeenCalledTimes(1);
    expect(mockRepo.getUser).not.toHaveBeenCalled();

    // Verify Turn 2 system prompt actually received the deterministic £630.50 + debt UUID!
    const secondCallArgs = (mockAiService.getAiChatCompletion as jest.Mock).mock
      .calls[1] as [string];
    expect(secondCallArgs[0]).toContain('Safe to Spend Today: £630.50');
    expect(secondCallArgs[0]).toContain('[UUID: "debt-barclaycard-uuid"]');

    expect(response.reply).toContain('£630.50');
    expect(response.providerUsed).toBe('openai');
    expect(response.modelUsed).toBe('gpt-5.4-mini');
  });

  it('captures domain service validation errors gracefully into toolErrors without crashing', async () => {
    const { executor, mocks } = createExecutor();
    mocks.debtsService.simulateBalanceTransfer.mockRejectedValueOnce(
      new Error('debt_id is required to simulate a balance transfer'),
    );
    const state = createEmptyAiFetchedState();

    const executed = await executor.executeReadTool(
      { type: 'simulate_balance_transfer', parameters: {} },
      state,
      caller,
      fixedNow,
    );

    expect(executed).toBe(true);
    expect(state.toolErrors).toEqual([
      'simulate_balance_transfer: debt_id is required to simulate a balance transfer',
    ]);
  });
});
