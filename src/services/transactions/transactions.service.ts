import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { TransactionsMapper } from 'src/mappers/transactions/transactions.mapper';
import {
  ReconciledPlannedEventRecord,
  RecurringTransactionRecord,
  TransactionsRepository,
} from 'src/repositories/transactions/transactions.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import {
  advanceRecurringDate,
  VALID_PLANNED_EVENT_TYPES,
  VALID_RECURRING_FREQUENCIES,
} from 'src/utils/calendar/calendar-materialization.util';
import {
  formatUtcDate,
  parseUtcDate,
} from 'src/utils/common/payday-cycle.util';
import {
  AllocationInput,
  AllocationMinorRow,
  computeTransactionAllocations,
  resolvePaidById,
  scaleExistingAllocations,
  toPositiveMinorUnits,
} from 'src/utils/transactions/transaction-splits.util';

export interface PayRecurringInput {
  amount?: number;
  account_id?: string;
  date?: string;
  note?: string;
  responsibility_type?: string;
  scope?: string;
  allocation_mode?: string;
  allocations?: AllocationInput[];
  paid_by_id?: string | null;
}

export interface PayRecurringResponse {
  transaction: Record<string, unknown>;
  recurring: RecurringTransactionRecord;
  reconciledPlannedEvent: ReconciledPlannedEventRecord | null;
}

const VALID_RECURRING_TYPES = new Set(['expense', 'income']);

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
    @Optional()
    private readonly transactionsMapper: TransactionsMapper = new TransactionsMapper(),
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
    return this.transactionsMapper.toPersistencePayload(
      body,
      stripOwnershipFields,
    );
  }

  async getAll(
    month?: string,
    year?: string,
  ): Promise<Record<string, unknown>[]> {
    const rows = await this.transactionsRepository.getAll({ month, year });
    return this.transactionsMapper.toListResponse(rows);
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

    const hasExplicitTransferDest = body.transfer_to_account_id !== undefined;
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
      hasExplicitPaidById: body.paid_by_id !== undefined,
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
    const hasExplicitPaidById = body.paid_by_id !== undefined;
    const hasTransferDestChange = body.transfer_to_account_id !== undefined;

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

  private validateRecurringPayload(body: Record<string, unknown>): void {
    if (body.amount !== undefined) {
      const parsed = Number(body.amount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new BadRequestException(
          'Recurring bill amount must be a positive number.',
        );
      }
    }

    if (body.frequency !== undefined) {
      if (
        typeof body.frequency !== 'string' ||
        !VALID_RECURRING_FREQUENCIES.has(body.frequency.toLowerCase())
      ) {
        throw new BadRequestException(
          'Invalid frequency. Expected daily, weekly, biweekly, monthly, or yearly.',
        );
      }
    }

    if (body.next_run_date !== undefined) {
      if (
        typeof body.next_run_date !== 'string' ||
        !parseUtcDate(body.next_run_date)
      ) {
        throw new BadRequestException(
          'Invalid next_run_date. Expected YYYY-MM-DD.',
        );
      }
    }

    if (body.type !== undefined) {
      if (
        typeof body.type !== 'string' ||
        !VALID_RECURRING_TYPES.has(body.type)
      ) {
        throw new BadRequestException(
          'Invalid recurring type. Expected expense or income.',
        );
      }
    }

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

    if (body.event_type !== undefined) {
      if (
        typeof body.event_type !== 'string' ||
        !VALID_PLANNED_EVENT_TYPES.has(body.event_type)
      ) {
        throw new BadRequestException('Invalid event_type for recurring bill.');
      }
    }

    if (body.is_shared !== undefined && typeof body.is_shared !== 'boolean') {
      throw new BadRequestException('is_shared must be a boolean.');
    }

    if (body.is_active !== undefined && typeof body.is_active !== 'boolean') {
      throw new BadRequestException('is_active must be a boolean.');
    }
  }

  async getRecurring(userId: string): Promise<Record<string, unknown>[]> {
    const rows = await this.transactionsRepository.getRecurring(userId);
    return this.transactionsMapper.toRecurringListResponse(rows);
  }

  async createRecurring(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    this.validateRecurringPayload(body);

    if (typeof body.account_id === 'string' && body.account_id.trim()) {
      const account = await this.transactionsRepository.findAccountSummaryById(
        body.account_id.trim(),
      );
      if (!account) {
        throw new NotFoundException('Account not found or inaccessible.');
      }
    }

    const payload = this.transactionsMapper.toRecurringPersistence(body);
    const created = await this.transactionsRepository.createRecurring(
      payload,
      userId,
    );
    return this.transactionsMapper.toRecurringResponse(created);
  }

  async updateRecurring(
    id: string,
    body: Record<string, unknown>,
  ): Promise<RecurringTransactionRecord> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Recurring bill id is required.');
    }

    this.validateRecurringPayload(body);

    const existing = await this.transactionsRepository.findRecurringById(id);
    if (!existing) {
      throw new NotFoundException(
        'Recurring bill not found or permission denied',
      );
    }

    if (
      typeof body.account_id === 'string' &&
      body.account_id.trim() &&
      body.account_id.trim() !== existing.account_id
    ) {
      const account = await this.transactionsRepository.findAccountSummaryById(
        body.account_id.trim(),
      );
      if (!account) {
        throw new NotFoundException('Account not found or inaccessible.');
      }
    }

    const updatePayload = this.transactionsMapper.toRecurringPersistence(body);
    if (typeof updatePayload.frequency === 'string') {
      updatePayload.frequency = updatePayload.frequency.toLowerCase();
    }

    if (Object.keys(updatePayload).length === 0) {
      return existing;
    }

    return this.transactionsRepository.updateRecurring(id, updatePayload);
  }

  async payRecurring(
    id: string,
    body: PayRecurringInput,
    userId: string,
  ): Promise<PayRecurringResponse> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Recurring bill id is required.');
    }

    const bill = await this.transactionsRepository.findRecurringById(id);
    if (!bill) {
      throw new NotFoundException(
        'Recurring bill not found or permission denied',
      );
    }

    const paymentAmount =
      body.amount !== undefined ? Number(body.amount) : Number(bill.amount);
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      throw new BadRequestException(
        'Payment amount must be a positive number.',
      );
    }

    const paymentDate =
      typeof body.date === 'string' && body.date.trim()
        ? body.date.trim()
        : formatUtcDate(new Date());
    if (!parseUtcDate(paymentDate)) {
      throw new BadRequestException(
        'Invalid payment date. Expected YYYY-MM-DD.',
      );
    }

    const paymentAccountId =
      typeof body.account_id === 'string' && body.account_id.trim()
        ? body.account_id.trim()
        : bill.account_id;

    const responsibilityType =
      body.responsibility_type ?? bill.responsibility_type ?? 'personal';
    const scope = body.scope ?? (bill.is_shared ? 'shared' : 'private');
    const note = body.note !== undefined ? body.note : bill.note;

    const txPayload: Record<string, unknown> = {
      account_id: paymentAccountId,
      category_id: bill.category_id ?? null,
      amount: paymentAmount,
      type: bill.type || 'expense',
      expense_nature: bill.expense_nature || 'recurring',
      note,
      date: paymentDate,
      status: 'posted',
      responsibility_type: responsibilityType,
      scope,
      linked_recurring_id: bill.id,
    };

    if (body.allocation_mode !== undefined) {
      txPayload.allocation_mode = body.allocation_mode;
    }
    if (body.allocations !== undefined) {
      txPayload.allocations = body.allocations;
    }
    if (body.paid_by_id !== undefined) {
      txPayload.paid_by_id = body.paid_by_id;
    }

    const createdTx = await this.create(txPayload, userId);
    const createdTxId = String(createdTx.id);
    const previousDueDate = bill.next_run_date;
    const nextRunDate = advanceRecurringDate(previousDueDate, bill.frequency);

    let updatedRecurring: RecurringTransactionRecord;
    try {
      updatedRecurring = await this.transactionsRepository.updateRecurring(
        bill.id,
        { next_run_date: nextRunDate },
      );
    } catch (err) {
      // Compensating rollback so paying a bill never leaves an orphaned transaction
      await this.transactionsRepository
        .delete(createdTxId, userId)
        .catch(() => undefined);
      throw err;
    }

    const reconciledPlannedEvent =
      await this.transactionsRepository.reconcileMatchingPlannedEvent(
        bill.id,
        previousDueDate,
        createdTxId,
      );

    if (reconciledPlannedEvent) {
      await this.transactionsRepository.linkTransactionToPlannedEvent(
        createdTxId,
        reconciledPlannedEvent.id,
      );
      createdTx.linked_planned_event_id = reconciledPlannedEvent.id;
    }

    return {
      transaction: createdTx,
      recurring: updatedRecurring,
      reconciledPlannedEvent,
    };
  }

  async deleteRecurring(
    id: string,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.transactionsRepository.deleteRecurring(id, userId);
  }
}
