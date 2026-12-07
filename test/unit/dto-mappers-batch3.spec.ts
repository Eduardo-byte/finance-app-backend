import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { AiChatMapper } from 'src/ai/mappers/ai-chat.mapper';
import {
  AiChatRequestDto,
  ConfirmActionDraftDto,
} from 'src/ai/models/ai-chat.dto';
import { AnalyticsMapper } from 'src/mappers/analytics/analytics.mapper';
import { DashboardMapper } from 'src/mappers/dashboard/dashboard.mapper';
import { DebtsMapper } from 'src/mappers/debts/debts.mapper';
import { ForecastMapper } from 'src/mappers/forecast/forecast.mapper';
import { ImportsMapper } from 'src/mappers/imports/imports.mapper';
import { ScenariosMapper } from 'src/mappers/scenarios/scenarios.mapper';
import { AnalyticsQueryDto } from 'src/models/analytics.dto';
import {
  DashboardStatsQueryDto,
  DashboardSummaryQueryDto,
} from 'src/models/dashboard.dto';
import {
  CreateDebtDto,
  DebtsListQueryDto,
  MarkDebtPaidDto,
  RecordDebtPaymentDto,
  SimulateBalanceTransferDto,
  UpdateDebtDto,
} from 'src/models/debts.dto';
import { ForecastQueryDto } from 'src/models/forecast.dto';
import {
  ConfirmImportDto,
  ListImportsQueryDto,
  ParseStatementImportDto,
  UpdateImportRowDto,
} from 'src/models/imports.dto';
import {
  ConvertScenarioDto,
  CreateScenarioDto,
  ScenariosListQueryDto,
  SimulateScenarioDto,
  UpdateScenarioDto,
} from 'src/models/scenarios.dto';

describe('Batch 3 DTO ValidationPipe & Pure Mappers (Final 7 Domains)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
  });

  const validateBody = async <T>(
    metatype: new () => T,
    payload: Record<string, unknown>,
  ): Promise<T> => {
    return (await pipe.transform(payload, {
      type: 'body',
      metatype,
    })) as T;
  };

  const validateQuery = async <T>(
    metatype: new () => T,
    payload: Record<string, unknown>,
  ): Promise<T> => {
    return (await pipe.transform(payload, {
      type: 'query',
      metatype,
    })) as T;
  };

  describe('Debts DTOs & DebtsMapper', () => {
    it('validates debt CRUD, payment, mark-paid, and balance-transfer simulator DTOs', async () => {
      const listQ = await validateQuery(DebtsListQueryDto, {
        view: 'personal',
        status: 'active',
      });
      expect(listQ).toEqual({ view: 'personal', status: 'active' });

      const created = await validateBody(CreateDebtDto, {
        creditor: 'Barclaycard 0%',
        debt_type: 'credit_card',
        outstanding_balance: 1800,
        apr_percent: 24.9,
        promo_apr_percent: 0,
        promo_expiry_date: '2027-06-01',
        payment_day: 15,
        user_id: 'spoof',
      });
      expect(created).not.toHaveProperty('user_id');
      expect(created.creditor).toBe('Barclaycard 0%');

      const updated = await validateBody(UpdateDebtDto, {
        id: 'debt-1',
        status: 'active',
        agreed_monthly_payment: 200,
      });
      expect(updated.id).toBe('debt-1');

      const payment = await validateBody(RecordDebtPaymentDto, {
        amount: 200,
        payment_kind: 'scheduled',
        create_transaction: true,
      });
      expect(payment.amount).toBe(200);

      const markPaid = await validateBody(MarkDebtPaidDto, {
        record_final_payment: false,
      });
      expect(markPaid.record_final_payment).toBe(false);

      const sim = await validateBody(SimulateBalanceTransferDto, {
        outstanding_balance: 3000,
        current_apr_percent: 24.9,
        transfer_fee_percent: 2.9,
        new_promo_apr_percent: 0,
        new_promo_months: 18,
      });
      expect(sim.new_promo_months).toBe(18);

      await expect(
        validateBody(CreateDebtDto, {
          creditor: 'Bad',
          debt_type: 'loan_shark',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(CreateDebtDto, {
          creditor: 'Bad Day',
          payment_day: 40,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('maps debt records and payments cleanly via DebtsMapper', () => {
      const mapper = new DebtsMapper();
      const payment = mapper.toPaymentResponse({
        id: 'pay-1',
        debt_id: 'debt-1',
        user_id: 'u1',
        transaction_id: null,
        payment_date: '2026-12-07',
        total_minor: 20000,
        principal_minor: 18000,
        interest_minor: 1500,
        fee_minor: 500,
        payment_kind: 'regular',
        note: null,
        created_at: '2026-12-07T00:00:00Z',
      });
      expect(payment.total).toBe(200);
      expect(payment.principal).toBe(180);
      expect(payment.interest).toBe(15);
      expect(payment.fee).toBe(5);
    });
  });

  describe('Forecast & Scenarios DTOs + Mappers', () => {
    it('validates ForecastQueryDto and normalizes budget rows via ForecastMapper', async () => {
      const valid = await validateQuery(ForecastQueryDto, {
        months: '24',
        view: 'household',
        mode: 'conservative',
        include_daily: 'true',
        daily_days: '90',
      });
      expect(valid.months).toBe(24);
      expect(valid.daily_days).toBe(90);

      await expect(
        validateQuery(ForecastQueryDto, { months: '48' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateQuery(ForecastQueryDto, { mode: 'wild_guess' }),
      ).rejects.toThrow(BadRequestException);

      const mappedBudgets = new ForecastMapper().toBudgetInputs([
        {
          id: 'b1',
          user_id: 'u1',
          category_id: 'c1',
          amount: 400,
          is_shared: true,
          expense_kind: null,
          categories: { name: 'Groceries' },
        },
      ]);
      expect(mappedBudgets[0]).toEqual({
        id: 'b1',
        user_id: 'u1',
        category_id: 'c1',
        category_name: 'Groceries',
        amount: 400,
        is_shared: true,
        expense_kind: 'variable',
      });
    });

    it('validates Scenarios DTOs and shapes convert response via ScenariosMapper', async () => {
      expect(
        await validateQuery(ScenariosListQueryDto, { view: 'personal' }),
      ).toEqual({ view: 'personal' });

      const created = await validateBody(CreateScenarioDto, {
        name: 'Summer Holiday',
        scenario_type: 'holiday',
        assumptions_mode: 'expected',
        parameters_json: { amount: 1500 },
        owner_scope: 'household',
      });
      expect(created.scenario_type).toBe('holiday');

      const updated = await validateBody(UpdateScenarioDto, {
        name: 'Italy Trip',
      });
      expect(updated.name).toBe('Italy Trip');

      const sim = await validateBody(SimulateScenarioDto, {
        scenario_type: 'savings_change',
        view: 'personal',
        mode: 'expected',
        months: 12,
        include_daily: false,
      });
      expect(sim.months).toBe(12);

      const conv = await validateBody(ConvertScenarioDto, {
        confirm: true,
        months: 12,
      });
      expect(conv.confirm).toBe(true);

      await expect(
        validateBody(CreateScenarioDto, {
          name: 'Bad',
          scenario_type: 'win_lottery',
        }),
      ).rejects.toThrow(BadRequestException);

      const mapped = new ScenariosMapper().toConvertResult({
        scenario: {
          id: 'sc-1',
          user_id: 'u1',
          name: 'Trip',
          scenario_type: 'holiday',
          assumptions_mode: 'expected',
          parameters_json: {},
          owner_scope: 'personal',
          converted_at: '2026-12-07T00:00:00Z',
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-07T00:00:00Z',
        },
        createdPlannedEvents: [],
        createdDebts: [],
        convertedAt: '2026-12-07T00:00:00Z',
      });
      expect(mapped.convertedAt).toBe('2026-12-07T00:00:00Z');
    });
  });

  describe('Imports DTOs & ImportsMapper', () => {
    it('validates parse, row patch, confirm, and list query DTOs', async () => {
      expect(
        await validateQuery(ListImportsQueryDto, { account_id: 'acc-1' }),
      ).toEqual({ account_id: 'acc-1' });

      const parse = await validateBody(ParseStatementImportDto, {
        account_id: 'acc-1',
        file_name: 'hsbc.csv',
        file_format: 'csv',
        institution: 'auto',
        csv_text: 'Date,Description,Amount\n01/12/2026,TESCO,-12.50',
      });
      expect(parse.institution).toBe('auto');

      const rowPatch = await validateBody(UpdateImportRowDto, {
        merchant_normalized: 'Tesco',
        suggested_type: 'expense',
        row_status: 'ready',
      });
      expect(rowPatch.row_status).toBe('ready');

      const confirm = await validateBody(ConfirmImportDto, {
        skip_review_required: true,
        row_ids: ['r1', 'r2'],
        default_scope: 'private',
      });
      expect(confirm.row_ids).toEqual(['r1', 'r2']);

      await expect(
        validateBody(ParseStatementImportDto, {
          account_id: 'acc-1',
          file_format: 'docx',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(UpdateImportRowDto, { row_status: 'committed' }),
      ).rejects.toThrow(BadRequestException);

      const mapper = new ImportsMapper();
      expect(mapper.toListResponse([])).toEqual([]);
    });
  });

  describe('Dashboard & Analytics DTOs + Mappers', () => {
    it('validates dashboard and analytics query DTOs and maps options/budgets cleanly', async () => {
      const statsQ = await validateQuery(DashboardStatsQueryDto, {
        showAiInsights: 'false',
      });
      const summaryQ = await validateQuery(DashboardSummaryQueryDto, {
        showAiInsights: 'false',
        view: 'household',
        cycle: 'payday',
      });
      const dashMapper = new DashboardMapper();
      expect(dashMapper.toStatsSkipAi(statsQ)).toBe(true);
      expect(dashMapper.toSummaryOptions(summaryQ)).toEqual({
        skipAi: true,
        view: 'household',
        cycle: 'payday',
      });

      await expect(
        validateQuery(DashboardSummaryQueryDto, { view: 'invalid' }),
      ).rejects.toThrow(BadRequestException);

      const analyticsQ = await validateQuery(AnalyticsQueryDto, {
        month: '12',
        year: '2026',
        filter: 'my_share',
        cycle_mode: 'payday',
      });
      expect(analyticsQ.filter).toBe('my_share');

      await expect(
        validateQuery(AnalyticsQueryDto, { filter: 'everyone' }),
      ).rejects.toThrow(BadRequestException);

      const mapped = new AnalyticsMapper().toBudgetInputs([
        {
          id: 'b1',
          user_id: 'u1',
          category_id: 'c1',
          amount: 200,
          categories: [{ name: 'Dining Out' }],
        },
      ]);
      expect(mapped[0].category_name).toBe('Dining Out');
      expect(mapped[0].expense_kind).toBe('variable');
    });
  });

  describe('src/ai/ DTOs & AiChatMapper', () => {
    it('validates /ai/chat and live TransactionDraftCard & AccountDraftCard /ai/confirm-action payloads', async () => {
      const chat = await validateBody(AiChatRequestDto, {
        message: 'What is my balance?',
        history: [
          { role: 'user', content: 'Hi' },
          { role: 'assistant', content: 'Hello!' },
        ],
        provider: 'local',
        model: 'gemma4:e4b',
        injected: 'strip-me',
      });
      expect(chat).not.toHaveProperty('injected');
      expect(chat.history).toHaveLength(2);

      const txDraft = await validateBody(ConfirmActionDraftDto, {
        type: 'expense',
        amount: 14.5,
        description: 'Tesco',
        categoryName: 'Groceries',
        categoryId: 'cat-1',
        accountId: 'acc-1',
        scope: 'household',
        confidence: 0.92,
        needsConfirmation: true,
        user_id: 'spoof',
      });
      expect(txDraft).not.toHaveProperty('user_id');
      expect(txDraft.amount).toBe(14.5);

      const accDraft = await validateBody(ConfirmActionDraftDto, {
        type: 'create_account',
        name: 'Chase Savings',
        account_type: 'savings',
        balance: 500,
        confidence: 0.95,
        needsConfirmation: true,
      });
      expect(accDraft.type).toBe('create_account');
      expect(accDraft.name).toBe('Chase Savings');

      await expect(
        validateBody(AiChatRequestDto, { message: '' }),
      ).rejects.toThrow(BadRequestException);

      const mapper = new AiChatMapper();
      const ctx = mapper.toSystemContext(
        {
          accounts: {
            loaded: true,
            data: [{ id: 'a1', name: 'HSBC', type: 'bank', balance: 1200 }],
          },
          categories: { loaded: false, data: null },
          recentTransactions: { loaded: false, data: null },
          budgets: { loaded: false, data: null },
          recurringBills: { loaded: false, data: null },
          savingGoals: { loaded: false, data: null },
        },
        [{ id: 'u1', display_name: 'Eduardo' }],
      );
      expect(ctx.totalBalance).toBe(1200);
      expect(ctx.formattedAccounts).toContain('[UUID: "a1"] HSBC');
      expect(ctx.formattedAccounts).toContain('£1200.00');
      expect(ctx.householdMembers).toEqual([
        { id: 'u1', displayName: 'Eduardo' },
      ]);
    });
  });
});
