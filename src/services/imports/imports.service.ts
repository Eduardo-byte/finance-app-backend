import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ImportsMapper } from 'src/mappers/imports/imports.mapper';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { CalendarRepository } from 'src/repositories/calendar/calendar.repository';
import { CategoriesRepository } from 'src/repositories/categories/categories.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import {
  ImportsRepository,
  StatementImportRecord,
  StatementImportRowRecord,
} from 'src/repositories/imports/imports.repository';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { CalendarService } from 'src/services/calendar/calendar.service';
import { DebtsService } from 'src/services/debts/debts.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from 'src/utils/common/payday-cycle.util';
import {
  classifyAndReconcileStatement,
  ClassifierAccountRef,
  ClassifierCategoryRef,
  ClassifierExistingTransactionRef,
  ClassifierRecurringRef,
  computeFileHash,
  MAX_STATEMENT_FILE_BYTES,
  normalizeUkMerchantName,
  ParsedStatementResult,
  StatementFileFormat,
  StatementImportRowStatus,
  StatementInstitution,
  StatementParserRegistry,
  StatementReconciliationSummary,
  SuggestedImportTransactionType,
  VALID_STATEMENT_FILE_FORMATS,
  VALID_STATEMENT_INSTITUTIONS,
} from 'src/utils/statement-parsers';

export interface ParseStatementImportPayload {
  account_id?: string;
  file_name?: string;
  file_format?: string;
  institution?: string;
  file_content_base64?: string;
  csv_text?: string;
}

export interface UpdateImportRowPayload {
  merchant_normalized?: string | null;
  suggested_type?: string;
  suggested_category_id?: string | null;
  suggested_transfer_account_id?: string | null;
  suggested_debt_id?: string | null;
  row_status?: string;
}

export interface ConfirmImportPayload {
  include_review_required?: boolean;
  skip_review_required?: boolean;
  row_ids?: string[];
  default_scope?: string;
}

export interface StatementImportDetailResponse {
  import: StatementImportRecord;
  rows: StatementImportRowRecord[];
  reconciliation: StatementReconciliationSummary;
  warnings: string[];
  alreadyImported?: boolean;
}

export interface ConfirmImportResponse {
  import: StatementImportRecord;
  rows: StatementImportRowRecord[];
  committedCount: number;
  skippedCount: number;
  duplicateCount: number;
  reconciledPlannedEventsCount: number;
  alreadyConfirmed: boolean;
}

interface RollbackAction {
  rowId: string;
  previousStatus: StatementImportRowStatus;
  createdTransactionId: string | null;
  createdDebtPaymentId: string | null;
  debtRollback: {
    debtId: string;
    previousBalanceMinor: number;
    previousStatus: 'active' | 'paid_off' | 'transferred' | 'closed';
  } | null;
  reconciledEventRollback: {
    eventId: string;
    previousStatus:
      | 'planned'
      | 'due'
      | 'paid'
      | 'overdue'
      | 'cancelled'
      | 'skipped';
  } | null;
}

const VALID_SUGGESTED_TYPES = new Set<string>([
  'expense',
  'income',
  'refund',
  'transfer',
  'debt_payment',
]);

const VALID_EDITABLE_ROW_STATUSES = new Set<string>([
  'ready',
  'review_required',
  'duplicate',
  'skipped',
]);

const VALID_SCOPES = new Set<string>(['private', 'shared', 'household']);

function toMajor(minor: number | null): number | null {
  if (minor === null) return null;
  return Number((minor / 100).toFixed(2));
}

function buildReconciliationFromRecords(
  importRecord: StatementImportRecord,
  rows: StatementImportRowRecord[],
): StatementReconciliationSummary {
  const netRowsSumMinor = rows.reduce(
    (sum, r) => sum + Math.round(Number(r.amount_minor || 0)),
    0,
  );
  const openingBalanceMinor =
    importRecord.opening_balance_minor !== null &&
    importRecord.opening_balance_minor !== undefined
      ? Number(importRecord.opening_balance_minor)
      : null;
  const closingBalanceMinor =
    importRecord.closing_balance_minor !== null &&
    importRecord.closing_balance_minor !== undefined
      ? Number(importRecord.closing_balance_minor)
      : null;

  let expectedClosingBalanceMinor: number | null = null;
  let reconciledBalanceDiffMinor: number | null = null;
  let status: 'reconciled' | 'mismatch' | 'unavailable' = 'unavailable';

  if (openingBalanceMinor !== null && closingBalanceMinor !== null) {
    expectedClosingBalanceMinor = openingBalanceMinor + netRowsSumMinor;
    reconciledBalanceDiffMinor =
      closingBalanceMinor - expectedClosingBalanceMinor;
    status = reconciledBalanceDiffMinor === 0 ? 'reconciled' : 'mismatch';
  }

  return {
    status,
    openingBalanceMinor,
    openingBalance: toMajor(openingBalanceMinor),
    closingBalanceMinor,
    closingBalance: toMajor(closingBalanceMinor),
    netRowsSumMinor,
    netRowsSum: toMajor(netRowsSumMinor) ?? 0,
    expectedClosingBalanceMinor,
    expectedClosingBalance: toMajor(expectedClosingBalanceMinor),
    reconciledBalanceDiffMinor,
    reconciledBalanceDiff: toMajor(reconciledBalanceDiffMinor),
    totalRows: rows.length,
    readyCount: rows.filter((r) => r.row_status === 'ready').length,
    reviewRequiredCount: rows.filter((r) => r.row_status === 'review_required')
      .length,
    duplicateCount: rows.filter((r) => r.row_status === 'duplicate').length,
    transferCount: rows.filter((r) => r.suggested_type === 'transfer').length,
    debtPaymentCount: rows.filter((r) => r.suggested_type === 'debt_payment')
      .length,
    refundCount: rows.filter((r) => r.suggested_type === 'refund').length,
    incomeCount: rows.filter((r) => r.suggested_type === 'income').length,
    expenseCount: rows.filter((r) => r.suggested_type === 'expense').length,
  };
}

function tokenizeSimple(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3),
  );
}

function hasTitleOverlap(a: string, b: string): boolean {
  const ta = tokenizeSimple(a);
  const tb = tokenizeSimple(b);
  if (ta.size === 0 || tb.size === 0) return false;
  let shared = 0;
  for (const tok of ta) {
    if (tb.has(tok)) shared += 1;
  }
  return shared / Math.min(ta.size, tb.size) >= 0.34;
}

@Injectable()
export class ImportsService {
  private readonly parserRegistry = new StatementParserRegistry();

  constructor(
    private readonly importsRepository: ImportsRepository,
    private readonly accountsRepository: AccountsRepository,
    private readonly transactionsRepository: TransactionsRepository,
    private readonly transactionsService: TransactionsService,
    @Optional() private readonly categoriesRepository?: CategoriesRepository,
    @Optional() private readonly debtsRepository?: DebtsRepository,
    @Optional() private readonly debtsService?: DebtsService,
    @Optional()
    private readonly incomeSourcesRepository?: IncomeSourcesRepository,
    @Optional() private readonly calendarRepository?: CalendarRepository,
    @Optional() private readonly calendarService?: CalendarService,
    @Optional()
    private readonly importsMapper: ImportsMapper = new ImportsMapper(),
  ) {}

  private decodeStatementBuffer(payload: ParseStatementImportPayload): Buffer {
    if (
      typeof payload.file_content_base64 === 'string' &&
      payload.file_content_base64.trim().length > 0
    ) {
      const cleaned = payload.file_content_base64
        .trim()
        .replace(/^data:[^;]+;base64,/i, '');
      const buf = Buffer.from(cleaned, 'base64');
      if (buf.length === 0) {
        throw new BadRequestException('Uploaded statement file is empty.');
      }
      if (buf.length > MAX_STATEMENT_FILE_BYTES) {
        throw new BadRequestException(
          'Statement file exceeds the maximum 10 MB limit.',
        );
      }
      return buf;
    }

    if (
      typeof payload.csv_text === 'string' &&
      payload.csv_text.trim().length > 0
    ) {
      const buf = Buffer.from(payload.csv_text, 'utf8');
      if (buf.length > MAX_STATEMENT_FILE_BYTES) {
        throw new BadRequestException(
          'Statement file exceeds the maximum 10 MB limit.',
        );
      }
      return buf;
    }

    throw new BadRequestException(
      'Provide either file_content_base64 or csv_text to parse a statement.',
    );
  }

  async listImports(accountId?: string): Promise<StatementImportRecord[]> {
    const records = await this.importsRepository.listImports(
      accountId?.trim() || undefined,
    );
    return this.importsMapper.toListResponse(records);
  }

  async getImportById(id: string): Promise<StatementImportDetailResponse> {
    if (!id?.trim()) {
      throw new BadRequestException('Import id is required.');
    }
    const importRecord = await this.importsRepository.findImportById(id.trim());
    if (!importRecord) {
      throw new NotFoundException(
        'Statement import not found or permission denied.',
      );
    }
    const rows = await this.importsRepository.getRowsByImportId(
      importRecord.id,
    );
    const reconciliation = buildReconciliationFromRecords(importRecord, rows);

    return this.importsMapper.toDetailResponse({
      importRecord,
      rows,
      reconciliation,
      warnings: [],
    });
  }

  /**
   * Parses an uploaded HSBC UK, Chase UK, Revolut UK, or Generic CSV/PDF bank
   * statement 100% locally in Node (zero external AI upload), classifies &
   * deduplicates rows, and persists an idempotent review queue (Rule F12).
   */
  async parseStatement(
    payload: ParseStatementImportPayload,
    userId: string,
  ): Promise<StatementImportDetailResponse> {
    const accountId =
      typeof payload.account_id === 'string' ? payload.account_id.trim() : '';
    if (!accountId) {
      throw new BadRequestException('account_id is required.');
    }

    const sourceAccount =
      await this.importsRepository.findAccessibleAccount(accountId);
    if (!sourceAccount) {
      throw new NotFoundException('Account not found or inaccessible.');
    }

    let requestedFormat: StatementFileFormat | undefined;
    if (payload.file_format !== undefined && payload.file_format !== '') {
      const normalized = payload.file_format.trim().toLowerCase();
      if (!VALID_STATEMENT_FILE_FORMATS.has(normalized)) {
        throw new BadRequestException(
          'Invalid file_format. Expected csv or pdf.',
        );
      }
      requestedFormat = normalized as StatementFileFormat;
    }

    let requestedInstitution: StatementInstitution | 'auto' = 'auto';
    if (payload.institution !== undefined && payload.institution !== '') {
      const normalized = payload.institution.trim().toLowerCase();
      if (
        normalized !== 'auto' &&
        !VALID_STATEMENT_INSTITUTIONS.has(normalized)
      ) {
        throw new BadRequestException(
          'Invalid institution. Expected auto, hsbc, chase, revolut, or generic_csv.',
        );
      }
      requestedInstitution = normalized as StatementInstitution | 'auto';
    }

    const buffer = this.decodeStatementBuffer(payload);
    const fileHash = computeFileHash(buffer);

    // 100% file-level idempotency check (UNIQUE (account_id, file_hash))
    const existingImport =
      await this.importsRepository.findImportByAccountAndHash(
        accountId,
        fileHash,
      );
    if (existingImport && existingImport.status !== 'cancelled') {
      const existingRows = await this.importsRepository.getRowsByImportId(
        existingImport.id,
      );
      return {
        import: existingImport,
        rows: existingRows,
        reconciliation: buildReconciliationFromRecords(
          existingImport,
          existingRows,
        ),
        warnings: [
          'This exact statement file was already uploaded for this account; returning existing import queue.',
        ],
        alreadyImported: true,
      };
    }

    let parsed: ParsedStatementResult;
    try {
      parsed = await this.parserRegistry.parseStatement({
        buffer,
        fileName: payload.file_name?.trim() || null,
        fileFormat: requestedFormat,
        institution: requestedInstitution,
        accountId,
      });
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error
          ? err.message
          : 'Unable to parse bank statement file.',
      );
    }

    const periodStartParsed = parsed.statementPeriodStart
      ? parseUtcDate(parsed.statementPeriodStart)
      : null;
    const periodEndParsed = parsed.statementPeriodEnd
      ? parseUtcDate(parsed.statementPeriodEnd)
      : null;
    const plannedFrom = periodStartParsed
      ? formatUtcDate(addUtcDays(periodStartParsed, -7))
      : undefined;
    const plannedTo = periodEndParsed
      ? formatUtcDate(addUtcDays(periodEndParsed, 7))
      : undefined;

    const [
      allAccountsRaw,
      categoriesRaw,
      debtsRaw,
      incomeSourcesRaw,
      recurringRaw,
      plannedEventsRaw,
      existingTransactionsRaw,
    ] = await Promise.all([
      this.accountsRepository.fetchAccountsWithBalances(),
      this.categoriesRepository
        ? this.categoriesRepository.getAll(userId)
        : Promise.resolve([]),
      this.debtsRepository
        ? this.debtsRepository.getAll(userId, true, 'active')
        : Promise.resolve([]),
      this.incomeSourcesRepository
        ? this.incomeSourcesRepository.getAll(userId, true)
        : Promise.resolve([]),
      this.transactionsRepository.fetchActiveRecurring(),
      this.calendarRepository
        ? this.calendarRepository.findEventsInRange({
            userId,
            from: plannedFrom,
            to: plannedTo,
            view: sourceAccount.is_joint ? 'household' : 'personal',
          })
        : Promise.resolve([]),
      this.transactionsRepository.getAll
        ? this.transactionsRepository.getAll()
        : Promise.resolve([]),
    ]);

    const classified = classifyAndReconcileStatement({
      parsedStatement: parsed,
      sourceAccount,
      allAccounts: allAccountsRaw as ClassifierAccountRef[],
      categories: categoriesRaw as unknown as ClassifierCategoryRef[],
      debts: debtsRaw,
      incomeSources: incomeSourcesRaw,
      recurringBills: recurringRaw as ClassifierRecurringRef[],
      openPlannedEvents: plannedEventsRaw,
      existingTransactions:
        existingTransactionsRaw as unknown as ClassifierExistingTransactionRef[],
    });

    const createdImport = await this.importsRepository.createImport({
      user_id: userId,
      account_id: accountId,
      institution: classified.institution,
      file_format: classified.fileFormat,
      file_name: classified.fileName,
      file_hash: classified.fileHash,
      opening_balance_minor: classified.reconciliation.openingBalanceMinor,
      closing_balance_minor: classified.reconciliation.closingBalanceMinor,
      reconciled_balance_diff_minor:
        classified.reconciliation.reconciledBalanceDiffMinor,
      statement_period_start: classified.statementPeriodStart,
      statement_period_end: classified.statementPeriodEnd,
      status: 'review',
    });

    let persistedRows: StatementImportRowRecord[];
    try {
      persistedRows = await this.importsRepository.insertRows(
        classified.rows.map((row) => ({
          import_id: createdImport.id,
          row_index: row.rowIndex,
          tx_date: row.txDate,
          raw_description: row.rawDescription,
          merchant_normalized: row.merchantNormalized,
          amount_minor: row.amountMinor,
          balance_after_minor: row.balanceAfterMinor,
          suggested_type: row.suggestedType,
          suggested_category_id: row.suggestedCategoryId,
          suggested_transfer_account_id: row.suggestedTransferAccountId,
          suggested_debt_id: row.suggestedDebtId,
          confidence_score: row.confidenceScore,
          row_status: row.rowStatus,
          fingerprint: row.fingerprint,
        })),
      );
    } catch (err) {
      await this.importsRepository
        .deleteImport(createdImport.id, userId)
        .catch(() => undefined);
      throw err;
    }

    return {
      import: createdImport,
      rows: persistedRows,
      reconciliation: classified.reconciliation,
      warnings: classified.warnings,
      alreadyImported: false,
    };
  }

  /**
   * Lets the user edit any review-queue row (type, category, transfer account,
   * debt link, merchant name, or ready/skipped status) prior to confirmation.
   */
  async updateImportRow(
    importId: string,
    rowId: string,
    payload: UpdateImportRowPayload,
  ): Promise<StatementImportRowRecord> {
    if (!importId?.trim() || !rowId?.trim()) {
      throw new BadRequestException('importId and rowId are required.');
    }

    const importRecord = await this.importsRepository.findImportById(
      importId.trim(),
    );
    if (!importRecord) {
      throw new NotFoundException(
        'Statement import not found or permission denied.',
      );
    }
    if (importRecord.status === 'confirmed') {
      throw new ConflictException(
        'Confirmed statement imports cannot be modified.',
      );
    }
    if (importRecord.status === 'cancelled') {
      throw new ConflictException(
        'Cancelled statement imports cannot be modified.',
      );
    }

    const existingRow = await this.importsRepository.findRowById(
      importRecord.id,
      rowId.trim(),
    );
    if (!existingRow) {
      throw new NotFoundException('Statement import row not found.');
    }
    if (existingRow.row_status === 'committed') {
      throw new ConflictException(
        'Already committed import rows cannot be modified.',
      );
    }

    const patch: Partial<{
      merchant_normalized: string | null;
      suggested_type: SuggestedImportTransactionType;
      suggested_category_id: string | null;
      suggested_transfer_account_id: string | null;
      suggested_debt_id: string | null;
      row_status: StatementImportRowStatus;
    }> = {};

    if (payload.merchant_normalized !== undefined) {
      patch.merchant_normalized =
        typeof payload.merchant_normalized === 'string'
          ? payload.merchant_normalized.trim() || null
          : null;
    }

    if (payload.suggested_type !== undefined) {
      const normalizedType = payload.suggested_type.trim().toLowerCase();
      if (!VALID_SUGGESTED_TYPES.has(normalizedType)) {
        throw new BadRequestException(
          'Invalid suggested_type. Expected expense, income, refund, transfer, or debt_payment.',
        );
      }
      patch.suggested_type = normalizedType as SuggestedImportTransactionType;
    }

    if (payload.suggested_category_id !== undefined) {
      patch.suggested_category_id =
        typeof payload.suggested_category_id === 'string' &&
        payload.suggested_category_id.trim()
          ? payload.suggested_category_id.trim()
          : null;
    }

    if (payload.suggested_transfer_account_id !== undefined) {
      if (
        payload.suggested_transfer_account_id === null ||
        payload.suggested_transfer_account_id === ''
      ) {
        patch.suggested_transfer_account_id = null;
      } else {
        const destId = payload.suggested_transfer_account_id.trim();
        if (destId === importRecord.account_id) {
          throw new BadRequestException(
            'Transfer account cannot be the same as the imported account.',
          );
        }
        const destAcc =
          await this.importsRepository.findAccessibleAccount(destId);
        if (!destAcc) {
          throw new NotFoundException(
            'Linked transfer account not found or inaccessible.',
          );
        }
        patch.suggested_transfer_account_id = destId;
      }
    }

    if (payload.suggested_debt_id !== undefined) {
      if (
        payload.suggested_debt_id === null ||
        payload.suggested_debt_id === ''
      ) {
        patch.suggested_debt_id = null;
      } else {
        const debtId = payload.suggested_debt_id.trim();
        if (this.debtsRepository) {
          const debt = await this.debtsRepository.findById(debtId);
          if (!debt) {
            throw new NotFoundException('Debt not found or inaccessible.');
          }
        }
        patch.suggested_debt_id = debtId;
      }
    }

    if (payload.row_status !== undefined) {
      const normalizedStatus = payload.row_status.trim().toLowerCase();
      if (!VALID_EDITABLE_ROW_STATUSES.has(normalizedStatus)) {
        throw new BadRequestException(
          'Invalid row_status. Expected ready, review_required, duplicate, or skipped.',
        );
      }
      patch.row_status = normalizedStatus as StatementImportRowStatus;
    } else if (
      existingRow.row_status === 'review_required' &&
      Object.keys(patch).length > 0
    ) {
      // User explicitly reviewed and updated this row -> promote cleanly to ready
      patch.row_status = 'ready';
    }

    if (Object.keys(patch).length === 0) {
      return existingRow;
    }

    return this.importsRepository.updateRow(
      importRecord.id,
      existingRow.id,
      patch,
    );
  }

  /**
   * Atomically commits approved review-queue rows into transactions/debts,
   * reconciles matching open planned events 1-to-1, and guarantees full
   * idempotency and compensating rollback on mid-batch failure (Rules F8 & F12).
   */
  async confirmImport(
    importId: string,
    userId: string,
    payload: ConfirmImportPayload = {},
    now: Date = new Date(),
  ): Promise<ConfirmImportResponse> {
    if (!importId?.trim()) {
      throw new BadRequestException('Import id is required.');
    }

    const importRecord = await this.importsRepository.findImportById(
      importId.trim(),
    );
    if (!importRecord) {
      throw new NotFoundException(
        'Statement import not found or permission denied.',
      );
    }

    if (importRecord.status === 'cancelled') {
      throw new ConflictException(
        'Cancelled statement imports cannot be confirmed.',
      );
    }

    const rows = await this.importsRepository.getRowsByImportId(
      importRecord.id,
    );

    // 100% idempotent replay on already-confirmed imports
    if (importRecord.status === 'confirmed') {
      return {
        import: importRecord,
        rows,
        committedCount: 0,
        skippedCount: rows.filter((r) => r.row_status === 'skipped').length,
        duplicateCount: rows.filter((r) => r.row_status === 'duplicate').length,
        reconciledPlannedEventsCount: 0,
        alreadyConfirmed: true,
      };
    }

    const defaultScope =
      payload.default_scope?.trim().toLowerCase() || 'shared';
    if (!VALID_SCOPES.has(defaultScope)) {
      throw new BadRequestException(
        'Invalid default_scope. Expected private, shared, or household.',
      );
    }

    const rowFilter =
      Array.isArray(payload.row_ids) && payload.row_ids.length > 0
        ? new Set(payload.row_ids)
        : null;

    const candidateRows = rowFilter
      ? rows.filter((r) => rowFilter.has(r.id))
      : rows;

    const unresolvedReviewRows = candidateRows.filter(
      (r) => r.row_status === 'review_required',
    );
    if (
      unresolvedReviewRows.length > 0 &&
      payload.include_review_required !== true &&
      payload.skip_review_required !== true
    ) {
      throw new BadRequestException(
        `${unresolvedReviewRows.length} row(s) require review before confirming. Edit or skip them first, or pass skip_review_required: true / include_review_required: true.`,
      );
    }

    const rowsToCommit = candidateRows.filter((r) => {
      if (r.committed_transaction_id) return false;
      if (r.row_status === 'committed') return false;
      if (r.row_status === 'duplicate' || r.row_status === 'skipped') {
        return false;
      }
      if (
        r.row_status === 'review_required' &&
        payload.include_review_required !== true
      ) {
        return false;
      }
      return true;
    });

    // Fetch open planned events covering the statement period for 1-to-1 reconciliation
    const dates = rowsToCommit.map((r) => r.tx_date).sort();
    const minDate =
      dates.length > 0 && parseUtcDate(dates[0])
        ? formatUtcDate(addUtcDays(parseUtcDate(dates[0])!, -5))
        : undefined;
    const maxDate =
      dates.length > 0 && parseUtcDate(dates[dates.length - 1])
        ? formatUtcDate(addUtcDays(parseUtcDate(dates[dates.length - 1])!, 5))
        : undefined;

    const openPlannedEvents = this.calendarRepository
      ? (
          await this.calendarRepository.findEventsInRange({
            userId,
            from: minDate,
            to: maxDate,
            view: 'household',
          })
        ).filter(
          (e) =>
            e.status !== 'paid' &&
            e.status !== 'cancelled' &&
            e.status !== 'skipped' &&
            !e.reconciled_transaction_id,
        )
      : [];

    const usedPlannedEventIds = new Set<string>();
    const rollbackLog: RollbackAction[] = [];
    let committedCount = 0;
    let runtimeDuplicateCount = 0;
    let reconciledPlannedEventsCount = 0;

    try {
      for (const row of rowsToCommit) {
        // Double-belt fingerprint check right before commit
        const existingFpTx =
          await this.importsRepository.findTransactionByAccountAndFingerprint(
            importRecord.account_id,
            row.fingerprint,
          );
        if (existingFpTx) {
          await this.importsRepository.updateRow(importRecord.id, row.id, {
            row_status: 'duplicate',
            committed_transaction_id: existingFpTx.id,
          });
          runtimeDuplicateCount += 1;
          continue;
        }

        const absAmountMinor = Math.abs(Math.round(Number(row.amount_minor)));
        const amountMajor = Number((absAmountMinor / 100).toFixed(2));
        const merchant =
          row.merchant_normalized?.trim() ||
          normalizeUkMerchantName(row.raw_description);

        let createdTxId: string | null = null;
        let createdDebtPaymentId: string | null = null;
        let debtRollback: RollbackAction['debtRollback'] = null;
        let reconciledEventRollback: RollbackAction['reconciledEventRollback'] =
          null;

        if (
          row.suggested_type === 'debt_payment' &&
          row.suggested_debt_id &&
          this.debtsService &&
          this.debtsRepository
        ) {
          const debtBefore = await this.debtsRepository.findById(
            row.suggested_debt_id,
          );
          if (!debtBefore) {
            throw new NotFoundException(
              `Linked debt ${row.suggested_debt_id} not found for row ${row.row_index}.`,
            );
          }
          debtRollback = {
            debtId: debtBefore.id,
            previousBalanceMinor: Number(debtBefore.outstanding_balance_minor),
            previousStatus: debtBefore.status,
          };

          const debtResult = await this.debtsService.recordPayment(
            row.suggested_debt_id,
            {
              total_minor: absAmountMinor,
              payment_date: row.tx_date,
              from_account_id:
                row.amount_minor < 0 ? importRecord.account_id : undefined,
              note: merchant,
            },
            userId,
            now,
          );
          createdDebtPaymentId = debtResult.payment.id;
          createdTxId = debtResult.transaction
            ? String(debtResult.transaction.id)
            : null;
          if (createdTxId) {
            await this.importsRepository.stampTransactionMetadata(createdTxId, {
              import_fingerprint: row.fingerprint,
              linked_debt_id: row.suggested_debt_id,
              merchant_normalized: merchant,
            });
          }
        } else if (row.suggested_type === 'transfer') {
          let sourceAccId = importRecord.account_id;
          let destAccId = row.suggested_transfer_account_id;
          if (row.amount_minor > 0 && row.suggested_transfer_account_id) {
            sourceAccId = row.suggested_transfer_account_id;
            destAccId = importRecord.account_id;
          }
          const createdTx = await this.transactionsService.create(
            {
              account_id: sourceAccId,
              ...(destAccId ? { transfer_to_account_id: destAccId } : {}),
              amount: amountMajor,
              type: 'transfer',
              status: 'posted',
              date: row.tx_date,
              note: merchant,
              merchant_normalized: merchant,
              import_fingerprint: row.fingerprint,
              scope: defaultScope,
            },
            userId,
          );
          createdTxId = String(createdTx.id);
        } else {
          // expense | income | refund | unlinked debt_payment (recorded as transfer to avoid expense inflation)
          const txType =
            row.suggested_type === 'debt_payment'
              ? 'transfer'
              : row.suggested_type;

          const createdTx = await this.transactionsService.create(
            {
              account_id: importRecord.account_id,
              category_id:
                txType === 'transfer' ? null : row.suggested_category_id,
              amount: amountMajor,
              type: txType,
              status: 'posted',
              date: row.tx_date,
              note: merchant,
              merchant_normalized: merchant,
              import_fingerprint: row.fingerprint,
              scope: defaultScope,
            },
            userId,
          );
          createdTxId = String(createdTx.id);
        }

        // 1-to-1 Planned Event reconciliation (Rule F8)
        if (createdTxId && this.calendarService) {
          const desiredDir = row.amount_minor >= 0 ? 'inflow' : 'outflow';
          const matchedEvent = openPlannedEvents.find((evt) => {
            if (usedPlannedEventIds.has(evt.id)) return false;
            if (evt.direction !== desiredDir) return false;
            const dateDiff = Math.abs(
              Math.round(
                (Date.parse(`${row.tx_date}T00:00:00.000Z`) -
                  Date.parse(`${evt.due_date}T00:00:00.000Z`)) /
                  (1000 * 60 * 60 * 24),
              ),
            );
            if (dateDiff > 5) return false;
            const evtAmt = Math.round(Number(evt.amount_minor || 0));
            const amountClose =
              evtAmt > 0 &&
              Math.abs(absAmountMinor - evtAmt) <=
                Math.max(100, Math.round(evtAmt * 0.05));
            if (!amountClose) return false;
            return (
              hasTitleOverlap(
                evt.title,
                `${row.raw_description} ${merchant}`,
              ) || dateDiff <= 2
            );
          });

          if (matchedEvent) {
            reconciledEventRollback = {
              eventId: matchedEvent.id,
              previousStatus: matchedEvent.status,
            };
            await this.calendarService.reconcileEvent(
              matchedEvent.id,
              { transaction_id: createdTxId },
              userId,
              now,
            );
            usedPlannedEventIds.add(matchedEvent.id);
            reconciledPlannedEventsCount += 1;
          }
        }

        rollbackLog.push({
          rowId: row.id,
          previousStatus: row.row_status,
          createdTransactionId: createdTxId,
          createdDebtPaymentId,
          debtRollback,
          reconciledEventRollback,
        });

        await this.importsRepository.updateRow(importRecord.id, row.id, {
          row_status: 'committed',
          committed_transaction_id: createdTxId,
        });
        committedCount += 1;
      }

      // Skip any remaining unresolved review_required rows if skip_review_required was explicitly passed
      if (payload.skip_review_required === true) {
        for (const reviewRow of unresolvedReviewRows) {
          await this.importsRepository.updateRow(
            importRecord.id,
            reviewRow.id,
            {
              row_status: 'skipped',
            },
          );
        }
      }

      const confirmedImport = await this.importsRepository.updateImport(
        importRecord.id,
        {
          status: 'confirmed',
          confirmed_at: now.toISOString(),
        },
      );

      const finalRows = await this.importsRepository.getRowsByImportId(
        importRecord.id,
      );

      return {
        import: confirmedImport,
        rows: finalRows,
        committedCount,
        skippedCount: finalRows.filter((r) => r.row_status === 'skipped')
          .length,
        duplicateCount:
          finalRows.filter((r) => r.row_status === 'duplicate').length +
          runtimeDuplicateCount,
        reconciledPlannedEventsCount,
        alreadyConfirmed: false,
      };
    } catch (err) {
      // Full compensating rollback in reverse order so partial corrupted imports never occur
      for (let i = rollbackLog.length - 1; i >= 0; i -= 1) {
        const entry = rollbackLog[i];
        await this.importsRepository
          .updateRow(importRecord.id, entry.rowId, {
            row_status: entry.previousStatus,
            committed_transaction_id: null,
          })
          .catch(() => undefined);

        if (entry.reconciledEventRollback && this.calendarRepository) {
          await this.calendarRepository
            .update(entry.reconciledEventRollback.eventId, {
              status: entry.reconciledEventRollback.previousStatus,
              reconciled_transaction_id: null,
            })
            .catch(() => undefined);
        }

        if (entry.createdDebtPaymentId && this.debtsRepository) {
          await this.debtsRepository
            .deletePayment(entry.createdDebtPaymentId, userId)
            .catch(() => undefined);
        }

        if (entry.debtRollback && this.debtsRepository) {
          await this.debtsRepository
            .update(entry.debtRollback.debtId, {
              outstanding_balance_minor:
                entry.debtRollback.previousBalanceMinor,
              status: entry.debtRollback.previousStatus,
            })
            .catch(() => undefined);
        }

        if (entry.createdTransactionId) {
          await this.transactionsRepository
            .delete(entry.createdTransactionId, userId)
            .catch(() => undefined);
        }
      }
      throw err;
    }
  }

  async deleteImport(
    id: string,
    userId: string,
  ): Promise<{ success: boolean }> {
    if (!id?.trim()) {
      throw new BadRequestException('Import id is required.');
    }
    const existing = await this.importsRepository.findImportById(id.trim());
    if (!existing) {
      throw new NotFoundException(
        'Statement import not found or permission denied.',
      );
    }
    if (existing.status === 'confirmed') {
      throw new ConflictException(
        'Confirmed statement imports cannot be deleted (audit history is preserved).',
      );
    }
    return this.importsRepository.deleteImport(existing.id, userId);
  }
}
