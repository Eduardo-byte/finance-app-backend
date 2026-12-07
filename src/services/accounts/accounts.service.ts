import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { AccountsMapper } from 'src/mappers/accounts/accounts.mapper';
import {
  AccountResponseDto,
  CreateAccountDto,
  UpdateAccountDto,
} from 'src/models/accounts.dto';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import {
  NON_SPENDABLE_ACCOUNT_PURPOSES,
  VALID_ACCOUNT_INSTITUTIONS,
  VALID_ACCOUNT_PURPOSES,
} from 'src/utils/accounts/account-eligibility.util';

@Injectable()
export class AccountsService {
  constructor(
    private readonly accountsRepository: AccountsRepository,
    @Optional()
    private readonly accountsMapper: AccountsMapper = new AccountsMapper(),
  ) {}

  private validateAndNormalizeAccountPayload(
    body: Record<string, unknown>,
  ): Record<string, unknown> {
    if (body.account_purpose !== undefined) {
      if (
        typeof body.account_purpose !== 'string' ||
        !VALID_ACCOUNT_PURPOSES.has(body.account_purpose)
      ) {
        throw new BadRequestException(
          'Invalid account_purpose. Expected spending, savings, emergency_fund, credit_card, or investment.',
        );
      }
    }

    if (body.credit_limit_minor !== undefined) {
      const limit = Number(body.credit_limit_minor);
      if (!Number.isInteger(limit) || limit < 0) {
        throw new BadRequestException(
          'credit_limit_minor must be a non-negative integer.',
        );
      }
    }

    if (body.overdraft_limit_minor !== undefined) {
      const limit = Number(body.overdraft_limit_minor);
      if (!Number.isInteger(limit) || limit < 0) {
        throw new BadRequestException(
          'overdraft_limit_minor must be a non-negative integer.',
        );
      }
    }

    if (body.institution !== undefined && body.institution !== null) {
      if (
        typeof body.institution !== 'string' ||
        !VALID_ACCOUNT_INSTITUTIONS.has(body.institution)
      ) {
        throw new BadRequestException(
          'Invalid institution. Expected hsbc, chase, revolut, lloyds, monzo, or other.',
        );
      }
    }

    // Auto-protect non-spending account purposes from Safe-to-Spend unless caller explicitly passed the flag
    if (
      typeof body.account_purpose === 'string' &&
      NON_SPENDABLE_ACCOUNT_PURPOSES.has(body.account_purpose) &&
      body.included_in_safe_to_spend === undefined
    ) {
      return {
        ...body,
        included_in_safe_to_spend: false,
      };
    }

    return body;
  }

  async getAll(): Promise<AccountResponseDto[]> {
    const rows = await this.accountsRepository.getAll();
    return this.accountsMapper.toListResponse(rows);
  }

  async create(
    body: CreateAccountDto | Record<string, unknown>,
    userId: string,
  ): Promise<AccountResponseDto> {
    const persistence = this.accountsMapper.toCreatePersistence(body);
    const payload = this.validateAndNormalizeAccountPayload(persistence);
    const created = await this.accountsRepository.create(payload, userId);
    return this.accountsMapper.toResponse(created);
  }

  async update(
    id: string,
    body: UpdateAccountDto | Record<string, unknown>,
    userId: string,
  ): Promise<AccountResponseDto> {
    const persistence = this.accountsMapper.toUpdatePersistence(body);
    const payload = this.validateAndNormalizeAccountPayload(persistence);
    const updated = await this.accountsRepository.update(id, payload, userId);
    return this.accountsMapper.toResponse(updated);
  }

  async delete(id: string, userId: string) {
    return this.accountsRepository.delete(id, userId);
  }
}
