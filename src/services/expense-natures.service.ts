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
}
