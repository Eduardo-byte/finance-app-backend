import { Injectable } from '@nestjs/common';
import { ExpenseNaturesRepository } from 'src/repositories/expense-natures.repository';

@Injectable()
export class ExpenseNaturesService {
  constructor(
    private readonly expenseNaturesRepository: ExpenseNaturesRepository,
  ) {}

  async getAll(): Promise<Record<string, unknown>[]> {
    return this.expenseNaturesRepository.getAll();
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.expenseNaturesRepository.create(body, userId);
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.expenseNaturesRepository.update(id, body, userId);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    return this.expenseNaturesRepository.delete(id, userId);
  }
}
