import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  REDACTED_VALUE,
  redactPayload,
} from 'src/middleware/request-logger.middleware';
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
import { ImportsService } from 'src/services/imports/imports.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';

const USER_ID = 'user-eduardo';

function buildSyntheticPdfBuffer(lines: string[]): Buffer {
  const escaped = lines.map((line) =>
    line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'),
  );
  const streamOps = [
    'BT',
    '/F1 10 Tf',
    ...escaped.map(
      (line, idx) => `1 0 0 1 40 ${760 - idx * 16} Tm (${line}) Tj`,
    ),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamOps, 'latin1')} >>\nstream\n${streamOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

function buildMockHarness() {
  let savedImport: StatementImportRecord | null = null;
  let savedRows: StatementImportRowRecord[] = [];
  let rowSeq = 1;
  let txSeq = 1;

  const importsRepository = {
    findAccessibleAccount: jest.fn().mockImplementation((id: string) => {
      if (id === 'acc-hsbc') {
        return Promise.resolve({
          id: 'acc-hsbc',
          user_id: USER_ID,
          name: 'HSBC Main',
          type: 'checking',
          account_purpose: 'spending',
          institution: 'hsbc',
          is_joint: false,
        });
      }
      if (id === 'acc-chase') {
        return Promise.resolve({
          id: 'acc-chase',
          user_id: USER_ID,
          name: 'Chase Savings',
          type: 'savings',
          account_purpose: 'emergency_fund',
          institution: 'chase',
          is_joint: false,
        });
      }
      if (id === 'acc-revolut') {
        return Promise.resolve({
          id: 'acc-revolut',
          user_id: USER_ID,
          name: 'Revolut Travel',
          type: 'checking',
          account_purpose: 'spending',
          institution: 'revolut',
          is_joint: false,
        });
      }
      return Promise.resolve(null);
    }),
    listImports: jest
      .fn()
      .mockImplementation(() =>
        Promise.resolve(savedImport ? [savedImport] : []),
      ),
    findImportById: jest
      .fn()
      .mockImplementation((id: string) =>
        Promise.resolve(
          savedImport && savedImport.id === id ? savedImport : null,
        ),
      ),
    findImportByAccountAndHash: jest
      .fn()
      .mockImplementation((accId: string, hash: string) =>
        Promise.resolve(
          savedImport &&
            savedImport.account_id === accId &&
            savedImport.file_hash === hash
            ? savedImport
            : null,
        ),
      ),
    createImport: jest.fn().mockImplementation((payload) => {
      savedImport = {
        ...payload,
        id: 'imp-1',
        created_at: '2026-08-31T10:00:00.000Z',
        confirmed_at: null,
      };
      return Promise.resolve(savedImport);
    }),
    updateImport: jest.fn().mockImplementation((_id, patch) => {
      savedImport = { ...savedImport!, ...patch };
      return Promise.resolve(savedImport);
    }),
    deleteImport: jest.fn().mockImplementation(() => {
      savedImport = null;
      savedRows = [];
      return Promise.resolve({ success: true });
    }),
    insertRows: jest.fn().mockImplementation((rows) => {
      savedRows = rows.map((r: Record<string, unknown>) => ({
        ...r,
        id: `row-${rowSeq++}`,
        committed_transaction_id: null,
      })) as StatementImportRowRecord[];
      return Promise.resolve(savedRows);
    }),
    getRowsByImportId: jest
      .fn()
      .mockImplementation(() => Promise.resolve([...savedRows])),
    findRowById: jest
      .fn()
      .mockImplementation((_impId: string, rowId: string) =>
        Promise.resolve(savedRows.find((r) => r.id === rowId) ?? null),
      ),
    updateRow: jest
      .fn()
      .mockImplementation((_impId: string, rowId: string, patch) => {
        const idx = savedRows.findIndex((r) => r.id === rowId);
        savedRows[idx] = { ...savedRows[idx], ...patch };
        return Promise.resolve(savedRows[idx]);
      }),
    findTransactionByAccountAndFingerprint: jest.fn().mockResolvedValue(null),
    stampTransactionMetadata: jest.fn().mockResolvedValue(undefined),
  } as unknown as ImportsRepository;

  const accountsRepository = {
    fetchAccountsWithBalances: jest.fn().mockResolvedValue([
      {
        id: 'acc-hsbc',
        name: 'HSBC Main',
        type: 'checking',
        account_purpose: 'spending',
        institution: 'hsbc',
      },
      {
        id: 'acc-chase',
        name: 'Chase Savings',
        type: 'savings',
        account_purpose: 'emergency_fund',
        institution: 'chase',
      },
      {
        id: 'acc-revolut',
        name: 'Revolut Travel',
        type: 'checking',
        account_purpose: 'spending',
        institution: 'revolut',
      },
    ]),
  } as unknown as AccountsRepository;

  const categoriesRepository = {
    getAll: jest.fn().mockResolvedValue([
      { id: 'cat-groceries', name: 'Groceries', type: 'expense' },
      { id: 'cat-bills', name: 'Bills & Utilities', type: 'expense' },
      { id: 'cat-dining', name: 'Dining Out', type: 'expense' },
      { id: 'cat-salary', name: 'Salary', type: 'income' },
    ]),
  } as unknown as CategoriesRepository;

  const debtsRepository = {
    getAll: jest.fn().mockResolvedValue([
      {
        id: 'debt-barclaycard',
        creditor: 'Barclaycard',
        debt_type: 'credit_card',
        linked_account_id: null,
        agreed_monthly_payment_minor: 20000,
        min_monthly_payment_minor: 5000,
        outstanding_balance_minor: 150000,
        status: 'active',
      },
    ]),
    findById: jest.fn().mockResolvedValue({
      id: 'debt-barclaycard',
      creditor: 'Barclaycard',
      outstanding_balance_minor: 150000,
      status: 'active',
    }),
    update: jest.fn().mockResolvedValue({}),
    deletePayment: jest.fn().mockResolvedValue({ success: true }),
  } as unknown as DebtsRepository;

  const debtsService = {
    recordPayment: jest.fn().mockImplementation(() => {
      const id = `tx-debt-${txSeq++}`;
      return Promise.resolve({
        debt: { id: 'debt-barclaycard', outstanding_balance_minor: 130000 },
        payment: { id: 'pay-1' },
        transaction: { id },
      });
    }),
  } as unknown as DebtsService;

  const incomeSourcesRepository = {
    getAll: jest.fn().mockResolvedValue([
      {
        id: 'inc-salary',
        name: 'Acme Tech Salary',
        expected_amount_minor: 244000,
        payday_day: 25,
        is_active: true,
      },
    ]),
  } as unknown as IncomeSourcesRepository;

  const transactionsRepository = {
    fetchActiveRecurring: jest.fn().mockResolvedValue([
      {
        id: 'rec-octopus',
        note: 'Octopus Energy',
        amount: 142.5,
        category_id: 'cat-bills',
        type: 'expense',
        is_active: true,
      },
    ]),
    getAll: jest.fn().mockResolvedValue([]),
    delete: jest.fn().mockResolvedValue({ success: true }),
  } as unknown as TransactionsRepository;

  const transactionsService = {
    create: jest.fn().mockImplementation((body: Record<string, unknown>) =>
      Promise.resolve({
        ...body,
        id: `tx-created-${txSeq++}`,
      }),
    ),
  } as unknown as TransactionsService;

  const calendarRepository = {
    findEventsInRange: jest.fn().mockResolvedValue([
      {
        id: 'evt-octopus-aug',
        title: 'Octopus Energy Direct Debit',
        direction: 'outflow',
        amount_minor: 14250,
        due_date: '2026-08-05',
        status: 'planned',
        category_id: 'cat-bills',
        reconciled_transaction_id: null,
      },
    ]),
    update: jest.fn().mockResolvedValue({}),
  } as unknown as CalendarRepository;

  const calendarService = {
    reconcileEvent: jest.fn().mockResolvedValue({
      event: { id: 'evt-octopus-aug', status: 'paid' },
      alreadyReconciled: false,
    }),
  } as unknown as CalendarService;

  const service = new ImportsService(
    importsRepository,
    accountsRepository,
    transactionsRepository,
    transactionsService,
    categoriesRepository,
    debtsRepository,
    debtsService,
    incomeSourcesRepository,
    calendarRepository,
    calendarService,
  );

  return {
    service,
    importsRepository,
    transactionsService,
    transactionsRepository,
    debtsService,
    debtsRepository,
    calendarService,
    calendarRepository,
  };
}

describe('ImportsModule Review Queue & Idempotent Confirmation API (Milestone 8.3)', () => {
  it('redacts raw bank statement payloads in RequestLoggerMiddleware (Rule F18)', () => {
    const redacted = redactPayload({
      account_id: 'acc-hsbc',
      file_name: 'statement.pdf',
      file_content_base64: 'JVBERi0xLjQgc2VjcmV0LWJhbmtzdGF0ZW1lbnQ=',
      csv_text: '14/08/2026,TESCO,-45.20',
    }) as Record<string, unknown>;

    expect(redacted.account_id).toBe('acc-hsbc');
    expect(redacted.file_name).toBe('statement.pdf');
    expect(redacted.file_content_base64).toBe(REDACTED_VALUE);
    expect(redacted.csv_text).toBe(REDACTED_VALUE);
  });

  it('parses anonymized HSBC CSV & PDF, Chase CSV, and Revolut CSV locally with idempotent re-upload', async () => {
    // 1. HSBC PDF (base64)
    const hsbcHarness = buildMockHarness();
    const pdfBuf = buildSyntheticPdfBuffer([
      'HSBC UK Bank plc',
      'Date  Payment type and details  Paid out  Paid in  Balance',
      '01 Aug 26  BALANCE BROUGHT FORWARD  1,000.00',
      '05 Aug 26  DD OCTOPUS ENERGY  142.50  857.50',
      '25 Aug 26  CR ACME TECH LTD SALARY  2,440.00  3,297.50',
      '31 Aug 26  BALANCE CARRIED FORWARD  3,297.50',
    ]);

    const firstParse = await hsbcHarness.service.parseStatement(
      {
        account_id: 'acc-hsbc',
        file_name: 'hsbc-aug.pdf',
        file_content_base64: pdfBuf.toString('base64'),
      },
      USER_ID,
    );

    expect(firstParse.alreadyImported).toBe(false);
    expect(firstParse.import.institution).toBe('hsbc');
    expect(firstParse.import.file_format).toBe('pdf');
    expect(firstParse.reconciliation.status).toBe('reconciled');
    expect(firstParse.reconciliation.reconciledBalanceDiffMinor).toBe(0);
    expect(firstParse.rows).toHaveLength(2);

    // Re-uploading the exact same PDF returns the existing queue idempotently (zero duplicate DB inserts!)
    const secondParse = await hsbcHarness.service.parseStatement(
      {
        account_id: 'acc-hsbc',
        file_name: 'hsbc-aug-copy.pdf',
        file_content_base64: pdfBuf.toString('base64'),
      },
      USER_ID,
    );
    expect(secondParse.alreadyImported).toBe(true);
    expect(secondParse.import.id).toBe(firstParse.import.id);
    expect(hsbcHarness.importsRepository.createImport).toHaveBeenCalledTimes(1);

    // 2. Chase UK CSV
    const chaseHarness = buildMockHarness();
    const chaseParsed = await chaseHarness.service.parseStatement(
      {
        account_id: 'acc-chase',
        file_name: 'chase-aug.csv',
        csv_text: [
          'Date,Transaction Description,Transaction Type,Amount (GBP),Currency,Balance',
          '2026-08-02,Interest Paid,Interest,8.42,GBP,1508.42',
          '2026-08-04,Tesco Express,Purchase,-24.50,GBP,1483.92',
        ].join('\n'),
      },
      USER_ID,
    );
    expect(chaseParsed.import.institution).toBe('chase');
    expect(chaseParsed.rows).toHaveLength(2);
    expect(chaseParsed.reconciliation.status).toBe('reconciled');

    // 3. Revolut UK CSV
    const revolutHarness = buildMockHarness();
    const revolutParsed = await revolutHarness.service.parseStatement(
      {
        account_id: 'acc-revolut',
        file_name: 'revolut-aug.csv',
        csv_text: [
          'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
          'TOPUP,Current,2026-08-01 08:00:00,2026-08-01 08:00:01,Transfer From HSBC Main,200.00,0.00,GBP,COMPLETED,500.00',
          'CARD_PAYMENT,Current,2026-08-03 12:00:00,2026-08-03 12:00:05,Costa Coffee,-4.20,0.00,GBP,COMPLETED,495.80',
        ].join('\n'),
      },
      USER_ID,
    );
    expect(revolutParsed.import.institution).toBe('revolut');
    expect(revolutParsed.rows[0].suggested_type).toBe('transfer');
    expect(revolutParsed.rows[0].suggested_transfer_account_id).toBe(
      'acc-hsbc',
    );
    expect(revolutParsed.rows[1].suggested_category_id).toBe('cat-dining');
  });

  it('enforces review_required gate, supports PATCH row overrides, commits atomically with 1-to-1 reconciliation, and replays idempotently', async () => {
    const harness = buildMockHarness();
    const hsbcCsv = [
      'Date,Description,Paid out,Paid in,Balance',
      '05/08/2026,"DD OCTOPUS ENERGY LTD",142.50,,1857.50',
      '10/08/2026,"TFR TO CHASE SAVINGS",500.00,,1357.50',
      '12/08/2026,"BP BARCLAYCARD PAYMENT",200.00,,1157.50',
      '15/08/2026,"UNKNOWN CORNER SHOP 99",18.50,,1139.00',
      '25/08/2026,"CR ACME TECH LTD SALARY",,2440.00,3579.00',
    ].join('\n');

    const parsed = await harness.service.parseStatement(
      {
        account_id: 'acc-hsbc',
        file_name: 'hsbc-full.csv',
        csv_text: hsbcCsv,
      },
      USER_ID,
    );

    const unknownRow = parsed.rows.find((r) =>
      r.raw_description.includes('UNKNOWN CORNER SHOP'),
    )!;
    expect(unknownRow.row_status).toBe('review_required');

    // Confirming while review_required row is unresolved MUST reject with 400
    await expect(
      harness.service.confirmImport(parsed.import.id, USER_ID, {}),
    ).rejects.toThrow(BadRequestException);

    // Resolve unknown row via PATCH -> promotes review_required to ready cleanly
    const updatedRow = await harness.service.updateImportRow(
      parsed.import.id,
      unknownRow.id,
      {
        merchant_normalized: 'Corner Shop',
        suggested_category_id: 'cat-groceries',
      },
    );
    expect(updatedRow.row_status).toBe('ready');
    expect(updatedRow.suggested_category_id).toBe('cat-groceries');

    // Now confirm commits all 5 rows (2 expenses + 1 transfer + 1 debt_payment + 1 income) and reconciles Octopus Energy planned event 1-to-1!
    const confirmed = await harness.service.confirmImport(
      parsed.import.id,
      USER_ID,
      {},
      new Date('2026-08-31T12:00:00.000Z'),
    );

    expect(confirmed.alreadyConfirmed).toBe(false);
    expect(confirmed.committedCount).toBe(5);
    expect(confirmed.reconciledPlannedEventsCount).toBe(1);
    expect(confirmed.import.status).toBe('confirmed');
    expect(harness.debtsService.recordPayment).toHaveBeenCalledTimes(1);
    expect(harness.calendarService.reconcileEvent).toHaveBeenCalledTimes(1);
    expect(harness.transactionsService.create).toHaveBeenCalledTimes(4);

    // Editing a row on a confirmed import MUST reject with 409 Conflict
    await expect(
      harness.service.updateImportRow(parsed.import.id, unknownRow.id, {
        merchant_normalized: 'Should Fail',
      }),
    ).rejects.toThrow(ConflictException);

    // Replaying confirm MUST be 100% idempotent (0 new transactions!)
    const replayed = await harness.service.confirmImport(
      parsed.import.id,
      USER_ID,
      {},
    );
    expect(replayed.alreadyConfirmed).toBe(true);
    expect(replayed.committedCount).toBe(0);
    expect(harness.transactionsService.create).toHaveBeenCalledTimes(4);
  });

  it('executes full compensating rollback if a downstream write fails mid-batch during confirm', async () => {
    const harness = buildMockHarness();
    const parsed = await harness.service.parseStatement(
      {
        account_id: 'acc-hsbc',
        file_name: 'hsbc-rollback.csv',
        csv_text: [
          'Date,Description,Paid out,Paid in,Balance',
          '05/08/2026,"DD OCTOPUS ENERGY LTD",142.50,,1857.50',
          '12/08/2026,"BP BARCLAYCARD PAYMENT",200.00,,1657.50',
          '25/08/2026,"CR ACME TECH LTD SALARY",,2440.00,4097.50',
        ].join('\n'),
      },
      USER_ID,
    );

    // Fail on the 2nd TransactionsService.create call (Salary row, after Octopus + Barclaycard already ran)
    (harness.transactionsService.create as jest.Mock)
      .mockResolvedValueOnce({ id: 'tx-octopus-1' })
      .mockRejectedValueOnce(new Error('Simulated DB write failure'));

    await expect(
      harness.service.confirmImport(parsed.import.id, USER_ID, {}),
    ).rejects.toThrow('Simulated DB write failure');

    // Compensating rollback deleted created tx, deleted debt payment, restored debt balance, and reverted planned event!
    expect(harness.transactionsRepository.delete).toHaveBeenCalledWith(
      'tx-octopus-1',
      USER_ID,
    );
    expect(harness.debtsRepository.deletePayment).toHaveBeenCalledWith(
      'pay-1',
      USER_ID,
    );
    expect(harness.debtsRepository.update).toHaveBeenCalledWith(
      'debt-barclaycard',
      expect.objectContaining({
        outstanding_balance_minor: 150000,
        status: 'active',
      }),
    );
    expect(harness.calendarRepository.update).toHaveBeenCalledWith(
      'evt-octopus-aug',
      expect.objectContaining({
        status: 'planned',
        reconciled_transaction_id: null,
      }),
    );
  });
});
