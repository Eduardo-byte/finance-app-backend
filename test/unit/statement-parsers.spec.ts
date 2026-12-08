import * as fs from 'fs';
import * as path from 'path';
import {
  computeFileHash,
  extractPdfTextLocally,
  parseCsvRows,
  parseDynamicBankPdf,
  parseUkDateToIso,
  parseUkMoneyToMinor,
  StatementParserRegistry,
} from 'src/utils/statement-parsers';

/**
 * Generates a valid, uncompressed, single-page PDF 1.4 Buffer locally in memory
 * containing the provided lines so unit tests exercise real %PDF- parsing via
 * extractPdfTextLocally() with zero external files or network calls.
 */
function buildSyntheticPdfBuffer(lines: string[]): Buffer {
  const escapedLines = lines.map((line) =>
    line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'),
  );

  const streamOps = [
    'BT',
    '/F1 10 Tf',
    ...escapedLines.map((line, idx) => {
      const y = 760 - idx * 16;
      return `1 0 0 1 40 ${y} Tm (${line}) Tj`;
    }),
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
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

describe('Statement Imports Schema & Local Parser Registry (Milestone 8.1)', () => {
  const registry = new StatementParserRegistry();

  it('defines statement_imports & statement_import_rows migration with idempotency and RLS', () => {
    const sql = fs.readFileSync(
      path.resolve(
        __dirname,
        '../../supabase/migrations/20261204145500_statement_imports_schema.sql',
      ),
      'utf8',
    );

    expect(sql).toContain(
      'CREATE TABLE IF NOT EXISTS public.statement_imports',
    );
    expect(sql).toContain(
      'CREATE TABLE IF NOT EXISTS public.statement_import_rows',
    );
    expect(sql).toContain('UNIQUE (account_id, file_hash)');
    expect(sql).toContain('idx_transactions_account_import_fingerprint');
    expect(sql).toContain('public.can_access_statement_import');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('SET search_path = public');
    expect(sql).toContain("'hsbc', 'chase', 'revolut', 'generic_csv'");
    expect(sql).toContain(
      "'ready', 'review_required', 'duplicate', 'skipped', 'committed'",
    );
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
  });

  it('parses UK money strings, UK dates, RFC-4180 CSV quotes, and deterministic fingerprints accurately', () => {
    expect(parseUkMoneyToMinor('£1,234.56')).toBe(123456);
    expect(parseUkMoneyToMinor('-£45.20')).toBe(-4520);
    expect(parseUkMoneyToMinor('(45.20)')).toBe(-4520);
    expect(parseUkMoneyToMinor('12.50 DR')).toBe(-1250);
    expect(parseUkMoneyToMinor('12.50 CR')).toBe(1250);
    expect(parseUkMoneyToMinor('0.00')).toBe(0);

    expect(parseUkDateToIso('14/08/2026')).toBe('2026-08-14');
    expect(parseUkDateToIso('03 Sept 26')).toBe('2026-09-03');
    expect(parseUkDateToIso('2026-08-25 09:14:22')).toBe('2026-08-25');
    expect(parseUkDateToIso('31/02/2026')).toBeNull();

    const csv = parseCsvRows(
      '\uFEFFDate,Description,Amount\r\n14/08/2026,"TESCO STORES, LONDON",-45.20\r\n',
    );
    expect(csv).toHaveLength(2);
    expect(csv[1][1]).toBe('TESCO STORES, LONDON');
  });

  it('parses HSBC UK headerless CSV and multi-row date-carried PDF with exact 0p balance reconciliation', async () => {
    // 1. Classic headerless HSBC UK 3-column CSV (with two identical same-day coffees!)
    const hsbcCsv = Buffer.from(
      [
        '14/08/2026,"COSTA COFFEE LONDON",-3.50',
        '14/08/2026,"COSTA COFFEE LONDON",-3.50',
        '25/08/2026,"ACME TECH LTD SALARY",2440.00',
      ].join('\n'),
      'utf8',
    );

    const parsedCsv = await registry.parseStatement({
      buffer: hsbcCsv,
      fileName: 'hsbc-august-2026.csv',
      accountId: 'acc-hsbc-1',
    });

    expect(parsedCsv.institution).toBe('hsbc');
    expect(parsedCsv.fileFormat).toBe('csv');
    expect(parsedCsv.fileHash).toBe(computeFileHash(hsbcCsv));
    expect(parsedCsv.rows).toHaveLength(3);
    expect(parsedCsv.rows[0].amountMinor).toBe(-350);
    expect(parsedCsv.rows[1].amountMinor).toBe(-350);
    expect(parsedCsv.rows[2].amountMinor).toBe(244000);
    // Twin same-day identical charges MUST have distinct occurrence fingerprints
    expect(parsedCsv.rows[0].fingerprint).not.toBe(
      parsedCsv.rows[1].fingerprint,
    );
    // Re-parsing the identical statement produces 100% identical fingerprints (Rule F12)
    const parsedCsvAgain = await registry.parseStatement({
      buffer: hsbcCsv,
      fileName: 'hsbc-august-2026.csv',
      accountId: 'acc-hsbc-1',
    });
    expect(parsedCsvAgain.rows.map((r) => r.fingerprint)).toEqual(
      parsedCsv.rows.map((r) => r.fingerprint),
    );

    // 2. HSBC UK PDF statement with date carry-forward & Brought/Carried Forward balances
    const hsbcPdfBuffer = buildSyntheticPdfBuffer([
      'HSBC UK Bank plc',
      'Date  Payment type and details  Paid out  Paid in  Balance',
      '01 Aug 26  BALANCE BROUGHT FORWARD  1,250.00',
      '05 Aug 26  VIS TESCO STORES 2345  45.20',
      'DD OCTOPUS ENERGY  142.50  1,062.30',
      '25 Aug 26  CR ACME TECH LTD SALARY  2,440.00  3,502.30',
      '31 Aug 26  BALANCE CARRIED FORWARD  3,502.30',
    ]);

    const parsedPdf = await registry.parseStatement({
      buffer: hsbcPdfBuffer,
      fileName: 'statement.pdf',
      accountId: 'acc-hsbc-1',
    });

    expect(parsedPdf.institution).toBe('hsbc');
    expect(parsedPdf.fileFormat).toBe('pdf');
    expect(parsedPdf.openingBalanceMinor).toBe(125000);
    expect(parsedPdf.closingBalanceMinor).toBe(350230);
    expect(parsedPdf.reconciledBalanceDiffMinor).toBe(0);
    expect(parsedPdf.rows).toHaveLength(3);
    expect(parsedPdf.rows[0]).toMatchObject({
      txDate: '2026-08-05',
      amountMinor: -4520,
      rawType: 'VIS',
    });
    // Carried date from 05 Aug 26!
    expect(parsedPdf.rows[1]).toMatchObject({
      txDate: '2026-08-05',
      amountMinor: -14250,
      balanceAfterMinor: 106230,
      rawType: 'DD',
    });
    expect(parsedPdf.rows[2]).toMatchObject({
      txDate: '2026-08-25',
      amountMinor: 244000,
      balanceAfterMinor: 350230,
      rawType: 'CR',
    });
  });

  it('parses Chase UK CSV & PDF (skipping declined rows and reconciling balances to 0p)', async () => {
    const chaseCsv = Buffer.from(
      [
        'Date,Transaction Description,Transaction Type,Amount (GBP),Currency,Balance',
        '2026-08-02,Interest Paid,Interest,8.42,GBP,1508.42',
        '2026-08-04,Tesco Express,Purchase,-24.50,GBP,1483.92',
        '2026-08-05,Failed Merchant,Declined,-99.00,GBP,1483.92',
        '2026-08-10,HSBC Transfer,Faster Payment,500.00,GBP,1983.92',
      ].join('\n'),
      'utf8',
    );

    const parsedCsv = await registry.parseStatement({
      buffer: chaseCsv,
      fileName: 'export.csv',
      accountId: 'acc-chase-1',
    });

    expect(parsedCsv.institution).toBe('chase');
    expect(parsedCsv.rows).toHaveLength(3);
    expect(parsedCsv.openingBalanceMinor).toBe(150000);
    expect(parsedCsv.closingBalanceMinor).toBe(198392);
    expect(parsedCsv.reconciledBalanceDiffMinor).toBe(0);
    expect(parsedCsv.warnings.some((w) => /Declined/i.test(w))).toBe(true);

    const chasePdf = buildSyntheticPdfBuffer([
      'Chase UK - J.P. Morgan Europe Limited',
      'Opening balance  £1,500.00',
      '02 Aug 2026  Interest paid  +£8.42  £1,508.42',
      '04 Aug 2026  Tesco Express  -£24.50  £1,483.92',
      'Closing balance  £1,483.92',
    ]);

    const parsedPdf = await registry.parseStatement({
      buffer: chasePdf,
      fileName: 'monthly.pdf',
      accountId: 'acc-chase-1',
    });

    expect(parsedPdf.institution).toBe('chase');
    expect(parsedPdf.openingBalanceMinor).toBe(150000);
    expect(parsedPdf.closingBalanceMinor).toBe(148392);
    expect(parsedPdf.reconciledBalanceDiffMinor).toBe(0);
    expect(parsedPdf.rows).toHaveLength(2);
  });

  it('parses Revolut UK CSV & PDF (accounting for fees, skipping REVERTED rows, and reconciling to 0p)', async () => {
    const revolutCsv = Buffer.from(
      [
        'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
        'TOPUP,Current,2026-08-01 08:00:00,2026-08-01 08:00:05,Apple Pay Top-Up,200.00,0.00,GBP,COMPLETED,500.00',
        'CARD_PAYMENT,Current,2026-08-03 12:10:00,2026-08-03 12:12:00,Sainsburys,-32.40,0.00,GBP,COMPLETED,467.60',
        'TRANSFER,Current,2026-08-04 14:00:00,2026-08-04 14:00:01,Weekend FX Transfer,-10.00,0.50,GBP,COMPLETED,457.10',
        'CARD_PAYMENT,Current,2026-08-05 15:00:00,,Declined Shop,-15.00,0.00,GBP,REVERTED,457.10',
      ].join('\n'),
      'utf8',
    );

    const parsedCsv = await registry.parseStatement({
      buffer: revolutCsv,
      fileName: 'account-statement.csv',
      accountId: 'acc-revolut-1',
    });

    expect(parsedCsv.institution).toBe('revolut');
    expect(parsedCsv.rows).toHaveLength(3);
    // Weekend FX Transfer: -10.00 amount minus 0.50 fee = -1050p -> matches balance 457.10 to 0p!
    expect(parsedCsv.rows[2].amountMinor).toBe(-1050);
    expect(parsedCsv.openingBalanceMinor).toBe(30000);
    expect(parsedCsv.closingBalanceMinor).toBe(45710);
    expect(parsedCsv.reconciledBalanceDiffMinor).toBe(0);
    expect(parsedCsv.warnings.some((w) => /REVERTED/i.test(w))).toBe(true);

    const revolutPdf = buildSyntheticPdfBuffer([
      'Revolut Ltd - GBP Statement',
      'Balance summary',
      'Opening balance  £300.00',
      '01 Aug 2026  Top-Up from HSBC  £200.00  £500.00',
      '03 Aug 2026  Sainsburys  £32.40  £467.60',
      'Closing balance  £467.60',
    ]);

    const parsedPdf = await registry.parseStatement({
      buffer: revolutPdf,
      fileName: 'revolut-aug.pdf',
      accountId: 'acc-revolut-1',
    });

    expect(parsedPdf.institution).toBe('revolut');
    expect(parsedPdf.openingBalanceMinor).toBe(30000);
    expect(parsedPdf.closingBalanceMinor).toBe(46760);
    expect(parsedPdf.reconciledBalanceDiffMinor).toBe(0);
    expect(parsedPdf.rows).toHaveLength(2);
    expect(parsedPdf.rows[0].amountMinor).toBe(20000);
    expect(parsedPdf.rows[1].amountMinor).toBe(-3240);
  });

  it('supports Generic UK CSV fallback and rejects invalid PDF buffers cleanly', async () => {
    const genericCsv = Buffer.from(
      [
        'Transaction Date,Merchant,Debit,Credit,Balance',
        '10/08/2026,Corner Bakery,4.75,,195.25',
        '11/08/2026,Friend Reimbursement,,20.00,215.25',
      ].join('\n'),
      'utf8',
    );

    const parsed = await registry.parseStatement({
      buffer: genericCsv,
      fileName: 'other-bank.csv',
    });

    expect(parsed.institution).toBe('generic_csv');
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].amountMinor).toBe(-475);
    expect(parsed.rows[1].amountMinor).toBe(2000);
    expect(parsed.reconciledBalanceDiffMinor).toBe(0);

    await expect(
      extractPdfTextLocally(Buffer.from('not-a-real-pdf', 'utf8')),
    ).rejects.toThrow(/%PDF-/);
  });

  it('dynamically parses split-column multi-page PDFs with kerning gaps, FX lines, overdraft D, and 0p diff', () => {
    const page1 = [
      {
        y: 620,
        text: 'Account Summary',
        fragments: [{ x: 360, right: 430, str: 'Account Summary' }],
      },
      {
        y: 576,
        text: 'Clos ing Balance  £950.00',
        fragments: [
          { x: 360, right: 423, str: 'Clos ing Balance' },
          { x: 510, right: 547, str: '£950.00' },
        ],
      },
      {
        y: 394,
        text: 'Dat e  Pay m e nt  t y p e  and  d e t ails  £ Paid  o ut  £ Paid  in  £ Balanc e',
        fragments: [
          { x: 53, right: 70, str: 'Dat e' },
          { x: 117, right: 214, str: 'Pay m e nt  t y p e  and  d e t ails' },
          { x: 350, right: 388, str: '£ Paid  o ut' },
          { x: 438, right: 471, str: '£ Paid  in' },
          { x: 513, right: 549, str: '£ Balanc e' },
        ],
      },
      {
        y: 366,
        text: '01 Jun 26  BALANCE BROUGHT FORW  ARD  .  1,000.00',
        fragments: [
          { x: 53, right: 86, str: '01 Jun 26' },
          { x: 140, right: 247, str: 'BALANCE BROUGHT FORW' },
          { x: 247, right: 264, str: 'ARD' },
          { x: 523, right: 551, str: '1,000.00' },
        ],
      },
      {
        y: 344,
        text: "02 Jun 26  VIS  INT'L CARD SHOP",
        fragments: [
          { x: 53, right: 84, str: '02 Jun 26' },
          { x: 113, right: 125, str: 'VIS' },
          { x: 140, right: 210, str: "INT'L CARD SHOP" },
        ],
      },
      {
        y: 332,
        text: 'USD 24.00 @ 1.3157',
        fragments: [{ x: 140, right: 209, str: 'USD 24.00 @ 1.3157' }],
      },
      {
        y: 320,
        text: 'Visa Rate  18.24',
        fragments: [
          { x: 140, right: 171, str: 'Visa Rate' },
          { x: 371, right: 389, str: '18.24' },
        ],
      },
      {
        y: 300,
        text: '03 Jun 26  CR  ACME EMPLOYER',
        fragments: [
          { x: 53, right: 84, str: '03 Jun 26' },
          { x: 113, right: 123, str: 'CR' },
          { x: 140, right: 215, str: 'ACME EMPLOYER' },
        ],
      },
      {
        y: 288,
        text: 'MONTHLY SALARY  500.00',
        fragments: [
          { x: 140, right: 200, str: 'MONTHLY SALARY' },
          { x: 446, right: 470, str: '500.00' },
        ],
      },
      {
        y: 260,
        text: 'BALANCE CARRIED FORW ARD  1,481.76',
        fragments: [
          { x: 140, right: 256, str: 'BALANCE CARRIED FORW ARD' },
          { x: 523, right: 551, str: '1,481.76' },
        ],
      },
    ];

    const page2 = [
      {
        y: 616,
        text: 'Date  Details  £ Paid out  £ Paid in  £ Balance',
        fragments: [
          { x: 53, right: 70, str: 'Date' },
          { x: 117, right: 180, str: 'Details' },
          { x: 350, right: 388, str: '£ Paid out' },
          { x: 438, right: 471, str: '£ Paid in' },
          { x: 513, right: 549, str: '£ Balance' },
        ],
      },
      {
        y: 596,
        text: 'BALANCE BROUGHT FORWARD  1,481.76',
        fragments: [
          { x: 140, right: 260, str: 'BALANCE BROUGHT FORWARD' },
          { x: 523, right: 551, str: '1,481.76' },
        ],
      },
      {
        y: 572,
        text: '04 Jun 26  BP  RENT TRANSFER  1,667.83  186.07 D',
        fragments: [
          { x: 53, right: 84, str: '04 Jun 26' },
          { x: 113, right: 124, str: 'BP' },
          { x: 140, right: 210, str: 'RENT TRANSFER' },
          { x: 359, right: 388, str: '1,667.83' },
          { x: 529, right: 551, str: '186.07' },
          { x: 555, right: 561, str: 'D' },
        ],
      },
      {
        y: 540,
        text: '05 Jun 26  BALANCE CARRIED FORW ARD  186.07 D',
        fragments: [
          { x: 53, right: 84, str: '05 Jun 26' },
          { x: 140, right: 256, str: 'BALANCE CARRIED FORW ARD' },
          { x: 529, right: 551, str: '186.07' },
          { x: 555, right: 561, str: 'D' },
        ],
      },
    ];

    const parsed = parseDynamicBankPdf('', [page1, page2]);
    expect(parsed.openingBalanceMinor).toBe(100000);
    expect(parsed.closingBalanceMinor).toBe(-18607);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0].amountMinor).toBe(-1824);
    expect(parsed.rows[0].rawDescription).toContain('USD 24.00 @ 1.3157');
    expect(parsed.rows[1].amountMinor).toBe(50000);
    expect(parsed.rows[2].amountMinor).toBe(-166783);
    expect(parsed.rows[2].balanceAfterMinor).toBe(-18607);
    const netSum = parsed.rows.reduce((sum, r) => sum + r.amountMinor, 0);
    expect(parsed.openingBalanceMinor! + netSum).toBe(
      parsed.closingBalanceMinor,
    );
  });

  it('dynamically parses stacked 3-line Chase UK PDFs and any unknown UK bank PDF via universal fallback', async () => {
    const chaseStackedPdf = buildSyntheticPdfBuffer([
      'J.P. Morgan Europe Limited - Chase UK',
      'Opening balance  Money in  Money out  Closing balance',
      '£0.00  £1,700.00  £1,700.00  £0.00',
      'Date  Transaction details  Amount  Balance',
      '01 Nov 2026 Opening balance  £0.00',
      'From Example Account',
      '02 Nov 2026  +£1,700.00  £1,700.00',
      'Payment',
      'To Example Saver',
      '02 Nov 2026  -£1,700.00  £0.00',
      'Transfer',
      '30 Nov 2026 Closing balance  £0.00',
      'Some useful information about FSCS protection',
    ]);

    const chaseParsed = await registry.parseStatement({
      buffer: chaseStackedPdf,
      fileName: 'statement-nov-2026.pdf',
      accountId: 'acc-chase-1',
    });
    expect(chaseParsed.institution).toBe('chase');
    expect(chaseParsed.openingBalanceMinor).toBe(0);
    expect(chaseParsed.closingBalanceMinor).toBe(0);
    expect(chaseParsed.reconciledBalanceDiffMinor).toBe(0);
    expect(chaseParsed.rows).toHaveLength(2);
    expect(chaseParsed.rows[0].rawDescription).toBe('From Example Account');
    expect(chaseParsed.rows[0].amountMinor).toBe(170000);
    expect(chaseParsed.rows[0].rawType).toBe('Payment');
    expect(chaseParsed.rows[1].rawDescription).toBe('To Example Saver');
    expect(chaseParsed.rows[1].amountMinor).toBe(-170000);
    expect(chaseParsed.rows[1].rawType).toBe('Transfer');

    // Unknown UK bank PDF (e.g. Starling / Monzo / Lloyds) parsed via universal generic fallback
    const otherBankPdf = buildSyntheticPdfBuffer([
      'Starling Bank Limited - Monthly Statement',
      'Date  Description  Amount  Balance',
      '01 Nov 2026 Opening balance  £500.00',
      '03 Nov 2026  Corner Cafe London  -£4.50  £495.50',
      '05 Nov 2026  Client Invoice Payment  +£250.00  £745.50',
      '30 Nov 2026 Closing balance  £745.50',
    ]);

    const otherParsed = await registry.parseStatement({
      buffer: otherBankPdf,
      fileName: 'starling-nov-2026.pdf',
      accountId: 'acc-other-1',
    });
    expect(otherParsed.institution).toBe('generic_csv');
    expect(otherParsed.openingBalanceMinor).toBe(50000);
    expect(otherParsed.closingBalanceMinor).toBe(74550);
    expect(otherParsed.reconciledBalanceDiffMinor).toBe(0);
    expect(otherParsed.rows).toHaveLength(2);
    expect(otherParsed.rows[0].amountMinor).toBe(-450);
    expect(otherParsed.rows[1].amountMinor).toBe(25000);
  });
});
