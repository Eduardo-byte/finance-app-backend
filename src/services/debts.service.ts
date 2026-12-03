import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AccountsRepository } from 'src/repositories/accounts.repository';
import {
  CreateDebtInsert,
  DebtPaymentRecord,
  DebtRecord,
  DebtsRepository,
} from 'src/repositories/debts.repository';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { TransactionsService } from 'src/services/transactions.service';
import {
  BalanceTransferSimulationResult,
  simulateBalanceTransfer,
} from 'src/utils/balance-transfer-simulator.util';
import {
  calculateDebtMetrics,
  calculateDebtPortfolioSummary,
  DebtComputedMetrics,
  DebtPortfolioSummary,
} from 'src/utils/debt-calculations.util';
import {
  DebtOwnerScope,
  DebtPaymentKind,
  DebtStatus,
  DebtType,
  defaultRepaymentStructureForDebtType,
  RepaymentStructure,
  resolveDebtPaymentBreakdown,
  VALID_DEBT_OWNER_SCOPES,
  VALID_DEBT_PAYMENT_KINDS,
  VALID_DEBT_STATUSES,
  VALID_DEBT_TYPES,
  VALID_REPAYMENT_STRUCTURES,
} from 'src/utils/debt-schema.util';
import { formatUtcDate, parseUtcDate } from 'src/utils/payday-cycle.util';

const VALID_VIEWS = new Set(['personal', 'household']);

export interface DebtsListQuery {
  view?: string;
  status?: string;
}

export interface DebtPayload {
  id?: string;
  linked_account_id?: string | null;
  creditor?: string;
  debt_type?: string;
  repayment_structure?: string;
  owner_scope?: string;
  original_amount?: number;
  original_amount_minor?: number;
  outstanding_balance?: number;
  outstanding_balance_minor?: number;
  credit_limit?: number | null;
  credit_limit_minor?: number | null;
  apr_percent?: number;
  apr_bps?: number;
  promo_apr_percent?: number | null;
  promo_apr_bps?: number | null;
  promo_expiry_date?: string | null;
  min_monthly_payment?: number;
  min_monthly_payment_minor?: number;
  agreed_monthly_payment?: number;
  agreed_monthly_payment_minor?: number;
  payment_day?: number | null;
  expected_completion_date?: string | null;
  early_settlement?: number | null;
  early_settlement_minor?: number | null;
  transfer_fee_percent?: number | null;
  transfer_fee_bps?: number | null;
  status?: string;
  notes?: string | null;
}

export interface RecordDebtPaymentInput {
  amount?: number;
  total_minor?: number;
  principal_minor?: number;
  interest_minor?: number;
  fee_minor?: number;
  payment_kind?: string;
  payment_date?: string;
  from_account_id?: string | null;
  create_transaction?: boolean;
  note?: string | null;
}

export interface MarkDebtPaidInput {
  payment_date?: string;
  note?: string | null;
  record_final_payment?: boolean;
  from_account_id?: string | null;
}

export interface SimulateBalanceTransferRequest {
  debt_id?: string | null;
  creditor?: string;
  outstanding_balance?: number;
  outstanding_balance_minor?: number;
  current_apr_percent?: number;
  current_apr_bps?: number;
  current_promo_apr_percent?: number | null;
  current_promo_apr_bps?: number | null;
  current_promo_expiry_date?: string | null;
  current_monthly_payment?: number;
  current_monthly_payment_minor?: number;
  transfer_fee_percent?: number;
  transfer_fee_bps?: number;
  new_promo_apr_percent?: number;
  new_promo_apr_bps?: number;
  new_promo_months?: number;
  post_promo_apr_percent?: number | null;
  post_promo_apr_bps?: number | null;
  planned_monthly_payment?: number | null;
  planned_monthly_payment_minor?: number | null;
  available_savings?: number | null;
  available_savings_minor?: number | null;
  protected_emergency_savings?: number | null;
  protected_emergency_savings_minor?: number | null;
  monthly_disposable_income?: number | null;
  monthly_disposable_income_minor?: number | null;
}

export interface DebtResponse extends DebtRecord {
  linked_account_name: string | null;
  original_amount: number;
  outstanding_balance: number;
  credit_limit: number | null;
  apr_percent: number;
  promo_apr_percent: number | null;
  min_monthly_payment: number;
  agreed_monthly_payment: number;
  early_settlement: number | null;
  metrics: DebtComputedMetrics;
}

export interface DebtDetailResponse extends DebtResponse {
  payments: Array<
    DebtPaymentRecord & {
      total: number;
      principal: number;
      interest: number;
      fee: number;
    }
  >;
}

export interface RecordDebtPaymentResponse {
  debt: DebtResponse;
  payment: DebtPaymentRecord & {
    total: number;
    principal: number;
    interest: number;
    fee: number;
  };
  transaction: Record<string, unknown> | null;
}

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function extractAccountName(
  relation: { name: string } | { name: string }[] | null | undefined,
): string | null {
  if (!relation) return null;
  if (Array.isArray(relation)) return relation[0]?.name ?? null;
  return relation.name ?? null;
}

@Injectable()
export class DebtsService {
  constructor(
    private readonly debtsRepository: DebtsRepository,
    private readonly transactionsService: TransactionsService,
    private readonly transactionsRepository: TransactionsRepository,
    @Optional() private readonly accountsRepository?: AccountsRepository,
  ) {}

  private toDebtResponse(record: DebtRecord, todayDate: string): DebtResponse {
    const normalized: DebtRecord = {
      ...record,
      original_amount_minor: Number(record.original_amount_minor ?? 0),
      outstanding_balance_minor: Number(record.outstanding_balance_minor ?? 0),
      credit_limit_minor:
        record.credit_limit_minor !== null &&
        record.credit_limit_minor !== undefined
          ? Number(record.credit_limit_minor)
          : null,
      apr_bps: Number(record.apr_bps ?? 0),
      promo_apr_bps:
        record.promo_apr_bps !== null && record.promo_apr_bps !== undefined
          ? Number(record.promo_apr_bps)
          : null,
      min_monthly_payment_minor: Number(record.min_monthly_payment_minor ?? 0),
      agreed_monthly_payment_minor: Number(
        record.agreed_monthly_payment_minor ?? 0,
      ),
      early_settlement_minor:
        record.early_settlement_minor !== null &&
        record.early_settlement_minor !== undefined
          ? Number(record.early_settlement_minor)
          : null,
      transfer_fee_bps:
        record.transfer_fee_bps !== null &&
        record.transfer_fee_bps !== undefined
          ? Number(record.transfer_fee_bps)
          : 0,
    };

    const metrics = calculateDebtMetrics(normalized, todayDate);

    return {
      ...normalized,
      linked_account_name: extractAccountName(record.accounts),
      original_amount: toMajor(normalized.original_amount_minor),
      outstanding_balance: toMajor(normalized.outstanding_balance_minor),
      credit_limit:
        normalized.credit_limit_minor !== null
          ? toMajor(normalized.credit_limit_minor)
          : null,
      apr_percent: Number((normalized.apr_bps / 100).toFixed(2)),
      promo_apr_percent:
        normalized.promo_apr_bps !== null
          ? Number((normalized.promo_apr_bps / 100).toFixed(2))
          : null,
      min_monthly_payment: toMajor(normalized.min_monthly_payment_minor),
      agreed_monthly_payment: toMajor(normalized.agreed_monthly_payment_minor),
      early_settlement:
        normalized.early_settlement_minor !== null
          ? toMajor(normalized.early_settlement_minor)
          : null,
      metrics,
    };
  }

  private toPaymentResponse(payment: DebtPaymentRecord) {
    const totalMinor = Number(payment.total_minor);
    const principalMinor = Number(payment.principal_minor);
    const interestMinor = Number(payment.interest_minor);
    const feeMinor = Number(payment.fee_minor);
    return {
      ...payment,
      total_minor: totalMinor,
      principal_minor: principalMinor,
      interest_minor: interestMinor,
      fee_minor: feeMinor,
      total: toMajor(totalMinor),
      principal: toMajor(principalMinor),
      interest: toMajor(interestMinor),
      fee: toMajor(feeMinor),
    };
  }

  private parseNonNegativeMinor(
    minorVal: number | null | undefined,
    majorVal: number | null | undefined,
    fieldName: string,
    allowNull = false,
  ): number | null | undefined {
    if (minorVal === null || majorVal === null) {
      if (allowNull) return null;
      throw new BadRequestException(`${fieldName} cannot be null.`);
    }
    if (minorVal !== undefined) {
      const parsed = Number(minorVal);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new BadRequestException(
          `${fieldName}_minor must be a non-negative integer.`,
        );
      }
      return parsed;
    }
    if (majorVal !== undefined) {
      const parsed = Number(majorVal);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new BadRequestException(
          `${fieldName} must be a non-negative number.`,
        );
      }
      return Math.round(parsed * 100);
    }
    return undefined;
  }

  private parseBps(
    bpsVal: number | null | undefined,
    percentVal: number | null | undefined,
    fieldName: string,
    allowNull = false,
  ): number | null | undefined {
    if (bpsVal === null || percentVal === null) {
      if (allowNull) return null;
      throw new BadRequestException(`${fieldName} cannot be null.`);
    }
    if (bpsVal !== undefined) {
      const parsed = Number(bpsVal);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new BadRequestException(
          `${fieldName}_bps must be a non-negative integer.`,
        );
      }
      return parsed;
    }
    if (percentVal !== undefined) {
      const parsed = Number(percentVal);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new BadRequestException(
          `${fieldName}_percent must be a non-negative number.`,
        );
      }
      return Math.round(parsed * 100);
    }
    return undefined;
  }

  private parseOptionalDate(
    val: string | null | undefined,
    fieldName: string,
  ): string | null | undefined {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    if (typeof val !== 'string' || !parseUtcDate(val)) {
      throw new BadRequestException(
        `Invalid ${fieldName}. Expected YYYY-MM-DD.`,
      );
    }
    return val;
  }

  private parseOptionalPaymentDay(
    val: number | null | undefined,
  ): number | null | undefined {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const parsed = Number(val);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) {
      throw new BadRequestException(
        'payment_day must be an integer between 1 and 31.',
      );
    }
    return parsed;
  }

  async getAll(
    userId: string,
    query: DebtsListQuery = {},
    now: Date = new Date(),
  ): Promise<DebtResponse[]> {
    const view = (query.view || 'personal').toLowerCase();
    if (!VALID_VIEWS.has(view)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    if (query.status && !VALID_DEBT_STATUSES.has(query.status)) {
      throw new BadRequestException(
        'Invalid status. Expected active, paid_off, transferred, or closed.',
      );
    }

    const records = await this.debtsRepository.getAll(
      userId,
      view === 'household',
      query.status,
    );
    const todayDate = formatUtcDate(now);
    return records.map((record) => this.toDebtResponse(record, todayDate));
  }

  async getSummary(
    userId: string,
    viewRaw = 'personal',
    now: Date = new Date(),
  ): Promise<DebtPortfolioSummary<DebtResponse>> {
    const view = (viewRaw || 'personal').toLowerCase();
    if (!VALID_VIEWS.has(view)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    const viewMode = view as 'personal' | 'household';
    const todayDate = formatUtcDate(now);

    const records = await this.debtsRepository.getAll(
      userId,
      viewMode === 'household',
    );
    const responses = records.map((record) =>
      this.toDebtResponse(record, todayDate),
    );
    return calculateDebtPortfolioSummary(
      responses,
      viewMode,
      userId,
      todayDate,
    );
  }

  async getById(
    id: string,
    now: Date = new Date(),
  ): Promise<DebtDetailResponse> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Debt id is required.');
    }

    const record = await this.debtsRepository.findById(id);
    if (!record) {
      throw new NotFoundException('Debt not found or permission denied.');
    }

    const payments = await this.debtsRepository.getPaymentsForDebt(id);
    return {
      ...this.toDebtResponse(record, formatUtcDate(now)),
      payments: payments.map((payment) => this.toPaymentResponse(payment)),
    };
  }

  async create(
    payload: DebtPayload,
    userId: string,
    now: Date = new Date(),
  ): Promise<DebtResponse> {
    const creditor =
      typeof payload.creditor === 'string' ? payload.creditor.trim() : '';
    if (!creditor) {
      throw new BadRequestException('Creditor name is required.');
    }

    if (
      typeof payload.debt_type !== 'string' ||
      !VALID_DEBT_TYPES.has(payload.debt_type)
    ) {
      throw new BadRequestException('Invalid or missing debt_type.');
    }
    const debtType = payload.debt_type as DebtType;

    const repaymentStructure: RepaymentStructure =
      payload.repayment_structure !== undefined
        ? VALID_REPAYMENT_STRUCTURES.has(payload.repayment_structure)
          ? (payload.repayment_structure as RepaymentStructure)
          : (() => {
              throw new BadRequestException(
                'Invalid repayment_structure. Expected revolving or fixed_term.',
              );
            })()
        : defaultRepaymentStructureForDebtType(debtType);

    const ownerScope: DebtOwnerScope =
      payload.owner_scope !== undefined
        ? VALID_DEBT_OWNER_SCOPES.has(payload.owner_scope)
          ? (payload.owner_scope as DebtOwnerScope)
          : (() => {
              throw new BadRequestException(
                'Invalid owner_scope. Expected personal or household.',
              );
            })()
        : 'personal';

    const status: DebtStatus =
      payload.status !== undefined
        ? VALID_DEBT_STATUSES.has(payload.status)
          ? (payload.status as DebtStatus)
          : (() => {
              throw new BadRequestException('Invalid debt status.');
            })()
        : 'active';

    const outstandingMinor = this.parseNonNegativeMinor(
      payload.outstanding_balance_minor,
      payload.outstanding_balance,
      'outstanding_balance',
    );
    if (outstandingMinor === undefined || outstandingMinor === null) {
      throw new BadRequestException('outstanding_balance is required.');
    }

    const originalMinor =
      this.parseNonNegativeMinor(
        payload.original_amount_minor,
        payload.original_amount,
        'original_amount',
      ) ?? outstandingMinor;

    const creditLimitMinor =
      this.parseNonNegativeMinor(
        payload.credit_limit_minor,
        payload.credit_limit,
        'credit_limit',
        true,
      ) ?? null;

    const aprBps =
      (this.parseBps(payload.apr_bps, payload.apr_percent, 'apr') as
        | number
        | undefined) ?? 0;

    const promoAprBps =
      this.parseBps(
        payload.promo_apr_bps,
        payload.promo_apr_percent,
        'promo_apr',
        true,
      ) ?? null;

    const transferFeeBps =
      this.parseBps(
        payload.transfer_fee_bps,
        payload.transfer_fee_percent,
        'transfer_fee',
        true,
      ) ?? 0;

    const minMonthlyMinor =
      (this.parseNonNegativeMinor(
        payload.min_monthly_payment_minor,
        payload.min_monthly_payment,
        'min_monthly_payment',
      ) as number | undefined) ?? 0;

    const agreedMonthlyMinor =
      (this.parseNonNegativeMinor(
        payload.agreed_monthly_payment_minor,
        payload.agreed_monthly_payment,
        'agreed_monthly_payment',
      ) as number | undefined) ?? minMonthlyMinor;

    const earlySettlementMinor =
      this.parseNonNegativeMinor(
        payload.early_settlement_minor,
        payload.early_settlement,
        'early_settlement',
        true,
      ) ?? null;

    const promoExpiryDate =
      this.parseOptionalDate(payload.promo_expiry_date, 'promo_expiry_date') ??
      null;
    const expectedCompletionDate =
      this.parseOptionalDate(
        payload.expected_completion_date,
        'expected_completion_date',
      ) ?? null;
    const paymentDay =
      this.parseOptionalPaymentDay(payload.payment_day) ?? null;

    let linkedAccountId: string | null = null;
    if (
      typeof payload.linked_account_id === 'string' &&
      payload.linked_account_id.trim()
    ) {
      linkedAccountId = payload.linked_account_id.trim();
      const account =
        await this.debtsRepository.findAccessibleAccount(linkedAccountId);
      if (!account) {
        throw new NotFoundException(
          'Linked account not found or inaccessible.',
        );
      }
    }

    const insertPayload: CreateDebtInsert = {
      user_id: userId,
      linked_account_id: linkedAccountId,
      creditor,
      debt_type: debtType,
      repayment_structure: repaymentStructure,
      owner_scope: ownerScope,
      original_amount_minor: originalMinor,
      outstanding_balance_minor: outstandingMinor,
      credit_limit_minor: creditLimitMinor,
      apr_bps: aprBps,
      promo_apr_bps: promoAprBps,
      promo_expiry_date: promoExpiryDate,
      min_monthly_payment_minor: minMonthlyMinor,
      agreed_monthly_payment_minor: agreedMonthlyMinor,
      payment_day: paymentDay,
      expected_completion_date: expectedCompletionDate,
      early_settlement_minor: earlySettlementMinor,
      transfer_fee_bps: transferFeeBps,
      status,
      notes:
        typeof payload.notes === 'string'
          ? payload.notes.trim() || null
          : (payload.notes ?? null),
    };

    const created = await this.debtsRepository.create(insertPayload);
    return this.toDebtResponse(created, formatUtcDate(now));
  }

  async update(
    id: string,
    payload: DebtPayload,
    now: Date = new Date(),
  ): Promise<DebtResponse> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Debt id is required.');
    }

    const existing = await this.debtsRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Debt not found or permission denied.');
    }

    const updatePayload: Partial<Omit<CreateDebtInsert, 'user_id'>> = {};

    if (payload.creditor !== undefined) {
      const trimmed =
        typeof payload.creditor === 'string' ? payload.creditor.trim() : '';
      if (!trimmed) {
        throw new BadRequestException('Creditor name cannot be empty.');
      }
      updatePayload.creditor = trimmed;
    }

    if (payload.debt_type !== undefined) {
      if (!VALID_DEBT_TYPES.has(payload.debt_type)) {
        throw new BadRequestException('Invalid debt_type.');
      }
      updatePayload.debt_type = payload.debt_type as DebtType;
    }

    if (payload.repayment_structure !== undefined) {
      if (!VALID_REPAYMENT_STRUCTURES.has(payload.repayment_structure)) {
        throw new BadRequestException('Invalid repayment_structure.');
      }
      updatePayload.repayment_structure =
        payload.repayment_structure as RepaymentStructure;
    }

    if (payload.owner_scope !== undefined) {
      if (!VALID_DEBT_OWNER_SCOPES.has(payload.owner_scope)) {
        throw new BadRequestException('Invalid owner_scope.');
      }
      updatePayload.owner_scope = payload.owner_scope as DebtOwnerScope;
    }

    if (payload.status !== undefined) {
      if (!VALID_DEBT_STATUSES.has(payload.status)) {
        throw new BadRequestException('Invalid debt status.');
      }
      updatePayload.status = payload.status as DebtStatus;
    }

    const origMinor = this.parseNonNegativeMinor(
      payload.original_amount_minor,
      payload.original_amount,
      'original_amount',
    );
    if (origMinor !== undefined && origMinor !== null) {
      updatePayload.original_amount_minor = origMinor;
    }

    const outMinor = this.parseNonNegativeMinor(
      payload.outstanding_balance_minor,
      payload.outstanding_balance,
      'outstanding_balance',
    );
    if (outMinor !== undefined && outMinor !== null) {
      updatePayload.outstanding_balance_minor = outMinor;
    }

    const limitMinor = this.parseNonNegativeMinor(
      payload.credit_limit_minor,
      payload.credit_limit,
      'credit_limit',
      true,
    );
    if (limitMinor !== undefined) {
      updatePayload.credit_limit_minor = limitMinor;
    }

    const aprBps = this.parseBps(payload.apr_bps, payload.apr_percent, 'apr');
    if (aprBps !== undefined && aprBps !== null) {
      updatePayload.apr_bps = aprBps;
    }

    const promoAprBps = this.parseBps(
      payload.promo_apr_bps,
      payload.promo_apr_percent,
      'promo_apr',
      true,
    );
    if (promoAprBps !== undefined) {
      updatePayload.promo_apr_bps = promoAprBps;
    }

    const transferFeeBps = this.parseBps(
      payload.transfer_fee_bps,
      payload.transfer_fee_percent,
      'transfer_fee',
      true,
    );
    if (transferFeeBps !== undefined) {
      updatePayload.transfer_fee_bps = transferFeeBps;
    }

    const minMinor = this.parseNonNegativeMinor(
      payload.min_monthly_payment_minor,
      payload.min_monthly_payment,
      'min_monthly_payment',
    );
    if (minMinor !== undefined && minMinor !== null) {
      updatePayload.min_monthly_payment_minor = minMinor;
    }

    const agreedMinor = this.parseNonNegativeMinor(
      payload.agreed_monthly_payment_minor,
      payload.agreed_monthly_payment,
      'agreed_monthly_payment',
    );
    if (agreedMinor !== undefined && agreedMinor !== null) {
      updatePayload.agreed_monthly_payment_minor = agreedMinor;
    }

    const earlyMinor = this.parseNonNegativeMinor(
      payload.early_settlement_minor,
      payload.early_settlement,
      'early_settlement',
      true,
    );
    if (earlyMinor !== undefined) {
      updatePayload.early_settlement_minor = earlyMinor;
    }

    const promoDate = this.parseOptionalDate(
      payload.promo_expiry_date,
      'promo_expiry_date',
    );
    if (promoDate !== undefined) {
      updatePayload.promo_expiry_date = promoDate;
    }

    const completionDate = this.parseOptionalDate(
      payload.expected_completion_date,
      'expected_completion_date',
    );
    if (completionDate !== undefined) {
      updatePayload.expected_completion_date = completionDate;
    }

    const paymentDay = this.parseOptionalPaymentDay(payload.payment_day);
    if (paymentDay !== undefined) {
      updatePayload.payment_day = paymentDay;
    }

    if (payload.linked_account_id !== undefined) {
      if (
        payload.linked_account_id === null ||
        payload.linked_account_id === ''
      ) {
        updatePayload.linked_account_id = null;
      } else if (typeof payload.linked_account_id === 'string') {
        const trimmedId = payload.linked_account_id.trim();
        if (trimmedId !== existing.linked_account_id) {
          const account =
            await this.debtsRepository.findAccessibleAccount(trimmedId);
          if (!account) {
            throw new NotFoundException(
              'Linked account not found or inaccessible.',
            );
          }
        }
        updatePayload.linked_account_id = trimmedId;
      }
    }

    if (payload.notes !== undefined) {
      updatePayload.notes =
        typeof payload.notes === 'string'
          ? payload.notes.trim() || null
          : payload.notes;
    }

    if (Object.keys(updatePayload).length === 0) {
      return this.toDebtResponse(existing, formatUtcDate(now));
    }

    const updated = await this.debtsRepository.update(id, updatePayload);
    return this.toDebtResponse(updated, formatUtcDate(now));
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Debt id is required.');
    }
    return this.debtsRepository.delete(id, userId);
  }

  /**
   * Records a partial, scheduled, overpayment, settlement, or balance_transfer payment.
   * Updates outstanding_balance_minor and optionally debits a bank account as an internal
   * transfer so debt principal repayment NEVER inflates consumption spending analytics.
   */
  async recordPayment(
    id: string,
    body: RecordDebtPaymentInput,
    userId: string,
    now: Date = new Date(),
  ): Promise<RecordDebtPaymentResponse> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Debt id is required.');
    }

    const debt = await this.debtsRepository.findById(id);
    if (!debt) {
      throw new NotFoundException('Debt not found or permission denied.');
    }

    if (debt.status === 'closed') {
      throw new BadRequestException('Closed debts cannot accept new payments.');
    }

    const rawTotalMinor =
      body.total_minor !== undefined
        ? Number(body.total_minor)
        : body.amount !== undefined
          ? Math.round(Number(body.amount) * 100)
          : NaN;

    let breakdown: ReturnType<typeof resolveDebtPaymentBreakdown>;
    try {
      breakdown = resolveDebtPaymentBreakdown({
        totalMinor: rawTotalMinor,
        principalMinor: body.principal_minor,
        interestMinor: body.interest_minor,
        feeMinor: body.fee_minor,
      });
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Invalid payment breakdown.',
      );
    }

    const paymentKind: DebtPaymentKind =
      body.payment_kind !== undefined
        ? VALID_DEBT_PAYMENT_KINDS.has(body.payment_kind)
          ? (body.payment_kind as DebtPaymentKind)
          : (() => {
              throw new BadRequestException(
                'Invalid payment_kind. Expected scheduled, overpayment, partial, settlement, or balance_transfer.',
              );
            })()
        : 'scheduled';

    const todayDate = formatUtcDate(now);
    const paymentDate =
      typeof body.payment_date === 'string' && body.payment_date.trim()
        ? body.payment_date.trim()
        : todayDate;
    if (!parseUtcDate(paymentDate)) {
      throw new BadRequestException(
        'Invalid payment_date. Expected YYYY-MM-DD.',
      );
    }

    const fromAccountId =
      typeof body.from_account_id === 'string' && body.from_account_id.trim()
        ? body.from_account_id.trim()
        : null;

    if (body.create_transaction === true && !fromAccountId) {
      throw new BadRequestException(
        'from_account_id is required when create_transaction is true.',
      );
    }

    let createdTx: Record<string, unknown> | null = null;
    if (fromAccountId) {
      const transferToId =
        debt.linked_account_id && debt.linked_account_id !== fromAccountId
          ? debt.linked_account_id
          : null;

      // Record as posted 'transfer' so bank cash is debited cleanly without counting
      // debt principal repayment as new consumption spend (PRD Section 8).
      createdTx = await this.transactionsService.create(
        {
          account_id: fromAccountId,
          ...(transferToId ? { transfer_to_account_id: transferToId } : {}),
          amount: toMajor(breakdown.totalMinor),
          type: 'transfer',
          status: 'posted',
          date: paymentDate,
          note:
            typeof body.note === 'string' && body.note.trim()
              ? body.note.trim()
              : `Debt repayment: ${debt.creditor}`,
          scope: debt.owner_scope === 'household' ? 'shared' : 'private',
          responsibility_type:
            debt.owner_scope === 'household'
              ? 'agreed_responsibility'
              : 'personal',
        },
        userId,
      );
    }

    const createdTxId = createdTx ? String(createdTx.id) : null;
    let payment: DebtPaymentRecord;
    try {
      payment = await this.debtsRepository.createPayment({
        debt_id: debt.id,
        user_id: userId,
        transaction_id: createdTxId,
        payment_date: paymentDate,
        total_minor: breakdown.totalMinor,
        principal_minor: breakdown.principalMinor,
        interest_minor: breakdown.interestMinor,
        fee_minor: breakdown.feeMinor,
        payment_kind: paymentKind,
        note:
          typeof body.note === 'string'
            ? body.note.trim() || null
            : (body.note ?? null),
      });
    } catch (err) {
      if (createdTxId) {
        await this.transactionsRepository
          .delete(createdTxId, userId)
          .catch(() => undefined);
      }
      throw err;
    }

    const currentBalance = Math.max(
      0,
      Math.round(Number(debt.outstanding_balance_minor || 0)),
    );
    const nextBalance =
      paymentKind === 'settlement'
        ? 0
        : Math.max(0, currentBalance - breakdown.principalMinor);
    const nextStatus: DebtStatus =
      nextBalance === 0
        ? paymentKind === 'balance_transfer'
          ? 'transferred'
          : 'paid_off'
        : debt.status;

    let updatedDebt: DebtRecord;
    try {
      updatedDebt = await this.debtsRepository.update(debt.id, {
        outstanding_balance_minor: nextBalance,
        status: nextStatus,
      });
    } catch (err) {
      await this.debtsRepository
        .deletePayment(payment.id, userId)
        .catch(() => undefined);
      if (createdTxId) {
        await this.transactionsRepository
          .delete(createdTxId, userId)
          .catch(() => undefined);
      }
      throw err;
    }

    return {
      debt: this.toDebtResponse(updatedDebt, todayDate),
      payment: this.toPaymentResponse(payment),
      transaction: createdTx,
    };
  }

  /**
   * Marks a debt as paid_off while strictly preserving its full historical record
   * and payment audit trail. Optionally records a final settlement payment.
   */
  async markPaidOff(
    id: string,
    body: MarkDebtPaidInput,
    userId: string,
    now: Date = new Date(),
  ): Promise<{
    debt: DebtResponse;
    payment: RecordDebtPaymentResponse['payment'] | null;
    transaction: Record<string, unknown> | null;
  }> {
    if (!id || !id.trim()) {
      throw new BadRequestException('Debt id is required.');
    }

    const debt = await this.debtsRepository.findById(id);
    if (!debt) {
      throw new NotFoundException('Debt not found or permission denied.');
    }

    const currentBalance = Math.max(
      0,
      Math.round(Number(debt.outstanding_balance_minor || 0)),
    );

    if (body.record_final_payment === true && currentBalance > 0) {
      const settlement = await this.recordPayment(
        id,
        {
          total_minor: currentBalance,
          principal_minor: currentBalance,
          interest_minor: 0,
          fee_minor: 0,
          payment_kind: 'settlement',
          payment_date: body.payment_date,
          from_account_id: body.from_account_id,
          note: body.note ?? `Final payoff: ${debt.creditor}`,
        },
        userId,
        now,
      );
      return settlement;
    }

    const todayDate = formatUtcDate(now);
    const updated = await this.debtsRepository.update(debt.id, {
      outstanding_balance_minor: 0,
      status: 'paid_off',
      ...(body.note !== undefined
        ? {
            notes:
              typeof body.note === 'string'
                ? body.note.trim() || null
                : body.note,
          }
        : {}),
    });

    return {
      debt: this.toDebtResponse(updated, todayDate),
      payment: null,
      transaction: null,
    };
  }

  /**
   * Read-only 0% balance transfer simulator (PRD Milestone 6.3).
   * Supports hydrating an existing RLS-accessible debt via debt_id OR standalone
   * hypothetical inputs, without mutating any real database table.
   */
  async simulateBalanceTransfer(
    body: SimulateBalanceTransferRequest,
    userId: string,
    now: Date = new Date(),
  ): Promise<BalanceTransferSimulationResult> {
    const todayDate = formatUtcDate(now);

    let sourceDebt: DebtRecord | null = null;
    if (typeof body.debt_id === 'string' && body.debt_id.trim()) {
      sourceDebt = await this.debtsRepository.findById(body.debt_id.trim());
      if (!sourceDebt) {
        throw new NotFoundException('Debt not found or permission denied.');
      }
    }

    const rawBalanceMinor =
      this.parseNonNegativeMinor(
        body.outstanding_balance_minor,
        body.outstanding_balance,
        'outstanding_balance',
      ) ??
      (sourceDebt ? Number(sourceDebt.outstanding_balance_minor || 0) : null);

    if (
      rawBalanceMinor === null ||
      rawBalanceMinor === undefined ||
      rawBalanceMinor <= 0
    ) {
      throw new BadRequestException(
        'A positive outstanding_balance (or active debt_id) is required.',
      );
    }

    const newPromoMonths = Number(body.new_promo_months);
    if (
      !Number.isInteger(newPromoMonths) ||
      newPromoMonths < 1 ||
      newPromoMonths > 60
    ) {
      throw new BadRequestException(
        'new_promo_months must be an integer between 1 and 60.',
      );
    }

    const transferFeeBps =
      (this.parseBps(
        body.transfer_fee_bps,
        body.transfer_fee_percent,
        'transfer_fee',
      ) as number | undefined) ??
      (sourceDebt?.transfer_fee_bps !== null &&
      sourceDebt?.transfer_fee_bps !== undefined
        ? Number(sourceDebt.transfer_fee_bps)
        : 0);

    const currentAprBps =
      (this.parseBps(
        body.current_apr_bps,
        body.current_apr_percent,
        'current_apr',
      ) as number | undefined) ?? (sourceDebt ? Number(sourceDebt.apr_bps) : 0);

    const currentPromoAprBps =
      body.current_promo_apr_bps !== undefined ||
      body.current_promo_apr_percent !== undefined
        ? (this.parseBps(
            body.current_promo_apr_bps,
            body.current_promo_apr_percent,
            'current_promo_apr',
            true,
          ) ?? null)
        : (sourceDebt?.promo_apr_bps ?? null);

    const currentPromoExpiryDate =
      body.current_promo_expiry_date !== undefined
        ? (this.parseOptionalDate(
            body.current_promo_expiry_date,
            'current_promo_expiry_date',
          ) ?? null)
        : (sourceDebt?.promo_expiry_date ?? null);

    const defaultSourcePaymentMinor = sourceDebt
      ? Number(sourceDebt.agreed_monthly_payment_minor || 0) > 0
        ? Number(sourceDebt.agreed_monthly_payment_minor)
        : Number(sourceDebt.min_monthly_payment_minor || 0)
      : 0;

    const currentMonthlyPaymentMinor =
      (this.parseNonNegativeMinor(
        body.current_monthly_payment_minor,
        body.current_monthly_payment,
        'current_monthly_payment',
      ) as number | undefined) ?? defaultSourcePaymentMinor;

    const newPromoAprBps =
      (this.parseBps(
        body.new_promo_apr_bps,
        body.new_promo_apr_percent,
        'new_promo_apr',
      ) as number | undefined) ?? 0;

    const postPromoAprBps =
      this.parseBps(
        body.post_promo_apr_bps,
        body.post_promo_apr_percent,
        'post_promo_apr',
        true,
      ) ?? null;

    const plannedMonthlyPaymentMinor =
      this.parseNonNegativeMinor(
        body.planned_monthly_payment_minor,
        body.planned_monthly_payment,
        'planned_monthly_payment',
        true,
      ) ?? null;

    let availableSavingsMinor = this.parseNonNegativeMinor(
      body.available_savings_minor,
      body.available_savings,
      'available_savings',
      true,
    );
    let protectedEmergencySavingsMinor = this.parseNonNegativeMinor(
      body.protected_emergency_savings_minor,
      body.protected_emergency_savings,
      'protected_emergency_savings',
      true,
    );

    // Auto-hydrate live savings snapshot (read-only) when caller omitted savings fields
    if (
      (availableSavingsMinor === undefined ||
        protectedEmergencySavingsMinor === undefined) &&
      this.accountsRepository
    ) {
      const accounts =
        (await this.accountsRepository.fetchAccountsWithBalances()) as unknown as Array<{
          user_id?: string;
          is_joint?: boolean;
          account_purpose?: string | null;
          type?: string | null;
          balance_minor?: number | string | null;
        }>;
      let liveSavings = 0;
      let liveEmergency = 0;
      for (const acc of accounts) {
        if (acc.user_id !== userId && acc.is_joint !== true) continue;
        const purpose = String(acc.account_purpose || '').toLowerCase();
        const legacyType = String(acc.type || '').toLowerCase();
        const bal = Math.max(0, Math.round(Number(acc.balance_minor || 0)));
        const share = acc.is_joint === true ? Math.round(bal / 2) : bal;

        if (purpose === 'emergency_fund') {
          liveSavings += share;
          liveEmergency += share;
        } else if (purpose === 'savings' || legacyType === 'savings') {
          liveSavings += share;
        }
      }
      if (availableSavingsMinor === undefined) {
        availableSavingsMinor = liveSavings;
      }
      if (protectedEmergencySavingsMinor === undefined) {
        protectedEmergencySavingsMinor = liveEmergency;
      }
    }

    const monthlyDisposableIncomeMinor =
      this.parseNonNegativeMinor(
        body.monthly_disposable_income_minor,
        body.monthly_disposable_income,
        'monthly_disposable_income',
        true,
      ) ?? null;

    return simulateBalanceTransfer({
      debtId: sourceDebt?.id ?? null,
      creditor:
        (typeof body.creditor === 'string' && body.creditor.trim()) ||
        sourceDebt?.creditor ||
        'Balance Transfer Simulation',
      outstandingBalanceMinor: rawBalanceMinor,
      currentAprBps,
      currentPromoAprBps,
      currentPromoExpiryDate,
      currentMonthlyPaymentMinor,
      transferFeeBps,
      newPromoAprBps,
      newPromoMonths,
      postPromoAprBps,
      plannedMonthlyPaymentMinor,
      availableSavingsMinor: availableSavingsMinor ?? 0,
      protectedEmergencySavingsMinor: protectedEmergencySavingsMinor ?? 0,
      monthlyDisposableIncomeMinor,
      todayDate,
    });
  }
}
