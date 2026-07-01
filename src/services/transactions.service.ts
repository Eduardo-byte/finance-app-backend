import { Injectable } from '@nestjs/common';
import { TransactionsRepository } from 'src/repositories/transactions.repository';

@Injectable()
export class TransactionsService {
  constructor(
    private readonly transactionsRepository: TransactionsRepository,
  ) {}

  async getAll(
    month?: string,
    year?: string,
  ): Promise<Record<string, unknown>[]> {
    return this.transactionsRepository.getAll({ month, year });
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.transactionsRepository.create(body, userId);
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.transactionsRepository.update(id, body, userId);
  }

  async delete(id: string, userId: string) {
    return this.transactionsRepository.delete(id, userId);
  }

  async getRecurring(userId: string): Promise<Record<string, unknown>[]> {
    return this.transactionsRepository.getRecurring(userId);
  }

  async createRecurring(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.transactionsRepository.createRecurring(body, userId);
  }

  async deleteRecurring(
    id: string,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.transactionsRepository.deleteRecurring(id, userId);
  }
}
