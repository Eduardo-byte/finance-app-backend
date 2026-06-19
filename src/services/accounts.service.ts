import { Injectable } from '@nestjs/common';
import { AccountsRepository } from 'src/repositories/accounts.repository';

@Injectable()
export class AccountsService {
  constructor(private readonly accountsRepository: AccountsRepository) {}

  async getAll(): Promise<Record<string, unknown>[]> {
    return this.accountsRepository.getAll();
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.accountsRepository.create(body, userId);
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.accountsRepository.update(id, body, userId);
  }

  async delete(id: string, userId: string) {
    return this.accountsRepository.delete(id, userId);
  }
}
