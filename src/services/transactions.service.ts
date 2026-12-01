import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { UserRepository } from 'src/repositories/user.repository';
import {
  AllocationInput,
  AllocationMinorRow,
  computeTransactionAllocations,
  resolvePaidById,
  scaleExistingAllocations,
  toPositiveMinorUnits,
} from 'src/utils/transaction-splits.util';

const VALID_RESPONSIBILITY_TYPES = new Set([
  'personal',
  'agreed_responsibility',
  'reimbursable_split',
]);

const VALID_TRANSACTION_STATUSES = new Set(['pending', 'posted']);

@Injectable()
export class TransactionsService {
  constructor(
    private readonly transactionsRepository: TransactionsRepository,
    private readonly userRepository: UserRepository,
  ) {}

  private validateTransactionMetadata(body: Record<string, unknown>): void {
    if (body.responsibility_type !== undefined) {
      if (
        typeof body.responsibility_type !== 'string' ||
        !VALID_RESPONSIBILITY_TYPES.has(body.responsibility_type)
      ) {
        throw new BadRequestException(
          'Invalid responsibility_type. Expected personal, agreed_responsibility, or reimbursable_split.',
        );
      }
    }

    if (body.status !== undefined) {
      if (
        typeof body.status !== 'string' ||
        !VALID_TRANSACTION_STATUSES.has(body.status)
      ) {
        throw new BadRequestException(
          'Invalid status. Expected pending or posted.',
        );
      }
    }
  }

  private normalizeOptionalAccountId(value: unknown): string | null {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') {
      throw new BadRequestException(
        'transfer_to_account_id must be a valid account id string or null.',
      );
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private async validateTransferDestination(params: {
    txType: string;
    sourceAccountId: string;
    transferToAccountId: string | null;
    shouldCheckAccess: boolean;
  }): Promise<void> {
    const { txType, sourceAccountId, transferToAccountId, shouldCheckAccess } =
      params;

    if (txType !== 'transfer') {
      if (transferToAccountId !== null) {
        throw new BadRequestException(
          'transfer_to_account_id is only allowed for transfer transactions.',
        );
      }
      return;
    }

    if (transferToAccountId === null) return;

    if (transferToAccountId === sourceAccountId) {
      throw new BadRequestException('Cannot transfer to the same account.');
    }

    if (shouldCheckAccess) {
      const destAccount =
        await this.transactionsRepository.findAccountSummaryById(
          transferToAccountId,
        );
      if (!destAccount) {
        throw new NotFoundException(
          'Destination account not found or inaccessible.',
        );
      }
    }
  }

  private async resolvePartnerId(userId: string): Promise<string | null> {
    const householdId = await this.userRepository.fetchHouseholdId(userId);
    if (!householdId) return null;
    const members =
      await this.userRepository.fetchHouseholdMembers(householdId);
    return members.find((memberId) => memberId !== userId) ?? null;
  }

  private stripNonColumnFields(
    body: Record<string, unknown>,
    stripOwnershipFields = false,
  ): Record<string, unknown> {
    const cleaned: Record<string, unknown> = { ...body };
    delete cleaned.allocation_mode;
    delete cleaned.allocations;
    delete cleaned.id;
    if (stripOwnershipFields) {
      delete cleaned.user_id;
      delete cleaned.created_by_id;
    }
    return cleaned;
  }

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
    this.validateTransactionMetadata(body);

    const accountId =
      typeof body.account_id === 'string' ? body.account_id.trim() : '';
    if (!accountId) {
      throw new BadRequestException('account_id is required.');
    }

    const account =
      await this.transactionsRepository.findAccountSummaryById(accountId);
    if (!account) {
      throw new NotFoundException('Account not found or inaccessible.');
    }

    const amountMinor = toPositiveMinorUnits(body.amount);
    const txType =
      typeof body.type === 'string' && body.type.trim()
        ? body.type.trim()
        : 'expense';

    const hasExplicitTransferDest = 'transfer_to_account_id' in body;
    const normalizedTransferToId = this.normalizeOptionalAccountId(
      body.transfer_to_account_id,
    );
    await this.validateTransferDestination({
      txType,
      sourceAccountId: accountId,
      transferToAccountId: normalizedTransferToId,
      shouldCheckAccess: normalizedTransferToId !== null,
    });

    const scope = typeof body.scope === 'string' ? body.scope : undefined;
    const isHidden = body.is_hidden === true;
    const partnerId = await this.resolvePartnerId(userId);

    const paidById = resolvePaidById({
      hasExplicitPaidById: 'paid_by_id' in body,
      explicitPaidById: body.paid_by_id as string | null | undefined,
      accountIsJoint: account.is_joint === true,
      accountOwnerId: account.user_id,
      currentUserId: userId,
      partnerId,
    });

    const allocations = computeTransactionAllocations({
      amountMinor,
      type: txType,
      scope,
      isHidden,
      allocationMode:
        typeof body.allocation_mode === 'string'
          ? body.allocation_mode
          : undefined,
      customAllocations: Array.isArray(body.allocations)
        ? (body.allocations as AllocationInput[])
        : undefined,
      accountIsJoint: account.is_joint === true,
      paidById,
      currentUserId: userId,
      partnerId,
    });

    const dbPayload: Record<string, unknown> = {
      ...this.stripNonColumnFields(body),
      account_id: accountId,
      type: txType,
      paid_by_id: paidById,
      created_by_id: userId,
    };
    if (hasExplicitTransferDest) {
      dbPayload.transfer_to_account_id = normalizedTransferToId;
    }
    if (
      body.responsibility_type === undefined &&
      (txType === 'expense' || txType === 'refund') &&
      paidById !== null &&
      allocations.some(
        (allocation) =>
          allocation.user_id !== paidById && allocation.amount_minor > 0,
      )
    ) {
      dbPayload.responsibility_type = 'reimbursable_split';
    }

    const createdTx = await this.transactionsRepository.create(
      dbPayload,
      userId,
    );
    const createdId = String(createdTx.id);

    if (allocations.length > 0) {
      try {
        await this.transactionsRepository.replaceTransactionAllocations(
          createdId,
          allocations,
        );
      } catch (err) {
        // Roll back the inserted transaction so no unallocated expense/refund is left behind
        await this.transactionsRepository
          .delete(createdId, userId)
          .catch(() => undefined);
        throw err;
      }
    }

    return {
      ...createdTx,
      allocations,
    };
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    this.validateTransactionMetadata(body);

    const existing = await this.transactionsRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Transaction not found or permission denied');
    }

    const hasAllocationUpdate =
      body.allocation_mode !== undefined || body.allocations !== undefined;
    const hasAmountChange = body.amount !== undefined;
    const hasTypeChange =
      body.type !== undefined && body.type !== existing.type;
    const hasAccountChange =
      body.account_id !== undefined && body.account_id !== existing.account_id;
    const hasScopeChange =
      body.scope !== undefined || body.is_hidden !== undefined;
    const hasExplicitPaidById = 'paid_by_id' in body;
    const hasTransferDestChange = 'transfer_to_account_id' in body;

    const dbUpdatePayload = this.stripNonColumnFields(body, true);

    const targetAccountId =
      typeof body.account_id === 'string' && body.account_id.trim()
        ? body.account_id.trim()
        : existing.account_id;
    const effectiveType =
      typeof body.type === 'string' && body.type.trim()
        ? body.type.trim()
        : existing.type;

    if (hasTransferDestChange || hasTypeChange || hasAccountChange) {
      const normalizedExplicitDest = hasTransferDestChange
        ? this.normalizeOptionalAccountId(body.transfer_to_account_id)
        : null;

      if (effectiveType !== 'transfer') {
        if (normalizedExplicitDest !== null) {
          throw new BadRequestException(
            'transfer_to_account_id is only allowed for transfer transactions.',
          );
        }
        if (existing.transfer_to_account_id || hasTransferDestChange) {
          dbUpdatePayload.transfer_to_account_id = null;
        }
      } else {
        const effectiveTransferDest = hasTransferDestChange
          ? normalizedExplicitDest
          : (existing.transfer_to_account_id ?? null);

        await this.validateTransferDestination({
          txType: effectiveType,
          sourceAccountId: targetAccountId,
          transferToAccountId: effectiveTransferDest,
          shouldCheckAccess: hasTransferDestChange || hasTypeChange,
        });

        if (hasTransferDestChange) {
          dbUpdatePayload.transfer_to_account_id = effectiveTransferDest;
        }
      }
    }

    const needsAllocationOrPayerSync =
      hasAllocationUpdate ||
      hasAmountChange ||
      hasTypeChange ||
      hasAccountChange ||
      hasScopeChange ||
      hasExplicitPaidById;

    if (!needsAllocationOrPayerSync) {
      return this.transactionsRepository.update(id, dbUpdatePayload, userId);
    }

    const account =
      await this.transactionsRepository.findAccountSummaryById(targetAccountId);
    if (!account) {
      throw new NotFoundException('Account not found or inaccessible.');
    }

    const partnerId = await this.resolvePartnerId(userId);
    const effectiveAmountMinor = hasAmountChange
      ? toPositiveMinorUnits(body.amount)
      : Number(
          existing.amount_minor ?? Math.round(Number(existing.amount) * 100),
        );
    const effectiveScope =
      typeof body.scope === 'string' ? body.scope : existing.scope;
    const effectiveIsHidden =
      body.is_hidden !== undefined
        ? body.is_hidden === true
        : existing.is_hidden === true;

    let effectivePaidById: string | null = existing.paid_by_id ?? null;
    if (hasExplicitPaidById || hasAccountChange) {
      effectivePaidById = resolvePaidById({
        hasExplicitPaidById,
        explicitPaidById: body.paid_by_id as string | null | undefined,
        accountIsJoint: account.is_joint === true,
        accountOwnerId: account.user_id,
        currentUserId: userId,
        partnerId,
      });
      dbUpdatePayload.paid_by_id = effectivePaidById;
    }

    const isPrivate = effectiveScope === 'private' || effectiveIsHidden;
    let nextAllocations: AllocationMinorRow[] | null = null;

    if (effectiveType !== 'expense' && effectiveType !== 'refund') {
      nextAllocations = [];
    } else if (hasAllocationUpdate || hasTypeChange || isPrivate) {
      nextAllocations = computeTransactionAllocations({
        amountMinor: effectiveAmountMinor,
        type: effectiveType,
        scope: effectiveScope,
        isHidden: effectiveIsHidden,
        allocationMode:
          typeof body.allocation_mode === 'string'
            ? body.allocation_mode
            : undefined,
        customAllocations: Array.isArray(body.allocations)
          ? (body.allocations as AllocationInput[])
          : undefined,
        accountIsJoint: account.is_joint === true,
        paidById: effectivePaidById,
        currentUserId: userId,
        partnerId,
      });
    } else if (hasAmountChange) {
      const existingAllocs = await this.transactionsRepository.fetchAllocations(
        [id],
      );
      const oddPennyOwnerId =
        effectivePaidById === partnerId && partnerId ? partnerId : userId;
      nextAllocations = scaleExistingAllocations({
        existingAllocations: existingAllocs.map((a) => ({
          user_id: a.user_id,
          amount_minor: Number(a.amount_minor),
        })),
        newAmountMinor: effectiveAmountMinor,
        oddPennyOwnerId,
        fallbackUserId: existing.user_id || userId,
      });
    }

    if (
      body.responsibility_type === undefined &&
      hasAllocationUpdate &&
      nextAllocations !== null &&
      existing.responsibility_type !== 'agreed_responsibility'
    ) {
      const hasPartnerReimbursableShare =
        (effectiveType === 'expense' || effectiveType === 'refund') &&
        effectivePaidById !== null &&
        nextAllocations.some(
          (allocation) =>
            allocation.user_id !== effectivePaidById &&
            allocation.amount_minor > 0,
        );

      if (hasPartnerReimbursableShare) {
        dbUpdatePayload.responsibility_type = 'reimbursable_split';
      } else if (existing.responsibility_type === 'reimbursable_split') {
        dbUpdatePayload.responsibility_type = 'personal';
      }
    }

    const updatedTx =
      Object.keys(dbUpdatePayload).length > 0
        ? await this.transactionsRepository.update(id, dbUpdatePayload, userId)
        : existing;

    if (nextAllocations !== null) {
      await this.transactionsRepository.replaceTransactionAllocations(
        id,
        nextAllocations,
      );
      return {
        ...updatedTx,
        allocations: nextAllocations,
      };
    }

    return updatedTx;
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
