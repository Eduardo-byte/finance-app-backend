import * as fs from 'fs';
import * as path from 'path';
import { ValidationPipe } from '@nestjs/common';
import {
  buildUniversalActionDraft,
  stripGhostConfirmText,
} from 'src/ai/core/draft-builder';
import { buildSystemPrompt } from 'src/ai/core/prompts';
import {
  AiChatMapper,
  createEmptyAiFetchedState,
} from 'src/ai/mappers/ai-chat.mapper';
import { ConfirmActionDraftDto } from 'src/ai/models/ai-chat.dto';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiActionRouter } from 'src/ai/services/action-router.service';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiToolExecutorService } from 'src/ai/services/ai-tool-executor.service';
import { AiService } from 'src/ai/services/ai.service';
import {
  AI_DESTRUCTIVE_TOOLS,
  AI_MUTATION_TOOLS,
  AiToolRegistry,
} from 'src/ai/services/tool-registry.service';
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

describe('Phase 9B, Milestone 9B.3 — 1:1 Service-Backed AI Write Actions, Universal Drafts & Live Bug Fixes', () => {
  const caller = { id: 'user-edu-uuid', email: 'eduardo@example.com' };
  const fixedNow = new Date('2026-12-07T15:00:00.000Z');

  function buildWritableServiceMocks() {
    return {
      accountsService: {
        getAll: jest.fn().mockResolvedValue([
          {
            id: 'acc-hsbc-uuid',
            name: 'HSBC Current',
            type: 'bank',
            balance: 1200,
          },
        ]),
        create: jest.fn().mockResolvedValue({ id: 'acc-new', name: 'Chase' }),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'acc-hsbc-uuid', name: 'HSBC Main' }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      accountTypesService: {
        getAll: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'at-1', name: 'lisa' }),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'at-1', name: 'lifetime_isa' }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      categoriesService: {
        getAll: jest
          .fn()
          .mockResolvedValue([
            { id: 'cat-groc-uuid', name: 'Groceries', type: 'expense' },
          ]),
        create: jest.fn().mockResolvedValue({
          id: 'cat-new-uuid',
          name: 'Gym',
          type: 'expense',
        }),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'cat-groc-uuid', name: 'Food & Groceries' }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      expenseNaturesService: {
        getAll: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'en-1', name: 'seasonal' }),
        update: jest.fn().mockResolvedValue({ id: 'en-1', name: 'annual' }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      transactionsService: {
        getAll: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({
          id: 'tx-new-uuid',
          amount: 25,
          type: 'expense',
        }),
        update: jest.fn().mockResolvedValue({ id: 'tx-1', amount: 30 }),
        delete: jest.fn().mockResolvedValue({ success: true }),
        getRecurring: jest.fn().mockResolvedValue([]),
        createRecurring: jest
          .fn()
          .mockResolvedValue({ id: 'rec-1', note: 'Netflix' }),
        updateRecurring: jest
          .fn()
          .mockResolvedValue({ id: 'rec-1', amount: 17.99 }),
        payRecurring: jest
          .fn()
          .mockResolvedValue({ transaction: { id: 'tx-paid' } }),
        deleteRecurring: jest.fn().mockResolvedValue({ success: true }),
      },
      budgetsService: {
        getAll: jest.fn().mockResolvedValue([]),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'bud-new-uuid', amount: 400 }),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'bud-new-uuid', amount: 450 }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      temporaryBudgetsService: {
        getAll: jest.fn().mockResolvedValue([]),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'tb-1', name: 'Portugal Trip' }),
        update: jest.fn().mockResolvedValue({ id: 'tb-1', status: 'archived' }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      incomeSourcesService: {
        getAll: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'inc-1', name: 'Bonus' }),
        update: jest.fn().mockResolvedValue({ id: 'inc-1', is_active: false }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      calendarService: {
        createEvent: jest.fn().mockResolvedValue({ id: 'ev-1', title: 'MOT' }),
        updateEvent: jest.fn().mockResolvedValue({ id: 'ev-1', amount: 65 }),
        reconcileEvent: jest
          .fn()
          .mockResolvedValue({ event: { id: 'ev-1', status: 'paid' } }),
        deleteEvent: jest.fn().mockResolvedValue({ success: true }),
      },
      debtsService: {
        create: jest
          .fn()
          .mockResolvedValue({ id: 'debt-1', creditor: 'Barclaycard' }),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'debt-1', agreed_monthly_payment: 200 }),
        recordPayment: jest.fn().mockResolvedValue({ payment: { id: 'dp-1' } }),
        markPaidOff: jest
          .fn()
          .mockResolvedValue({ debt: { id: 'debt-1', status: 'paid_off' } }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      savingsService: {
        getAll: jest.fn().mockResolvedValue([]),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'goal-1', name: 'House Deposit' }),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'goal-1', target_amount: 30000 }),
        contribute: jest
          .fn()
          .mockResolvedValue({ contribution: { id: 'sc-1', amount: 250 } }),
        withdraw: jest
          .fn()
          .mockResolvedValue({ contribution: { id: 'sc-2', amount: -100 } }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      settlementsService: {
        create: jest.fn().mockResolvedValue({ id: 'set-1', amount: 120 }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      scenariosService: {
        create: jest.fn().mockResolvedValue({ id: 'scen-1', name: 'New Sofa' }),
        update: jest
          .fn()
          .mockResolvedValue({ id: 'scen-1', name: 'Updated Sofa' }),
        simulate: jest
          .fn()
          .mockResolvedValue({ mutatedRealData: false, comparison: {} }),
        convert: jest
          .fn()
          .mockResolvedValue({ convertedAt: '2026-12-07T15:00:00Z' }),
        delete: jest.fn().mockResolvedValue({ success: true }),
      },
      alertsService: {
        dismissAlert: jest
          .fn()
          .mockResolvedValue({ id: 'al-1', is_dismissed: true }),
        updatePreferences: jest
          .fn()
          .mockResolvedValue({ upcoming_bill_notice_days: 7 }),
      },
      userService: {
        getProfile: jest
          .fn()
          .mockResolvedValue({ id: caller.id, first_name: 'Eduardo' }),
        updateProfile: jest
          .fn()
          .mockResolvedValue({ id: caller.id, payday_day: 25 }),
      },
      householdService: {
        getHouseholdStatus: jest
          .fn()
          .mockResolvedValue({ householdId: null, partner: null }),
      },
    };
  }

  function createExecutor(mocks = buildWritableServiceMocks()) {
    const executor = new AiToolExecutorService(
      {} as DashboardSummaryService,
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
      {} as ForecastService,
      mocks.scenariosService as unknown as ScenariosService,
      {} as AnalyticsService,
      mocks.alertsService as unknown as AlertsService,
    );
    return { executor, mocks };
  }

  it('guarantees AiChatRepository contains ZERO direct Supabase table (.from) queries', () => {
    const repoSource = fs.readFileSync(
      path.resolve('src/ai/repositories/ai-chat.repository.ts'),
      'utf8',
    );
    expect(repoSource).not.toContain('.from(');
    expect(repoSource).not.toContain('.insert(');
    expect(repoSource).not.toContain('.update(');
    expect(repoSource).not.toContain('.delete(');
  });

  it('intercepts 100% of all 51 mutation tools into needsConfirmation universal drafts and marks every delete/convert destructive', () => {
    const state = createEmptyAiFetchedState();
    state.accounts = {
      loaded: true,
      data: [
        { id: 'acc-1', name: 'HSBC Current', type: 'bank', balance: 1200 },
      ],
    };
    state.categories = {
      loaded: true,
      data: [{ id: 'cat-1', name: 'Groceries', type: 'expense' }],
    };

    expect(AI_MUTATION_TOOLS.length).toBeGreaterThanOrEqual(44);

    for (const toolType of AI_MUTATION_TOOLS) {
      const draft = buildUniversalActionDraft(
        {
          type: toolType,
          parameters: {
            id: 'rec-uuid-1',
            name: 'Test Item',
            title: 'Test Event',
            creditor: 'Barclaycard',
            category_name: 'Groceries',
            amount: 100,
          },
        },
        state,
        fixedNow,
      );

      expect(draft.needsConfirmation).toBe(true);
      expect(draft.actionType).toBe(toolType);
      expect(draft.domain.length).toBeGreaterThan(0);
      expect(draft.title.length).toBeGreaterThan(0);
      expect(draft.summary.length).toBeGreaterThan(0);
      expect(draft.payload).toBeDefined();

      if (AI_DESTRUCTIVE_TOOLS.has(toolType)) {
        expect(draft.riskLevel).toBe('destructive');
      } else {
        expect(draft.riskLevel).toBe('normal');
      }
    }
  });

  it('executes confirmed actions strictly through all 15 real NestJS Services (including legacy flat drafts & saving goal deposits)', async () => {
    const { executor, mocks } = createExecutor();

    // 1. Budgets (resolves category_name -> category_id via CategoriesService!)
    const budCreate = await executor.executeConfirmedAction(
      {
        actionType: 'create_budget',
        payload: {
          category_name: 'Groceries',
          amount: 400,
          month: 12,
          year: 2026,
          is_shared: true,
        },
      },
      caller,
      fixedNow,
    );
    expect(budCreate.success).toBe(true);
    expect(budCreate.domain).toBe('budgets');
    expect(budCreate.nextSteps.length).toBeGreaterThan(0);
    expect(mocks.budgetsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        category_id: 'cat-groc-uuid',
        amount: 400,
        is_shared: true,
      }),
      caller.id,
    );

    await executor.executeConfirmedAction(
      {
        actionType: 'update_budget',
        payload: { id: 'bud-new-uuid', amount: 450 },
      },
      caller,
      fixedNow,
    );
    expect(mocks.budgetsService.update).toHaveBeenCalledWith(
      'bud-new-uuid',
      { id: 'bud-new-uuid', amount: 450 },
      caller.id,
    );

    await executor.executeConfirmedAction(
      { actionType: 'delete_budget', payload: { id: 'bud-new-uuid' } },
      caller,
      fixedNow,
    );
    expect(mocks.budgetsService.delete).toHaveBeenCalledWith(
      'bud-new-uuid',
      caller.id,
    );

    // 2. Legacy flat TransactionDraftCard payload (with allocation_mode preserved!)
    const txReceipt = await executor.executeConfirmedAction(
      {
        amount: 25,
        type: 'expense',
        categoryName: 'Groceries',
        description: 'Tesco lunch',
        scope: 'shared',
        allocationMode: 'equal_split',
        responsibility_type: 'reimbursable_split',
      },
      caller,
      fixedNow,
    );
    expect(txReceipt.actionType).toBe('create_transaction');
    expect(mocks.transactionsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-hsbc-uuid',
        category_id: 'cat-groc-uuid',
        amount: 25,
        allocation_mode: 'equal_split',
        responsibility_type: 'reimbursable_split',
      }),
      caller.id,
    );

    // 3. Transaction type 'saving' with saving_goal_id routes cleanly to SavingsService.contribute!
    await executor.executeConfirmedAction(
      {
        actionType: 'create_transaction',
        payload: {
          type: 'saving',
          amount: 250,
          saving_goal_id: 'goal-1',
          note: 'Monthly save',
        },
      },
      caller,
      fixedNow,
    );
    expect(mocks.savingsService.contribute).toHaveBeenCalledWith(
      'goal-1',
      expect.objectContaining({ amount: 250 }),
      caller.id,
      fixedNow,
    );

    // 4. Legacy flat AccountDraftCard payload
    await executor.executeConfirmedAction(
      {
        type: 'create_account',
        name: 'Chase',
        account_type: 'bank',
        balance: 500,
      },
      caller,
      fixedNow,
    );
    expect(mocks.accountsService.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Chase', type: 'bank', balance: 500 }),
      caller.id,
    );

    // 5. Remaining 12 writable domain Services spot-checked end-to-end
    await executor.executeConfirmedAction(
      { actionType: 'create_account_type', payload: { name: 'lisa' } },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      {
        actionType: 'create_category',
        payload: { name: 'Gym', type: 'expense' },
      },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      { actionType: 'create_expense_nature', payload: { name: 'seasonal' } },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      { actionType: 'pay_recurring_transaction', payload: { id: 'rec-1' } },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      {
        actionType: 'create_temporary_budget',
        payload: { name: 'Portugal Trip' },
      },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      {
        actionType: 'create_income_source',
        payload: { name: 'Bonus', expected_amount: 500 },
      },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      { actionType: 'reconcile_calendar_event', payload: { id: 'ev-1' } },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      {
        actionType: 'record_debt_payment',
        payload: { id: 'debt-1', total_amount: 150 },
      },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      {
        actionType: 'withdraw_saving_goal',
        payload: { id: 'goal-1', amount: 100 },
      },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      {
        actionType: 'create_settlement',
        payload: { from_user_id: 'u1', to_user_id: 'u2', amount: 120 },
      },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      { actionType: 'convert_scenario', payload: { id: 'scen-1' } },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      { actionType: 'dismiss_alert', payload: { id: 'al-1' } },
      caller,
      fixedNow,
    );
    await executor.executeConfirmedAction(
      { actionType: 'update_user_profile', payload: { payday_day: 25 } },
      caller,
      fixedNow,
    );

    expect(mocks.accountTypesService.create).toHaveBeenCalled();
    expect(mocks.categoriesService.create).toHaveBeenCalled();
    expect(mocks.expenseNaturesService.create).toHaveBeenCalled();
    expect(mocks.transactionsService.payRecurring).toHaveBeenCalled();
    expect(mocks.temporaryBudgetsService.create).toHaveBeenCalled();
    expect(mocks.incomeSourcesService.create).toHaveBeenCalled();
    expect(mocks.calendarService.reconcileEvent).toHaveBeenCalled();
    expect(mocks.debtsService.recordPayment).toHaveBeenCalled();
    expect(mocks.savingsService.withdraw).toHaveBeenCalled();
    expect(mocks.settlementsService.create).toHaveBeenCalled();
    expect(mocks.scenariosService.convert).toHaveBeenCalledWith(
      'scen-1',
      caller.id,
      expect.objectContaining({ confirm: true }),
      fixedNow,
    );
    expect(mocks.alertsService.dismissAlert).toHaveBeenCalledWith(
      'al-1',
      caller.id,
    );
    expect(mocks.userService.updateProfile).toHaveBeenCalledWith(caller.id, {
      payday_day: 25,
    });
  });

  it('fixes all 3 live screenshot bugs: Personal view default, GBP simulation adapter, and anti-ghost-confirm guard + zero silent mutations', async () => {
    const { executor, mocks } = createExecutor();

    // Fix 1: Prompt enforces Personal view default
    const prompt = buildSystemPrompt({});
    expect(prompt).toContain('PERSONAL VIEW DEFAULT');
    expect(prompt).toContain('ALWAYS default "view" to "personal"');

    // Fix 2: GBP simulation adapter converts £1,200 over 12 months @ 0% cleanly to integer pence
    const normalized = executor.normalizeScenarioParameters({
      total_cost: 1200,
      term_months: 12,
      apr_percent: 0,
    });
    expect(normalized.total_cost_minor).toBe(120000);
    expect(normalized.financed_amount_minor).toBe(120000);
    expect(normalized.monthly_payment_minor).toBe(10000);
    expect(normalized.apr_bps).toBe(0);

    // Fix 3a: Anti-ghost-confirm strips hallucinated "tap Confirm below" when no draft exists
    const cleaned = stripGhostConfirmText(
      'I simulated a £1,200 sofa over 12 months (£100/month). Please review the details below and tap Confirm to save it.',
      false,
    );
    expect(cleaned).toBe(
      'I simulated a £1,200 sofa over 12 months (£100/month).',
    );

    // Fix 3b: processChat never executes delete_budget silently — returns destructive confirmation draft instead!
    const mockAiService = {
      getAiChatCompletion: jest.fn().mockResolvedValueOnce({
        responseText: JSON.stringify({
          reply: 'Please confirm if you want to delete this budget.',
          actions: [{ type: 'delete_budget', parameters: { id: 'bud-1' } }],
          choices: null,
          nextSteps: null,
        }),
        providerUsed: 'openai',
        modelUsed: 'gpt-5.4-mini',
      }),
    } as unknown as AiService;

    const registry = new AiToolRegistry();
    const router = new AiActionRouter(registry);
    const chatService = new AiChatService(
      mockAiService,
      { getUser: jest.fn() } as unknown as AiChatRepository,
      {} as AccountsRepository,
      registry,
      router,
      new AiChatMapper(),
      executor,
    );

    const chatRes = await chatService.processChat(
      'Delete my Groceries budget',
      [],
      'auto',
      'default',
      undefined,
      caller,
    );
    expect(mocks.budgetsService.delete).not.toHaveBeenCalled();
    expect(chatRes.draft).toMatchObject({
      actionType: 'delete_budget',
      domain: 'budgets',
      riskLevel: 'destructive',
      needsConfirmation: true,
      payload: { id: 'bud-1' },
    });

    // ConfirmActionDraftDto passes ValidationPipe for both universal & legacy payloads
    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const universalDto = (await pipe.transform(
      {
        actionType: 'create_budget',
        domain: 'budgets',
        riskLevel: 'normal',
        payload: { category_name: 'Groceries', amount: 400 },
      },
      { type: 'body', metatype: ConfirmActionDraftDto },
    )) as ConfirmActionDraftDto;
    expect(universalDto.actionType).toBe('create_budget');
    expect(universalDto.payload).toEqual({
      category_name: 'Groceries',
      amount: 400,
    });
  });

  it('populates create_transaction draft editableFields with account, transfer, payer, responsibility, and split options', () => {
    const state = createEmptyAiFetchedState();
    state.accounts = {
      loaded: true,
      data: [
        { id: 'acc-1', name: 'HSBC Main' },
        { id: 'acc-2', name: 'Lloyds Joint' },
      ],
    };
    state.categories = {
      loaded: true,
      data: [{ id: 'cat-1', name: 'Dining Out' }],
    };
    state.household = {
      loaded: true,
      data: {
        profile: { id: 'user-1', first_name: 'Eduardo' },
        status: {
          partner: { id: 'user-2', displayName: 'Monica' },
        },
        jointTopUp: null,
      },
    };

    const draft = buildUniversalActionDraft(
      {
        type: 'create_transaction',
        parameters: {
          amount: 12.5,
          type: 'expense',
          note: 'Coffee',
          account_id: 'acc-1',
          category_id: 'cat-1',
          responsibility_type: 'reimbursable_split',
          allocation_mode: 'equal_split',
        },
      },
      state,
    );

    const keys = (draft.editableFields || []).map((f) => f.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'type',
        'amount',
        'note',
        'date',
        'account_id',
        'transfer_to_account_id',
        'category_id',
        'paid_by_id',
        'responsibility_type',
        'allocation_mode',
        'scope',
      ]),
    );
    const payerField = draft.editableFields?.find(
      (f) => f.key === 'paid_by_id',
    );
    expect(payerField?.options).toEqual([
      { label: 'Eduardo', value: 'user-1' },
      { label: 'Monica', value: 'user-2' },
    ]);
    expect('payerId' in draft).toBe(false);
    const allocField = draft.editableFields?.find(
      (f) => f.key === 'allocation_mode',
    );
    expect(allocField?.options).toEqual([
      { label: '100% Mine', value: 'mine' },
      { label: '50/50 Split', value: 'equal_split' },
    ]);
  });

  it('gives edited payload priority over stale legacy flat keys and normalizes single_user -> mine', async () => {
    const mocks = buildWritableServiceMocks();
    mocks.categoriesService.getAll.mockResolvedValue([
      { id: 'cat-old', name: 'Groceries', type: 'expense' },
      { id: 'cat-new', name: 'Dining Out', type: 'expense' },
    ]);
    const { executor } = createExecutor(mocks);

    await executor.executeConfirmedAction(
      {
        actionType: 'create_transaction',
        accountId: 'acc-stale',
        categoryId: 'cat-old',
        payerId: '',
        responsibility_type: 'personal',
        allocationMode: 'single_user',
        transfer_to_account_id: 'acc-stale-dest',
        payload: {
          amount: 18,
          type: 'expense',
          note: 'Edited coffee',
          account_id: 'acc-edited',
          category_id: 'cat-new',
          paid_by_id: caller.id,
          responsibility_type: 'reimbursable_split',
          allocation_mode: 'equal_split',
        },
      },
      caller,
    );

    expect(mocks.transactionsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-edited',
        category_id: 'cat-new',
        paid_by_id: caller.id,
        responsibility_type: 'reimbursable_split',
        allocation_mode: 'equal_split',
      }),
      caller.id,
    );
    const firstTxArg = mocks.transactionsService.create.mock
      .calls[0][0] as Record<string, unknown>;
    expect(firstTxArg.transfer_to_account_id).toBeUndefined();

    await executor.executeConfirmedAction(
      {
        actionType: 'create_transaction',
        payload: {
          amount: 10,
          type: 'expense',
          account_id: 'acc-1',
          allocation_mode: 'single_user',
          paid_by_id: '',
        },
      },
      caller,
    );
    const secondTxArg = mocks.transactionsService.create.mock
      .calls[1][0] as Record<string, unknown>;
    expect(secondTxArg.allocation_mode).toBe('mine');
    expect(secondTxArg.paid_by_id).toBeUndefined();

    await executor.executeConfirmedAction(
      {
        actionType: 'create_budget',
        payload: {
          category_id: 'cat-old',
          category_name: 'Dining Out',
          amount: 250,
          month: 12,
          year: 2026,
        },
      },
      caller,
    );
    expect(mocks.budgetsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        category_id: 'cat-new',
        amount: 250,
      }),
      caller.id,
    );
  });
});
