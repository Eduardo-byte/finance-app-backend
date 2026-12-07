import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { SettlementsMapper } from 'src/mappers/settlements/settlements.mapper';
import {
  SettlementRecord,
  SettlementsRepository,
} from 'src/repositories/settlements/settlements.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { toPositiveMinorUnits } from 'src/utils/transactions/transaction-splits.util';

export interface CreateSettlementInput {
  from_user_id?: unknown;
  to_user_id?: unknown;
  from_account_id?: unknown;
  to_account_id?: unknown;
  amount?: unknown;
  amount_minor?: unknown;
  settled_at?: unknown;
  note?: unknown;
}

export interface SettlementResponse extends SettlementRecord {
  amount: number;
}

@Injectable()
export class SettlementsService {
  constructor(
    private readonly settlementsRepository: SettlementsRepository,
    private readonly userRepository: UserRepository,
    @Optional()
    private readonly settlementsMapper: SettlementsMapper = new SettlementsMapper(),
  ) {}

  private formatSettlement(record: SettlementRecord): SettlementResponse {
    return this.settlementsMapper.toResponse(record);
  }

  private resolveAmountMinor(body: CreateSettlementInput): number {
    if (body.amount_minor !== undefined && body.amount_minor !== null) {
      const parsedMinor =
        typeof body.amount_minor === 'number'
          ? body.amount_minor
          : typeof body.amount_minor === 'string' && body.amount_minor.trim()
            ? Number(body.amount_minor)
            : Number.NaN;

      if (!Number.isInteger(parsedMinor) || parsedMinor <= 0) {
        throw new BadRequestException(
          'amount_minor must be a positive integer.',
        );
      }
      return parsedMinor;
    }

    if (body.amount !== undefined && body.amount !== null) {
      return toPositiveMinorUnits(body.amount);
    }

    throw new BadRequestException('Either amount or amount_minor is required.');
  }

  private normalizeOptionalString(
    value: unknown,
    fieldName: string,
  ): string | null {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') {
      throw new BadRequestException(`${fieldName} must be a string or null.`);
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  async getAll(): Promise<SettlementResponse[]> {
    const records = await this.settlementsRepository.getAll();
    return records.map((record) => this.formatSettlement(record));
  }

  async create(
    body: CreateSettlementInput,
    currentUserId: string,
  ): Promise<SettlementResponse> {
    const householdId =
      await this.userRepository.fetchHouseholdId(currentUserId);
    const members = householdId
      ? await this.userRepository.fetchHouseholdMembers(householdId)
      : [currentUserId];
    const partnerId =
      members.find((memberId) => memberId !== currentUserId) ?? null;

    if (!partnerId) {
      throw new BadRequestException(
        'Cannot record a settlement without a linked household partner.',
      );
    }

    const explicitFromUserId = this.normalizeOptionalString(
      body.from_user_id,
      'from_user_id',
    );
    const explicitToUserId = this.normalizeOptionalString(
      body.to_user_id,
      'to_user_id',
    );

    const fromUserId =
      explicitFromUserId ??
      (explicitToUserId === currentUserId ? partnerId : currentUserId);
    const toUserId =
      explicitToUserId ??
      (fromUserId === currentUserId ? partnerId : currentUserId);

    if (fromUserId === toUserId) {
      throw new BadRequestException(
        'from_user_id and to_user_id must be different household members.',
      );
    }

    const memberSet = new Set(members);
    if (!memberSet.has(fromUserId) || !memberSet.has(toUserId)) {
      throw new BadRequestException(
        'Settlement participants must belong to your household.',
      );
    }

    if (fromUserId !== currentUserId && toUserId !== currentUserId) {
      throw new BadRequestException(
        'You must be either the sender or recipient of the settlement.',
      );
    }

    const amountMinor = this.resolveAmountMinor(body);
    const fromAccountId = this.normalizeOptionalString(
      body.from_account_id,
      'from_account_id',
    );
    const toAccountId = this.normalizeOptionalString(
      body.to_account_id,
      'to_account_id',
    );
    const note = this.normalizeOptionalString(body.note, 'note');
    const settledAt = this.normalizeOptionalString(
      body.settled_at,
      'settled_at',
    );

    if (settledAt !== null && Number.isNaN(Date.parse(settledAt))) {
      throw new BadRequestException(
        'settled_at must be a valid ISO date/time string.',
      );
    }

    if (fromAccountId && toAccountId && fromAccountId === toAccountId) {
      throw new BadRequestException(
        'from_account_id and to_account_id must be different accounts.',
      );
    }

    if (fromAccountId) {
      const fromAccount =
        await this.settlementsRepository.findAuthorizedAccountForUser(
          fromAccountId,
          fromUserId,
        );
      if (!fromAccount) {
        throw new NotFoundException(
          'Source account not found or does not belong to the payer.',
        );
      }
    }

    if (toAccountId) {
      const toAccount =
        await this.settlementsRepository.findAuthorizedAccountForUser(
          toAccountId,
          toUserId,
        );
      if (!toAccount) {
        throw new NotFoundException(
          'Destination account not found or does not belong to the recipient.',
        );
      }
    }

    const created = await this.settlementsRepository.create({
      from_user_id: fromUserId,
      to_user_id: toUserId,
      from_account_id: fromAccountId,
      to_account_id: toAccountId,
      amount_minor: amountMinor,
      ...(settledAt ? { settled_at: settledAt } : {}),
      created_by_id: currentUserId,
      note,
    });

    let debitedFrom = false;
    try {
      if (fromAccountId) {
        await this.settlementsRepository.adjustAccountBalanceMinor(
          fromAccountId,
          -amountMinor,
        );
        debitedFrom = true;
      }

      if (toAccountId) {
        await this.settlementsRepository.adjustAccountBalanceMinor(
          toAccountId,
          amountMinor,
        );
      }
    } catch (err) {
      // Roll back applied balance changes and settlement row on transfer error
      if (debitedFrom && fromAccountId) {
        await this.settlementsRepository
          .adjustAccountBalanceMinor(fromAccountId, amountMinor)
          .catch(() => undefined);
      }
      await this.settlementsRepository
        .delete(created.id)
        .catch(() => undefined);
      throw err;
    }

    return this.formatSettlement(created);
  }

  async delete(id: string): Promise<{ success: boolean }> {
    const settlementId = typeof id === 'string' ? id.trim() : '';
    if (!settlementId) {
      throw new BadRequestException('Settlement id is required.');
    }

    const existing = await this.settlementsRepository.findById(settlementId);
    if (!existing) {
      throw new NotFoundException('Settlement not found or permission denied.');
    }

    await this.settlementsRepository.delete(settlementId);

    const amountMinor = Number(existing.amount_minor);
    if (existing.from_account_id) {
      await this.settlementsRepository.adjustAccountBalanceMinor(
        existing.from_account_id,
        amountMinor,
      );
    }

    if (existing.to_account_id) {
      await this.settlementsRepository.adjustAccountBalanceMinor(
        existing.to_account_id,
        -amountMinor,
      );
    }

    return { success: true };
  }
}
