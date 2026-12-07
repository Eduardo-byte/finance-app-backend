import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { SavingsMapper } from 'src/mappers/savings/savings.mapper';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import {
  SavingGoalContributionRecord,
  SavingGoalRecord,
  SavingsRepository,
} from 'src/repositories/savings/savings.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import { calculateDebtPortfolioSummary } from 'src/utils/debts/debt-calculations.util';
import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from 'src/utils/common/payday-cycle.util';
import {
  calculateSavingsResilience,
  ResilienceAccountInput,
  ResilienceBudgetInput,
  ResilienceRecurringInput,
  SavingContributionReasonKind,
  SavingsResilienceResult,
  VALID_SAVING_CONTRIBUTION_REASONS,
  VALID_SAVING_GOAL_TYPES,
} from 'src/utils/savings/savings-resilience.util';

const VALID_VIEWS = new Set(['personal', 'household']);

export interface ContributeSavingInput {
  amount?: number;
  amount_minor?: number;
  from_account_id?: string | null;
  date?: string;
  note?: string | null;
}

export interface WithdrawSavingInput {
  amount?: number;
  amount_minor?: number;
  from_account_id?: string | null;
  to_account_id?: string | null;
  reason_kind?: string;
  date?: string;
  note?: string | null;
}

export interface SavingTransferActionResponse {
  goal: SavingGoalRecord;
  contribution: SavingGoalContributionRecord & { amount: number };
  transaction: Record<string, unknown> | null;
}

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

@Injectable()
export class SavingsService {
  constructor(
    private readonly savingsRepository: SavingsRepository,
    @Optional() private readonly accountsRepository?: AccountsRepository,
    @Optional()
    private readonly transactionsRepository?: TransactionsRepository,
    @Optional() private readonly transactionsService?: TransactionsService,
    @Optional() private readonly budgetsRepository?: BudgetsRepository,
    @Optional() private readonly debtsRepository?: DebtsRepository,
    @Optional()
    private readonly savingsMapper: SavingsMapper = new SavingsMapper(),
  ) {}

  private async normalizeAndValidateGoalPayload(
    body: Record<string, unknown>,
    isCreate: boolean,
  ): Promise<Record<string, unknown>> {
    const cleaned = this.savingsMapper.toGoalPersistence(body);

    if (cleaned.goal_type !== undefined) {
      if (
        typeof cleaned.goal_type !== 'string' ||
        !VALID_SAVING_GOAL_TYPES.has(cleaned.goal_type)
      ) {
        throw new BadRequestException('Invalid goal_type.');
      }
      if (isCreate && cleaned.is_protected === undefined) {
        cleaned.is_protected = cleaned.goal_type === 'emergency_fund';
      }
    }

    if (
      cleaned.is_protected !== undefined &&
      typeof cleaned.is_protected !== 'boolean'
    ) {
      throw new BadRequestException('is_protected must be a boolean.');
    }

    if (cleaned.priority !== undefined) {
      const parsedPriority = Number(cleaned.priority);
      if (
        !Number.isInteger(parsedPriority) ||
        parsedPriority < 1 ||
        parsedPriority > 5
      ) {
        throw new BadRequestException(
          'priority must be an integer between 1 and 5.',
        );
      }
      cleaned.priority = parsedPriority;
    }

    if (cleaned.monthly_contribution !== undefined) {
      const parsed = Number(cleaned.monthly_contribution);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new BadRequestException(
          'monthly_contribution must be a non-negative number.',
        );
      }
      cleaned.monthly_contribution_minor = Math.round(parsed * 100);
      delete cleaned.monthly_contribution;
    }

    if (cleaned.monthly_contribution_minor !== undefined) {
      const parsed = Number(cleaned.monthly_contribution_minor);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new BadRequestException(
          'monthly_contribution_minor must be a non-negative integer.',
        );
      }
      cleaned.monthly_contribution_minor = parsed;
    }

    if (cleaned.linked_account_id !== undefined) {
      if (
        cleaned.linked_account_id === null ||
        cleaned.linked_account_id === ''
      ) {
        cleaned.linked_account_id = null;
      } else if (typeof cleaned.linked_account_id === 'string') {
        const trimmed = cleaned.linked_account_id.trim();
        const account =
          await this.savingsRepository.findAccessibleAccount(trimmed);
        if (!account) {
          throw new NotFoundException(
            'Linked savings account not found or inaccessible.',
          );
        }
        cleaned.linked_account_id = trimmed;
      } else {
        throw new BadRequestException(
          'linked_account_id must be a string or null.',
        );
      }
    }

    return cleaned;
  }

  private parsePositiveMinor(
    amountMinor?: number,
    amountMajor?: number,
  ): number {
    if (amountMinor !== undefined) {
      const parsed = Number(amountMinor);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new BadRequestException(
          'amount_minor must be a positive integer.',
        );
      }
      return parsed;
    }
    if (amountMajor !== undefined) {
      const parsed = Number(amountMajor);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new BadRequestException('amount must be a positive number.');
      }
      const rounded = Math.round(parsed * 100);
      if (rounded <= 0) {
        throw new BadRequestException('amount must be at least £0.01.');
      }
      return rounded;
    }
    throw new BadRequestException('A positive amount is required.');
  }

  async getAll(): Promise<SavingGoalRecord[]> {
    const rows = await this.savingsRepository.getAll();
    return this.savingsMapper.toGoalListResponse(rows);
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<SavingGoalRecord> {
    const payload = await this.normalizeAndValidateGoalPayload(body, true);
    const created = await this.savingsRepository.create(payload, userId);
    return this.savingsMapper.toGoalResponse(created);
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<SavingGoalRecord> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Saving goal id is required.');
    }
    const payload = await this.normalizeAndValidateGoalPayload(body, false);
    const updated = await this.savingsRepository.update(id, payload, userId);
    return this.savingsMapper.toGoalResponse(updated);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Saving goal id is required.');
    }
    return this.savingsRepository.delete(id, userId);
  }

  async getContributions(
    goalId: string,
  ): Promise<Array<SavingGoalContributionRecord & { amount: number }>> {
    if (!goalId || !goalId.trim()) {
      throw new BadRequestException('Saving goal id is required.');
    }
    const goal = await this.savingsRepository.findById(goalId);
    if (!goal) {
      throw new NotFoundException(
        'Saving goal not found or permission denied.',
      );
    }
    const rows = await this.savingsRepository.getContributionsForGoal(goalId);
    return this.savingsMapper.toContributionListResponse(rows);
  }

  /**
   * Contributes to a savings goal. Any bank movement is recorded strictly as a
   * posted internal `transfer` transaction — never an expense or income (PRD 7.1).
   */
  async contribute(
    goalId: string,
    body: ContributeSavingInput,
    userId: string,
    now: Date = new Date(),
  ): Promise<SavingTransferActionResponse> {
    if (!goalId || !goalId.trim()) {
      throw new BadRequestException('Saving goal id is required.');
    }

    const goal = await this.savingsRepository.findById(goalId);
    if (!goal) {
      throw new NotFoundException(
        'Saving goal not found or permission denied.',
      );
    }

    const amountMinor = this.parsePositiveMinor(body.amount_minor, body.amount);
    const txDate =
      typeof body.date === 'string' && body.date.trim()
        ? body.date.trim()
        : formatUtcDate(now);
    if (!parseUtcDate(txDate)) {
      throw new BadRequestException('Invalid date. Expected YYYY-MM-DD.');
    }

    const fromAccountId =
      typeof body.from_account_id === 'string' && body.from_account_id.trim()
        ? body.from_account_id.trim()
        : null;

    let createdTx: Record<string, unknown> | null = null;
    if (fromAccountId && this.transactionsService) {
      const destAccountId =
        goal.linked_account_id && goal.linked_account_id !== fromAccountId
          ? goal.linked_account_id
          : null;

      createdTx = await this.transactionsService.create(
        {
          account_id: fromAccountId,
          ...(destAccountId ? { transfer_to_account_id: destAccountId } : {}),
          amount: toMajor(amountMinor),
          type: 'transfer',
          status: 'posted',
          date: txDate,
          note:
            typeof body.note === 'string' && body.note.trim()
              ? body.note.trim()
              : `Savings contribution: ${goal.name}`,
          scope: goal.is_shared ? 'shared' : 'private',
          responsibility_type: 'personal',
        },
        userId,
      );
    }

    const createdTxId = createdTx ? String(createdTx.id) : null;
    let contribution: SavingGoalContributionRecord;
    try {
      contribution = await this.savingsRepository.createContribution({
        goal_id: goal.id,
        user_id: userId,
        account_id: fromAccountId ?? goal.linked_account_id ?? null,
        transaction_id: createdTxId,
        amount_minor: amountMinor,
        reason_kind: 'goal_transfer',
        note:
          typeof body.note === 'string'
            ? body.note.trim() || null
            : (body.note ?? null),
      });
    } catch (err) {
      if (createdTxId && this.transactionsRepository) {
        await this.transactionsRepository
          .delete(createdTxId, userId)
          .catch(() => undefined);
      }
      throw err;
    }

    const currentMinor = Math.max(
      0,
      Math.round(Number(goal.current_amount || 0) * 100),
    );
    const nextMinor = currentMinor + amountMinor;

    let updatedGoal: SavingGoalRecord;
    try {
      updatedGoal = await this.savingsRepository.update(
        goal.id,
        { current_amount: toMajor(nextMinor) },
        userId,
      );
    } catch (err) {
      await this.savingsRepository
        .deleteContribution(contribution.id, userId)
        .catch(() => undefined);
      if (createdTxId && this.transactionsRepository) {
        await this.transactionsRepository
          .delete(createdTxId, userId)
          .catch(() => undefined);
      }
      throw err;
    }

    return {
      goal: this.savingsMapper.toGoalResponse(updatedGoal),
      contribution: this.savingsMapper.toContributionResponse(contribution),
      transaction: createdTx,
    };
  }

  /**
   * Withdraws from a savings goal. Any bank movement is recorded strictly as a
   * posted internal `transfer` transaction — never fake income (PRD Section 8).
   */
  async withdraw(
    goalId: string,
    body: WithdrawSavingInput,
    userId: string,
    now: Date = new Date(),
  ): Promise<SavingTransferActionResponse> {
    if (!goalId || !goalId.trim()) {
      throw new BadRequestException('Saving goal id is required.');
    }

    const goal = await this.savingsRepository.findById(goalId);
    if (!goal) {
      throw new NotFoundException(
        'Saving goal not found or permission denied.',
      );
    }

    const amountMinor = this.parsePositiveMinor(body.amount_minor, body.amount);
    const currentMinor = Math.max(
      0,
      Math.round(Number(goal.current_amount || 0) * 100),
    );
    if (amountMinor > currentMinor) {
      throw new BadRequestException(
        'Withdrawal amount exceeds current savings goal balance.',
      );
    }

    const defaultReason: SavingContributionReasonKind =
      goal.is_protected === true || goal.goal_type === 'emergency_fund'
        ? 'emergency_use'
        : 'goal_transfer';
    const reasonKind: SavingContributionReasonKind =
      body.reason_kind !== undefined
        ? VALID_SAVING_CONTRIBUTION_REASONS.has(body.reason_kind)
          ? (body.reason_kind as SavingContributionReasonKind)
          : (() => {
              throw new BadRequestException(
                'Invalid reason_kind. Expected goal_transfer, emergency_use, or ordinary_spending_cover.',
              );
            })()
        : defaultReason;

    const txDate =
      typeof body.date === 'string' && body.date.trim()
        ? body.date.trim()
        : formatUtcDate(now);
    if (!parseUtcDate(txDate)) {
      throw new BadRequestException('Invalid date. Expected YYYY-MM-DD.');
    }

    const sourceAccountId =
      (typeof body.from_account_id === 'string' &&
        body.from_account_id.trim()) ||
      goal.linked_account_id ||
      null;
    const toAccountId =
      typeof body.to_account_id === 'string' && body.to_account_id.trim()
        ? body.to_account_id.trim()
        : null;

    let createdTx: Record<string, unknown> | null = null;
    if (sourceAccountId && this.transactionsService) {
      const destAccountId =
        toAccountId && toAccountId !== sourceAccountId ? toAccountId : null;

      createdTx = await this.transactionsService.create(
        {
          account_id: sourceAccountId,
          ...(destAccountId ? { transfer_to_account_id: destAccountId } : {}),
          amount: toMajor(amountMinor),
          type: 'transfer',
          status: 'posted',
          date: txDate,
          note:
            typeof body.note === 'string' && body.note.trim()
              ? body.note.trim()
              : `Savings withdrawal: ${goal.name}`,
          scope: goal.is_shared ? 'shared' : 'private',
          responsibility_type: 'personal',
        },
        userId,
      );
    }

    const createdTxId = createdTx ? String(createdTx.id) : null;
    let contribution: SavingGoalContributionRecord;
    try {
      contribution = await this.savingsRepository.createContribution({
        goal_id: goal.id,
        user_id: userId,
        account_id: toAccountId ?? sourceAccountId ?? null,
        transaction_id: createdTxId,
        amount_minor: -amountMinor,
        reason_kind: reasonKind,
        note:
          typeof body.note === 'string'
            ? body.note.trim() || null
            : (body.note ?? null),
      });
    } catch (err) {
      if (createdTxId && this.transactionsRepository) {
        await this.transactionsRepository
          .delete(createdTxId, userId)
          .catch(() => undefined);
      }
      throw err;
    }

    const nextMinor = Math.max(0, currentMinor - amountMinor);
    let updatedGoal: SavingGoalRecord;
    try {
      updatedGoal = await this.savingsRepository.update(
        goal.id,
        { current_amount: toMajor(nextMinor) },
        userId,
      );
    } catch (err) {
      await this.savingsRepository
        .deleteContribution(contribution.id, userId)
        .catch(() => undefined);
      if (createdTxId && this.transactionsRepository) {
        await this.transactionsRepository
          .delete(createdTxId, userId)
          .catch(() => undefined);
      }
      throw err;
    }

    return {
      goal: this.savingsMapper.toGoalResponse(updatedGoal),
      contribution: this.savingsMapper.toContributionResponse(contribution),
      transaction: createdTx,
    };
  }

  /**
   * Computes Emergency Fund Coverage (months), Protected vs Allocated vs Unallocated
   * savings, planned vs actual net monthly savings, and repeated 90-day withdrawal detection.
   */
  async getResilience(
    userId: string,
    viewRaw = 'personal',
    now: Date = new Date(),
  ): Promise<SavingsResilienceResult> {
    const view = (viewRaw || 'personal').toLowerCase();
    if (!VALID_VIEWS.has(view)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    const viewMode = view as 'personal' | 'household';

    const todayDate = formatUtcDate(now);
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth() + 1;
    const lookbackIso = `${formatUtcDate(addUtcDays(parseUtcDate(todayDate)!, -95))}T00:00:00.000Z`;

    const [
      goals,
      contributions,
      accountsRaw,
      recurringRaw,
      budgetsRaw,
      debtsRaw,
    ] = await Promise.all([
      this.savingsRepository.getAll(),
      this.savingsRepository.getContributionsSince(lookbackIso),
      this.accountsRepository
        ? this.accountsRepository.fetchAccountsWithBalances()
        : Promise.resolve([]),
      this.transactionsRepository
        ? this.transactionsRepository.fetchActiveRecurring()
        : Promise.resolve([]),
      this.budgetsRepository
        ? this.budgetsRepository.fetchActiveBudgets(currentMonth, currentYear)
        : Promise.resolve([]),
      this.debtsRepository
        ? this.debtsRepository.getAll(userId, viewMode === 'household')
        : Promise.resolve([]),
    ]);

    const accounts = accountsRaw as unknown as ResilienceAccountInput[];
    const memberships =
      this.accountsRepository && accounts.length > 0
        ? await this.accountsRepository.fetchAccountMemberships(
            accounts.map((a) => a.id),
          )
        : [];

    const budgets: ResilienceBudgetInput[] = (
      budgetsRaw as Array<{
        id?: string;
        user_id?: string;
        category_id?: string | null;
        amount: number;
        expense_kind?: string | null;
        categories?: { name?: string } | { name?: string }[] | null;
      }>
    ).map((b) => {
      const catRel = b.categories;
      const categoryName = Array.isArray(catRel)
        ? (catRel[0]?.name ?? null)
        : (catRel?.name ?? null);
      return {
        id: b.id,
        user_id: b.user_id,
        category_id: b.category_id,
        category_name: categoryName,
        amount: b.amount,
        expense_kind: b.expense_kind,
      };
    });

    const debtSummary = calculateDebtPortfolioSummary(
      debtsRaw,
      viewMode,
      userId,
      todayDate,
    );

    const recurringBills =
      recurringRaw as unknown as ResilienceRecurringInput[];

    return calculateSavingsResilience({
      viewMode,
      currentUserId: userId,
      todayDate,
      goals,
      contributions,
      accounts,
      memberships,
      recurringBills,
      budgets,
      monthlyDebtCommitmentsMinor: debtSummary.monthlyDebtCommitmentsMinor,
    });
  }
}
