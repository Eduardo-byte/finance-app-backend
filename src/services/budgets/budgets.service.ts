import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { BudgetsMapper } from 'src/mappers/budgets/budgets.mapper';
import {
  BudgetResponseDto,
  CreateBudgetDto,
  UpdateBudgetDto,
} from 'src/models/budgets.dto';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';

const VALID_BUDGET_EXPENSE_KINDS = new Set(['fixed', 'variable']);

@Injectable()
export class BudgetsService {
  constructor(
    private readonly budgetsRepository: BudgetsRepository,
    @Optional()
    private readonly budgetsMapper: BudgetsMapper = new BudgetsMapper(),
  ) {}

  private validateBudgetFields(body: Record<string, unknown>): void {
    if (body.expense_kind !== undefined) {
      if (
        typeof body.expense_kind !== 'string' ||
        !VALID_BUDGET_EXPENSE_KINDS.has(body.expense_kind)
      ) {
        throw new BadRequestException(
          'Invalid expense_kind. Expected fixed or variable.',
        );
      }
    }

    if (body.is_shared !== undefined && typeof body.is_shared !== 'boolean') {
      throw new BadRequestException('is_shared must be a boolean.');
    }

    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        throw new BadRequestException('amount must be a non-negative number.');
      }
    }
  }

  async getAll(
    userId: string,
    options?: { month?: number; year?: number },
  ): Promise<BudgetResponseDto[]> {
    const rows = options
      ? await this.budgetsRepository.getAll(userId, options)
      : await this.budgetsRepository.getAll(userId);
    return this.budgetsMapper.toListResponse(rows);
  }

  async create(
    body: CreateBudgetDto | Record<string, unknown>,
    userId: string,
  ): Promise<BudgetResponseDto> {
    const persistence = this.budgetsMapper.toCreatePersistence(body);
    this.validateBudgetFields(persistence);
    try {
      const created = await this.budgetsRepository.create(persistence, userId);
      return this.budgetsMapper.toResponse(created);
    } catch (error: unknown) {
      const pgCode =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (pgCode === '23505') {
        throw new ConflictException(
          'You already have a budget for this category in that month. Edit the existing budget instead.',
        );
      }
      throw error;
    }
  }

  async update(
    budgetId: string,
    amountOrPatch: number | UpdateBudgetDto | Record<string, unknown>,
    userId: string,
  ): Promise<BudgetResponseDto> {
    if (typeof amountOrPatch === 'number') {
      if (!Number.isFinite(amountOrPatch) || amountOrPatch < 0) {
        throw new BadRequestException('amount must be a non-negative number.');
      }
      const updated = await this.budgetsRepository.update(
        budgetId,
        amountOrPatch,
        userId,
      );
      return this.budgetsMapper.toResponse(updated);
    }

    const persistence = this.budgetsMapper.toUpdatePersistence(amountOrPatch);
    this.validateBudgetFields(persistence);
    const updated = await this.budgetsRepository.update(
      budgetId,
      persistence,
      userId,
    );
    return this.budgetsMapper.toResponse(updated);
  }

  async delete(budgetId: string, userId: string) {
    return this.budgetsRepository.delete(budgetId, userId);
  }
}
