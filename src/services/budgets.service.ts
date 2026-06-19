import { Injectable } from '@nestjs/common';
import { BudgetsRepository } from 'src/repositories/budgets.repository';

@Injectable()
export class BudgetsService {
  constructor(private readonly budgetsRepository: BudgetsRepository) {}

  async getAll(userId: string): Promise<Record<string, unknown>[]> {
    return this.budgetsRepository.getAll(userId);
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.budgetsRepository.create(body, userId);
  }

  async update(
    budgetId: string,
    amount: number,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.budgetsRepository.update(budgetId, amount, userId);
  }

  async delete(budgetId: string, userId: string) {
    return this.budgetsRepository.delete(budgetId, userId);
  }
}
