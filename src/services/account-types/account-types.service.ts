import { Injectable, Optional } from '@nestjs/common';
import { AccountTypesMapper } from 'src/mappers/account-types/account-types.mapper';
import {
  AccountTypeResponseDto,
  CreateAccountTypeDto,
  UpdateAccountTypeDto,
} from 'src/models/account-types.dto';
import { AccountTypesRepository } from 'src/repositories/account-types/account-types.repository';

@Injectable()
export class AccountTypesService {
  constructor(
    private readonly accountTypesRepository: AccountTypesRepository,
    @Optional()
    private readonly accountTypesMapper: AccountTypesMapper = new AccountTypesMapper(),
  ) {}

  async getAll(): Promise<AccountTypeResponseDto[]> {
    const rows = await this.accountTypesRepository.getAll();
    return this.accountTypesMapper.toListResponse(rows);
  }

  async create(
    body: CreateAccountTypeDto | Record<string, unknown>,
    userId: string,
  ): Promise<AccountTypeResponseDto> {
    const payload = this.accountTypesMapper.toCreatePersistence(body);
    const created = await this.accountTypesRepository.create(payload, userId);
    return this.accountTypesMapper.toResponse(created);
  }

  async update(
    id: string,
    body: UpdateAccountTypeDto | Record<string, unknown>,
    userId: string,
  ): Promise<AccountTypeResponseDto> {
    const payload = this.accountTypesMapper.toUpdatePersistence(body);
    const updated = await this.accountTypesRepository.update(
      id,
      payload,
      userId,
    );
    return this.accountTypesMapper.toResponse(updated);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    return this.accountTypesRepository.delete(id, userId);
  }
}
