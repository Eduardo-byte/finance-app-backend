import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { TemporaryBudgetsRepository } from 'src/repositories/temporary-budgets/temporary-budgets.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { BudgetsService } from 'src/services/budgets/budgets.service';
import { TemporaryBudgetsService } from 'src/services/temporary-budgets/temporary-budgets.service';
import { calculateTemporaryBudgetAffordability } from 'src/utils/budgets/temporary-budget.util';

describe('Shared Budgets & Temporary Holiday Budget Overrides (Milestone 4.2 / Section 19 Checks 7-8)', () => {
  const EDUARDO_ID = 'eduardo-uuid';
  const CAT_GROCERIES = 'cat-groceries';
  const CAT_FUEL = 'cat-fuel';
  const CAT_DINING = 'cat-dining';

  describe('SQL Migration Assertions (20261201163500)', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/20261201163500_shared_budgets_and_temporary_budget_plans.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    it('extends public.budgets with is_shared, expense_kind, and household partner RLS', () => {
      expect(sql).toContain(
        'ADD COLUMN IF NOT EXISTS is_shared BOOLEAN NOT NULL DEFAULT false',
      );
      expect(sql).toContain(
        "ADD COLUMN IF NOT EXISTS expense_kind TEXT NOT NULL DEFAULT 'variable'",
      );
      expect(sql).toContain("CHECK (expense_kind IN ('fixed', 'variable'))");
      expect(sql).toContain(
        'CREATE POLICY "Users can view own or shared budgets"',
      );
      expect(sql).toContain(
        'CREATE POLICY "Users can update own or shared budgets"',
      );
    });

    it('creates temporary_budget_plans, temporary_budget_items, and non-recursive RLS helper', () => {
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.temporary_budget_plans',
      );
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.temporary_budget_items',
      );
      expect(sql).toContain(
        'CREATE OR REPLACE FUNCTION public.can_access_temporary_budget_plan(',
      );
      expect(sql).toContain('SECURITY DEFINER SET search_path = public');
      expect(sql).toContain(
        'ALTER TABLE public.temporary_budget_plans ENABLE ROW LEVEL SECURITY;',
      );
      expect(sql).toContain(
        'ALTER TABLE public.temporary_budget_items ENABLE ROW LEVEL SECURITY;',
      );
    });
  });

  describe('Section 19 Exact-Penny Holiday Acceptance Fixtures (Checks 7 & 8)', () => {
    it('computes exact £1,213.27 before savings/holiday and £613.27 available holiday budget without modifying standard budgets', () => {
      // Test fixture values from PRD Section 7.2 (Section 19 Acceptance Checks 7 & 8)
      const result = calculateTemporaryBudgetAffordability({
        expectedIncomeMinor: 244000, // £2,440.00
        baseFixedCommitmentsMinor: 86673, // £710.73 household bills + £156.00 personal recurring = £866.73
        savingsContributionMinor: 50000, // £500.00
        safetyBufferMinor: 10000, // £100.00
        standardVariableBudgets: [
          { category_id: CAT_GROCERIES, amount_minor: 60000 }, // Standard £600.00 (replaced!)
          { category_id: CAT_FUEL, amount_minor: 10000 }, // Standard £100.00 (replaced!)
        ],
        items: [
          {
            category_id: CAT_GROCERIES,
            label: 'Holiday month UK groceries & nappies',
            item_kind: 'override_expense',
            planned_amount_minor: 27000, // £270.00
            replaces_standard_category: true,
          },
          {
            category_id: CAT_FUEL,
            label: 'Holiday month UK fuel',
            item_kind: 'override_expense',
            planned_amount_minor: 4000, // £40.00
            replaces_standard_category: true,
          },
          {
            category_id: null,
            label: 'Other planned expenses',
            item_kind: 'override_expense',
            planned_amount_minor: 5000, // £50.00
            replaces_standard_category: false,
          },
        ],
      });

      expect(result.totalFixedCommitmentsMinor).toBe(86673);
      expect(result.unreplacedStandardVariableBudgetsMinor).toBe(0);
      expect(result.temporaryOverrideExpensesMinor).toBe(36000);
      expect(result.availableBeforeSavingsAndHolidayMinor).toBe(121327);
      expect(result.availableBeforeSavingsAndHoliday).toBe(1213.27);
      expect(result.availableHolidayBudgetMinor).toBe(61327);
      expect(result.availableHolidayBudget).toBe(613.27);
      expect(result.isAffordable).toBe(true);
      expect(result.replacedCategoryIds).toEqual([CAT_GROCERIES, CAT_FUEL]);
      expect(result.breakdown.length).toBeGreaterThanOrEqual(6);
    });

    it('tracks planned holiday_expense items against the £613.27 holiday budget and flags unaffordable shortfalls', () => {
      const affordable = calculateTemporaryBudgetAffordability({
        expectedIncomeMinor: 244000,
        baseFixedCommitmentsMinor: 86673,
        savingsContributionMinor: 50000,
        safetyBufferMinor: 10000,
        items: [
          {
            label: 'Groceries & nappies',
            item_kind: 'override_expense',
            planned_amount_minor: 27000,
          },
          {
            label: 'Fuel',
            item_kind: 'override_expense',
            planned_amount_minor: 4000,
          },
          {
            label: 'Other',
            item_kind: 'override_expense',
            planned_amount_minor: 5000,
          },
          {
            label: 'Airport parking',
            item_kind: 'holiday_expense',
            planned_amount_minor: 6500,
          },
          {
            label: 'Car rental & spending money',
            item_kind: 'holiday_expense',
            planned_amount_minor: 45000,
          },
        ],
      });
      expect(affordable.availableHolidayBudget).toBe(613.27);
      expect(affordable.plannedHolidayExpenses).toBe(515);
      expect(affordable.remainingHolidayHeadroom).toBe(98.27);
      expect(affordable.isAffordable).toBe(true);

      const overBudget = calculateTemporaryBudgetAffordability({
        expectedIncomeMinor: 244000,
        baseFixedCommitmentsMinor: 86673,
        savingsContributionMinor: 50000,
        safetyBufferMinor: 10000,
        items: [
          {
            label: 'Overrides',
            item_kind: 'override_expense',
            planned_amount_minor: 36000,
          },
          {
            label: 'Expensive hotel & flights',
            item_kind: 'holiday_expense',
            planned_amount_minor: 70000, // £700 > £613.27
          },
        ],
      });
      expect(overBudget.remainingHolidayHeadroom).toBe(-86.73);
      expect(overBudget.isAffordable).toBe(false);
    });
  });

  describe('TemporaryBudgetsService Orchestration & Live Derivation', () => {
    let service: TemporaryBudgetsService;

    const mockTempRepo = {
      getAllPlans: jest.fn(),
      findPlanById: jest.fn(),
      getItemsByPlanIds: jest.fn(),
      createPlan: jest.fn(),
      updatePlan: jest.fn(),
      deletePlan: jest.fn(),
      replaceItemsForPlan: jest.fn(),
    };
    const mockIncomeRepo = { getAll: jest.fn() };
    const mockTxRepo = { fetchActiveRecurring: jest.fn() };
    const mockBudgetsRepo = { fetchActiveBudgets: jest.fn() };

    beforeEach(async () => {
      jest.clearAllMocks();
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TemporaryBudgetsService,
          { provide: TemporaryBudgetsRepository, useValue: mockTempRepo },
          { provide: IncomeSourcesRepository, useValue: mockIncomeRepo },
          { provide: TransactionsRepository, useValue: mockTxRepo },
          { provide: BudgetsRepository, useValue: mockBudgetsRepo },
        ],
      }).compile();

      service = module.get<TemporaryBudgetsService>(TemporaryBudgetsService);
    });

    it('creates a holiday plan with items and rolls back plan row if item insertion fails', async () => {
      mockTempRepo.createPlan.mockResolvedValueOnce({
        id: 'plan-1',
        user_id: EDUARDO_ID,
        name: 'Portugal Holiday',
        cycle_start: '2026-08-04',
        cycle_end: '2026-09-03',
        safety_buffer_minor: 10000,
        savings_contribution_minor: 50000,
        expected_income_override_minor: null,
        fixed_commitments_override_minor: null,
        is_shared: false,
        status: 'active',
        created_at: '2026-07-01T10:00:00Z',
      });
      mockTempRepo.replaceItemsForPlan.mockRejectedValueOnce(
        new Error('Item insert failed'),
      );
      mockTempRepo.deletePlan.mockResolvedValueOnce({ success: true });

      await expect(
        service.create(
          {
            name: 'Portugal Holiday',
            cycle_start: '2026-08-04',
            cycle_end: '2026-09-03',
            safety_buffer: 100,
            savings_contribution: 500,
            items: [
              {
                label: 'Groceries',
                item_kind: 'override_expense',
                planned_amount: 270,
              },
            ],
          },
          EDUARDO_ID,
        ),
      ).rejects.toThrow('Item insert failed');

      expect(mockTempRepo.deletePlan).toHaveBeenCalledWith('plan-1');
    });

    it('derives live affordability from income_sources, recurring bills, and unreplaced standard budgets without mutating budgets', async () => {
      mockTempRepo.findPlanById.mockResolvedValueOnce({
        id: 'plan-live',
        user_id: EDUARDO_ID,
        name: 'August Holiday',
        cycle_start: '2026-08-04',
        cycle_end: '2026-09-03',
        safety_buffer_minor: 10000, // £100
        savings_contribution_minor: 50000, // £500
        expected_income_override_minor: null,
        fixed_commitments_override_minor: null,
        is_shared: false,
        status: 'active',
        created_at: '2026-07-10T10:00:00Z',
      });
      mockTempRepo.getItemsByPlanIds.mockResolvedValueOnce([
        {
          id: 'i-1',
          plan_id: 'plan-live',
          category_id: CAT_GROCERIES,
          label: 'UK Groceries & Nappies',
          item_kind: 'override_expense',
          planned_amount_minor: 27000,
          planned_date: '2026-08-05',
          replaces_standard_category: true,
        },
        {
          id: 'i-2',
          plan_id: 'plan-live',
          category_id: CAT_FUEL,
          label: 'UK Fuel',
          item_kind: 'override_expense',
          planned_amount_minor: 4000,
          planned_date: '2026-08-06',
          replaces_standard_category: true,
        },
        {
          id: 'i-3',
          plan_id: 'plan-live',
          category_id: null,
          label: 'Other expenses',
          item_kind: 'override_expense',
          planned_amount_minor: 5000,
          planned_date: null,
          replaces_standard_category: false,
        },
      ]);
      mockIncomeRepo.getAll.mockResolvedValueOnce([
        {
          id: 'inc-1',
          expected_amount_minor: 244000,
          frequency: 'monthly',
          is_active: true,
        },
      ]);
      mockTxRepo.fetchActiveRecurring.mockResolvedValueOnce([
        {
          id: 'rec-bills',
          user_id: EDUARDO_ID,
          category_id: 'cat-bills',
          amount: 710.73,
          type: 'expense',
          frequency: 'monthly',
        },
        {
          id: 'rec-personal',
          user_id: EDUARDO_ID,
          category_id: 'cat-loan',
          amount: 156,
          type: 'expense',
          frequency: 'monthly',
        },
      ]);
      mockBudgetsRepo.fetchActiveBudgets.mockResolvedValueOnce([
        // Replaced standard groceries & fuel budgets -> ignored in favor of overrides!
        {
          id: 'b-groc',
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
        // Overlapping fixed budget on cat-bills -> NOT double-counted!
        {
          id: 'b-bills',
          user_id: EDUARDO_ID,
          category_id: 'cat-bills',
          amount: 710.73,
          expense_kind: 'fixed',
        },
        // Partner's personal budget -> excluded from Eduardo's personal plan!
        {
          id: 'b-partner',
          user_id: 'monica-uuid',
          category_id: CAT_DINING,
          amount: 200,
          expense_kind: 'variable',
        },
      ]);

      const result = await service.getAffordability('plan-live', EDUARDO_ID);

      expect(result.incomeSource).toBe('active_income_sources');
      expect(result.fixedCommitmentsSource).toBe('recurring_and_fixed_budgets');
      expect(result.standardBudgetsModified).toBe(false);
      expect(result.availableBeforeSavingsAndHoliday).toBe(1213.27);
      expect(result.availableHolidayBudget).toBe(613.27);
      expect(result.isAffordable).toBe(true);
    });

    it('validates invalid date ranges, status, item kinds, and missing plans', async () => {
      await expect(
        service.create(
          {
            name: 'Bad Dates',
            cycle_start: '2026-08-20',
            cycle_end: '2026-08-01',
          },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(
          {
            name: 'Bad Item',
            cycle_start: '2026-08-01',
            cycle_end: '2026-08-31',
            items: [
              { label: 'X', item_kind: 'invalid_kind', planned_amount: 10 },
            ],
          },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      mockTempRepo.findPlanById.mockResolvedValueOnce(null);
      await expect(
        service.getAffordability('missing-plan', EDUARDO_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('BudgetsService Shared & Expense-Kind Validation', () => {
    it('accepts is_shared & expense_kind and rejects invalid values', async () => {
      const mockRepo = {
        getAll: jest.fn(),
        create: jest
          .fn()
          .mockImplementation((body: Record<string, unknown>) =>
            Promise.resolve({ id: 'b-1', ...body }),
          ),
        update: jest
          .fn()
          .mockImplementation((_id: string, patch: unknown) =>
            Promise.resolve({ id: 'b-1', patch }),
          ),
        delete: jest.fn(),
      };
      const budgetsService = new BudgetsService(
        mockRepo as unknown as BudgetsRepository,
      );

      await budgetsService.create(
        {
          category_id: CAT_GROCERIES,
          amount: 600,
          month: 12,
          year: 2026,
          is_shared: true,
          expense_kind: 'variable',
        },
        EDUARDO_ID,
      );
      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ is_shared: true, expense_kind: 'variable' }),
        EDUARDO_ID,
      );

      await expect(
        budgetsService.create(
          { category_id: CAT_GROCERIES, amount: 100, expense_kind: 'luxury' },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        budgetsService.update('b-1', { is_shared: 'yes' }, EDUARDO_ID),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
