import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BudgetsRepository } from 'src/repositories/budgets.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources.repository';
import {
  CreateTemporaryBudgetItemInsert,
  CreateTemporaryBudgetPlanInsert,
  TemporaryBudgetItemRecord,
  TemporaryBudgetPlanRecord,
  TemporaryBudgetsRepository,
} from 'src/repositories/temporary-budgets.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { normalizeRecurringToMonthlyMinor } from 'src/utils/account-eligibility.util';
import { parseUtcDate } from 'src/utils/payday-cycle.util';
import {
  calculateTemporaryBudgetAffordability,
  StandardVariableBudgetInput,
  TemporaryBudgetAffordabilityResult,
  TemporaryBudgetItemKind,
  TemporaryBudgetStatus,
  VALID_TEMPORARY_BUDGET_ITEM_KINDS,
  VALID_TEMPORARY_BUDGET_STATUSES,
} from 'src/utils/temporary-budget.util';

export interface TemporaryBudgetItemPayload {
  category_id?: unknown;
  label?: unknown;
  item_kind?: unknown;
  planned_amount?: unknown;
  planned_amount_minor?: unknown;
  planned_date?: unknown;
  replaces_standard_category?: unknown;
}

export interface TemporaryBudgetPlanPayload {
  id?: unknown;
  name?: unknown;
  cycle_start?: unknown;
  cycle_end?: unknown;
  safety_buffer?: unknown;
  safety_buffer_minor?: unknown;
  savings_contribution?: unknown;
  savings_contribution_minor?: unknown;
  expected_income_override?: unknown;
  expected_income_override_minor?: unknown;
  fixed_commitments_override?: unknown;
  fixed_commitments_override_minor?: unknown;
  is_shared?: unknown;
  status?: unknown;
  items?: unknown;
}

export interface FormattedTemporaryBudgetItem extends TemporaryBudgetItemRecord {
  planned_amount: number;
}

export interface TemporaryBudgetPlanResponse extends TemporaryBudgetPlanRecord {
  safety_buffer: number;
  savings_contribution: number;
  expected_income_override: number | null;
  fixed_commitments_override: number | null;
  items: FormattedTemporaryBudgetItem[];
}

export interface TemporaryBudgetAffordabilityResponse extends TemporaryBudgetAffordabilityResult {
  planId: string;
  planName: string;
  cycleStart: string;
  cycleEnd: string;
  incomeSource: 'plan_override' | 'active_income_sources';
  fixedCommitmentsSource: 'plan_override' | 'recurring_and_fixed_budgets';
  standardBudgetsModified: false;
}

interface ActiveBudgetRow {
  id: string;
  user_id: string;
  amount: number;
  category_id: string | null;
  is_shared?: boolean;
  expense_kind?: string;
}

interface RecurringRow {
  id: string;
  user_id: string;
  category_id: string | null;
  amount: number;
  type: string;
  frequency: string;
}

@Injectable()
export class TemporaryBudgetsService {
  constructor(
    private readonly temporaryBudgetsRepository: TemporaryBudgetsRepository,
    private readonly incomeSourcesRepository: IncomeSourcesRepository,
    private readonly transactionsRepository: TransactionsRepository,
    private readonly budgetsRepository: BudgetsRepository,
  ) {}

  private formatItem(
    item: TemporaryBudgetItemRecord,
  ): FormattedTemporaryBudgetItem {
    const minor = Number(item.planned_amount_minor);
    return {
      ...item,
      planned_amount_minor: minor,
      planned_amount: minor / 100,
    };
  }

  private formatPlan(
    plan: TemporaryBudgetPlanRecord,
    items: TemporaryBudgetItemRecord[],
  ): TemporaryBudgetPlanResponse {
    const safetyBufferMinor = Number(plan.safety_buffer_minor);
    const savingsContributionMinor = Number(plan.savings_contribution_minor);
    const expectedIncomeOverrideMinor =
      plan.expected_income_override_minor !== null &&
      plan.expected_income_override_minor !== undefined
        ? Number(plan.expected_income_override_minor)
        : null;
    const fixedCommitmentsOverrideMinor =
      plan.fixed_commitments_override_minor !== null &&
      plan.fixed_commitments_override_minor !== undefined
        ? Number(plan.fixed_commitments_override_minor)
        : null;

    return {
      ...plan,
      safety_buffer_minor: safetyBufferMinor,
      safety_buffer: safetyBufferMinor / 100,
      savings_contribution_minor: savingsContributionMinor,
      savings_contribution: savingsContributionMinor / 100,
      expected_income_override_minor: expectedIncomeOverrideMinor,
      expected_income_override:
        expectedIncomeOverrideMinor !== null
          ? expectedIncomeOverrideMinor / 100
          : null,
      fixed_commitments_override_minor: fixedCommitmentsOverrideMinor,
      fixed_commitments_override:
        fixedCommitmentsOverrideMinor !== null
          ? fixedCommitmentsOverrideMinor / 100
          : null,
      items: items.map((item) => this.formatItem(item)),
    };
  }

  private parseNonNegativeMinor(
    minorVal: unknown,
    decimalVal: unknown,
    fieldLabel: string,
    defaultZero = false,
  ): number | null {
    if (minorVal !== undefined) {
      if (minorVal === null) return null;
      const parsed = Number(minorVal);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new BadRequestException(
          `${fieldLabel}_minor must be a non-negative integer.`,
        );
      }
      return parsed;
    }

    if (decimalVal !== undefined) {
      if (decimalVal === null || decimalVal === '') return null;
      const parsed = Number(decimalVal);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new BadRequestException(
          `${fieldLabel} must be a non-negative number.`,
        );
      }
      return Math.round(parsed * 100);
    }

    return defaultZero ? 0 : null;
  }

  private parseIsoDate(value: unknown, fieldName: string): string {
    if (typeof value !== 'string' || !parseUtcDate(value.trim())) {
      throw new BadRequestException(
        `${fieldName} must be a valid YYYY-MM-DD date string.`,
      );
    }
    return value.trim();
  }

  private parseItems(
    rawItems: unknown,
  ): Omit<CreateTemporaryBudgetItemInsert, 'plan_id'>[] {
    if (!Array.isArray(rawItems)) {
      throw new BadRequestException('items must be an array.');
    }

    return rawItems.map((entry, idx) => {
      const item = entry as TemporaryBudgetItemPayload;
      const label = typeof item?.label === 'string' ? item.label.trim() : '';
      if (!label) {
        throw new BadRequestException(`items[${idx}].label is required.`);
      }

      const rawKind = item.item_kind ?? 'override_expense';
      if (
        typeof rawKind !== 'string' ||
        !VALID_TEMPORARY_BUDGET_ITEM_KINDS.has(rawKind)
      ) {
        throw new BadRequestException(
          `items[${idx}].item_kind must be override_expense, holiday_expense, or travel_fixed_bill.`,
        );
      }

      const amountMinor = this.parseNonNegativeMinor(
        item.planned_amount_minor,
        item.planned_amount,
        `items[${idx}].planned_amount`,
        false,
      );
      if (amountMinor === null) {
        throw new BadRequestException(
          `items[${idx}].planned_amount or planned_amount_minor is required.`,
        );
      }

      let plannedDate: string | null = null;
      if (
        item.planned_date !== undefined &&
        item.planned_date !== null &&
        item.planned_date !== ''
      ) {
        plannedDate = this.parseIsoDate(
          item.planned_date,
          `items[${idx}].planned_date`,
        );
      }

      const categoryId =
        typeof item.category_id === 'string' && item.category_id.trim()
          ? item.category_id.trim()
          : null;

      return {
        category_id: categoryId,
        label,
        item_kind: rawKind as TemporaryBudgetItemKind,
        planned_amount_minor: amountMinor,
        planned_date: plannedDate,
        replaces_standard_category: item.replaces_standard_category === true,
      };
    });
  }

  async getAll(): Promise<TemporaryBudgetPlanResponse[]> {
    const plans = await this.temporaryBudgetsRepository.getAllPlans();
    const items = await this.temporaryBudgetsRepository.getItemsByPlanIds(
      plans.map((p) => p.id),
    );

    const itemsByPlan = new Map<string, TemporaryBudgetItemRecord[]>();
    for (const item of items) {
      const list = itemsByPlan.get(item.plan_id) || [];
      list.push(item);
      itemsByPlan.set(item.plan_id, list);
    }

    return plans.map((plan) =>
      this.formatPlan(plan, itemsByPlan.get(plan.id) || []),
    );
  }

  async create(
    body: TemporaryBudgetPlanPayload,
    userId: string,
  ): Promise<TemporaryBudgetPlanResponse> {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      throw new BadRequestException('name is required.');
    }

    const cycleStart = this.parseIsoDate(body.cycle_start, 'cycle_start');
    const cycleEnd = this.parseIsoDate(body.cycle_end, 'cycle_end');
    if (cycleEnd < cycleStart) {
      throw new BadRequestException(
        'cycle_end must be on or after cycle_start.',
      );
    }

    const rawStatus = body.status ?? 'active';
    if (
      typeof rawStatus !== 'string' ||
      !VALID_TEMPORARY_BUDGET_STATUSES.has(rawStatus)
    ) {
      throw new BadRequestException(
        'Invalid status. Expected draft, active, or archived.',
      );
    }

    const safetyBufferMinor =
      this.parseNonNegativeMinor(
        body.safety_buffer_minor,
        body.safety_buffer,
        'safety_buffer',
        true,
      ) ?? 0;
    const savingsContributionMinor =
      this.parseNonNegativeMinor(
        body.savings_contribution_minor,
        body.savings_contribution,
        'savings_contribution',
        true,
      ) ?? 0;
    const expectedIncomeOverrideMinor = this.parseNonNegativeMinor(
      body.expected_income_override_minor,
      body.expected_income_override,
      'expected_income_override',
      false,
    );
    const fixedCommitmentsOverrideMinor = this.parseNonNegativeMinor(
      body.fixed_commitments_override_minor,
      body.fixed_commitments_override,
      'fixed_commitments_override',
      false,
    );

    const parsedItems =
      body.items !== undefined ? this.parseItems(body.items) : [];

    const createdPlan = await this.temporaryBudgetsRepository.createPlan({
      user_id: userId,
      name,
      cycle_start: cycleStart,
      cycle_end: cycleEnd,
      safety_buffer_minor: safetyBufferMinor,
      savings_contribution_minor: savingsContributionMinor,
      expected_income_override_minor: expectedIncomeOverrideMinor,
      fixed_commitments_override_minor: fixedCommitmentsOverrideMinor,
      is_shared: body.is_shared === true,
      status: rawStatus as TemporaryBudgetStatus,
    });

    let createdItems: TemporaryBudgetItemRecord[] = [];
    if (parsedItems.length > 0) {
      try {
        createdItems =
          await this.temporaryBudgetsRepository.replaceItemsForPlan(
            createdPlan.id,
            parsedItems,
          );
      } catch (err) {
        await this.temporaryBudgetsRepository
          .deletePlan(createdPlan.id)
          .catch(() => undefined);
        throw err;
      }
    }

    return this.formatPlan(createdPlan, createdItems);
  }

  async update(
    id: string,
    body: TemporaryBudgetPlanPayload,
  ): Promise<TemporaryBudgetPlanResponse> {
    const planId = typeof id === 'string' ? id.trim() : '';
    if (!planId) {
      throw new BadRequestException('Temporary budget plan id is required.');
    }

    const existing = await this.temporaryBudgetsRepository.findPlanById(planId);
    if (!existing) {
      throw new NotFoundException(
        'Temporary budget plan not found or permission denied.',
      );
    }

    const updates: Partial<Omit<CreateTemporaryBudgetPlanInsert, 'user_id'>> =
      {};

    if (body.name !== undefined) {
      const trimmed = typeof body.name === 'string' ? body.name.trim() : '';
      if (!trimmed) throw new BadRequestException('name cannot be empty.');
      updates.name = trimmed;
    }

    const effectiveStart =
      body.cycle_start !== undefined
        ? this.parseIsoDate(body.cycle_start, 'cycle_start')
        : existing.cycle_start;
    const effectiveEnd =
      body.cycle_end !== undefined
        ? this.parseIsoDate(body.cycle_end, 'cycle_end')
        : existing.cycle_end;
    if (effectiveEnd < effectiveStart) {
      throw new BadRequestException(
        'cycle_end must be on or after cycle_start.',
      );
    }
    if (body.cycle_start !== undefined) updates.cycle_start = effectiveStart;
    if (body.cycle_end !== undefined) updates.cycle_end = effectiveEnd;

    if (body.status !== undefined) {
      if (
        typeof body.status !== 'string' ||
        !VALID_TEMPORARY_BUDGET_STATUSES.has(body.status)
      ) {
        throw new BadRequestException(
          'Invalid status. Expected draft, active, or archived.',
        );
      }
      updates.status = body.status as TemporaryBudgetStatus;
    }

    if (
      body.safety_buffer_minor !== undefined ||
      body.safety_buffer !== undefined
    ) {
      updates.safety_buffer_minor =
        this.parseNonNegativeMinor(
          body.safety_buffer_minor,
          body.safety_buffer,
          'safety_buffer',
          true,
        ) ?? 0;
    }

    if (
      body.savings_contribution_minor !== undefined ||
      body.savings_contribution !== undefined
    ) {
      updates.savings_contribution_minor =
        this.parseNonNegativeMinor(
          body.savings_contribution_minor,
          body.savings_contribution,
          'savings_contribution',
          true,
        ) ?? 0;
    }

    if (
      body.expected_income_override_minor !== undefined ||
      body.expected_income_override !== undefined
    ) {
      updates.expected_income_override_minor = this.parseNonNegativeMinor(
        body.expected_income_override_minor,
        body.expected_income_override,
        'expected_income_override',
        false,
      );
    }

    if (
      body.fixed_commitments_override_minor !== undefined ||
      body.fixed_commitments_override !== undefined
    ) {
      updates.fixed_commitments_override_minor = this.parseNonNegativeMinor(
        body.fixed_commitments_override_minor,
        body.fixed_commitments_override,
        'fixed_commitments_override',
        false,
      );
    }

    if (body.is_shared !== undefined) {
      updates.is_shared = body.is_shared === true;
    }

    const parsedItems =
      body.items !== undefined ? this.parseItems(body.items) : null;

    const updatedPlan =
      Object.keys(updates).length > 0
        ? await this.temporaryBudgetsRepository.updatePlan(planId, updates)
        : existing;

    const items =
      parsedItems !== null
        ? await this.temporaryBudgetsRepository.replaceItemsForPlan(
            planId,
            parsedItems,
          )
        : await this.temporaryBudgetsRepository.getItemsByPlanIds([planId]);

    return this.formatPlan(updatedPlan, items);
  }

  async delete(id: string): Promise<{ success: boolean }> {
    const planId = typeof id === 'string' ? id.trim() : '';
    if (!planId) {
      throw new BadRequestException('Temporary budget plan id is required.');
    }
    return this.temporaryBudgetsRepository.deletePlan(planId);
  }

  async getAffordability(
    id: string,
    userId: string,
  ): Promise<TemporaryBudgetAffordabilityResponse> {
    const planId = typeof id === 'string' ? id.trim() : '';
    if (!planId) {
      throw new BadRequestException('Temporary budget plan id is required.');
    }

    const plan = await this.temporaryBudgetsRepository.findPlanById(planId);
    if (!plan) {
      throw new NotFoundException(
        'Temporary budget plan not found or permission denied.',
      );
    }

    const cycleStartDate = parseUtcDate(plan.cycle_start) ?? new Date();
    const planMonth = cycleStartDate.getUTCMonth() + 1;
    const planYear = cycleStartDate.getUTCFullYear();

    const [items, incomeSources, recurringRowsRaw, activeBudgetsRaw] =
      await Promise.all([
        this.temporaryBudgetsRepository.getItemsByPlanIds([plan.id]),
        plan.expected_income_override_minor === null
          ? this.incomeSourcesRepository.getAll(userId, plan.is_shared)
          : Promise.resolve([]),
        plan.fixed_commitments_override_minor === null
          ? this.transactionsRepository.fetchActiveRecurring()
          : Promise.resolve([]),
        this.budgetsRepository.fetchActiveBudgets(planMonth, planYear),
      ]);

    const activeBudgets = (activeBudgetsRaw as ActiveBudgetRow[]).filter(
      (b) => plan.is_shared || b.user_id === userId,
    );

    // 1. Expected Income (plan override vs active income sources)
    let expectedIncomeMinor: number;
    let incomeSource: 'plan_override' | 'active_income_sources';
    if (plan.expected_income_override_minor !== null) {
      expectedIncomeMinor = Number(plan.expected_income_override_minor);
      incomeSource = 'plan_override';
    } else {
      expectedIncomeMinor = incomeSources
        .filter((src) => src.is_active)
        .reduce(
          (sum, src) =>
            sum +
            normalizeRecurringToMonthlyMinor(
              Number(src.expected_amount_minor),
              src.frequency,
            ),
          0,
        );
      incomeSource = 'active_income_sources';
    }

    // 2. Fixed Commitments (plan override vs recurring bills + fixed budgets without double-counting)
    let baseFixedCommitmentsMinor: number;
    let fixedCommitmentsSource: 'plan_override' | 'recurring_and_fixed_budgets';
    if (plan.fixed_commitments_override_minor !== null) {
      baseFixedCommitmentsMinor = Number(plan.fixed_commitments_override_minor);
      fixedCommitmentsSource = 'plan_override';
    } else {
      const recurringExpenses = (recurringRowsRaw as RecurringRow[]).filter(
        (r) => r.type === 'expense',
      );
      const recurringCategoryIds = new Set(
        recurringExpenses
          .map((r) => r.category_id)
          .filter((cid): cid is string => Boolean(cid)),
      );

      const recurringMonthlyMinor = recurringExpenses.reduce(
        (sum, r) =>
          sum +
          normalizeRecurringToMonthlyMinor(
            Math.round(Number(r.amount || 0) * 100),
            r.frequency,
          ),
        0,
      );

      const nonOverlappingFixedBudgetsMinor = activeBudgets
        .filter(
          (b) =>
            b.expense_kind === 'fixed' &&
            (!b.category_id || !recurringCategoryIds.has(b.category_id)),
        )
        .reduce((sum, b) => sum + Math.round(Number(b.amount || 0) * 100), 0);

      baseFixedCommitmentsMinor =
        recurringMonthlyMinor + nonOverlappingFixedBudgetsMinor;
      fixedCommitmentsSource = 'recurring_and_fixed_budgets';
    }

    // 3. Standard variable budgets (only unreplaced categories count)
    const standardVariableBudgets: StandardVariableBudgetInput[] = activeBudgets
      .filter((b) => (b.expense_kind || 'variable') === 'variable')
      .map((b) => ({
        category_id: b.category_id,
        amount_minor: Math.round(Number(b.amount || 0) * 100),
      }));

    const affordability = calculateTemporaryBudgetAffordability({
      expectedIncomeMinor,
      baseFixedCommitmentsMinor,
      savingsContributionMinor: Number(plan.savings_contribution_minor || 0),
      safetyBufferMinor: Number(plan.safety_buffer_minor || 0),
      items: items.map((item) => ({
        id: item.id,
        category_id: item.category_id,
        label: item.label,
        item_kind: item.item_kind,
        planned_amount_minor: Number(item.planned_amount_minor),
        planned_date: item.planned_date,
        replaces_standard_category: item.replaces_standard_category,
      })),
      standardVariableBudgets,
    });

    return {
      planId: plan.id,
      planName: plan.name,
      cycleStart: plan.cycle_start,
      cycleEnd: plan.cycle_end,
      incomeSource,
      fixedCommitmentsSource,
      standardBudgetsModified: false,
      ...affordability,
    };
  }
}
