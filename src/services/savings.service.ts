import { Injectable } from '@nestjs/common';
import { SavingsRepository } from 'src/repositories/savings.repository';

@Injectable()
export class SavingsService {
  constructor(private readonly savingsRepository: SavingsRepository) {}

  async getAll(): Promise<Record<string, unknown>[]> {
    return this.savingsRepository.getAll();
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.savingsRepository.create(body, userId);
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.savingsRepository.update(id, body, userId);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    return this.savingsRepository.delete(id, userId);
  }
}
