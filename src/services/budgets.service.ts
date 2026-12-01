import { BadRequestException, Injectable } from '@nestjs/common';
import { BudgetsRepository } from 'src/repositories/budgets.repository';

const VALID_BUDGET_EXPENSE_KINDS = new Set(['fixed', 'variable']);

@Injectable()
export class BudgetsService {
  constructor(private readonly budgetsRepository: BudgetsRepository) {}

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
  ): Promise<Record<string, unknown>[]> {
    if (options) {
      return this.budgetsRepository.getAll(userId, options);
    }
    return this.budgetsRepository.getAll(userId);
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    this.validateBudgetFields(body);
    return this.budgetsRepository.create(body, userId);
  }

  async update(
    budgetId: string,
    amountOrPatch: number | Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    if (typeof amountOrPatch === 'number') {
      if (!Number.isFinite(amountOrPatch) || amountOrPatch < 0) {
        throw new BadRequestException('amount must be a non-negative number.');
      }
      return this.budgetsRepository.update(budgetId, amountOrPatch, userId);
    }

    this.validateBudgetFields(amountOrPatch);
    return this.budgetsRepository.update(budgetId, amountOrPatch, userId);
  }

  async delete(budgetId: string, userId: string) {
    return this.budgetsRepository.delete(budgetId, userId);
  }
}
