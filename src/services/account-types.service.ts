import { Injectable } from '@nestjs/common';
import { AccountTypesRepository } from 'src/repositories/account-types.repository';

@Injectable()
export class AccountTypesService {
  constructor(
    private readonly accountTypesRepository: AccountTypesRepository,
  ) {}

  async getAll(): Promise<Record<string, unknown>[]> {
    return this.accountTypesRepository.getAll();
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.accountTypesRepository.create(body, userId);
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.accountTypesRepository.update(id, body, userId);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    return this.accountTypesRepository.delete(id, userId);
  }
}
