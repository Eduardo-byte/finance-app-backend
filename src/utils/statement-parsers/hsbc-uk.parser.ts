import { parseDynamicBankPdf } from './dynamic-pdf-table.util';
import {
  ParsedStatementRowDraft,
  parseCsvRows,
  parseUkDateToIso,
  parseUkMoneyToMinor,
  StatementParserAdapter,
  StatementParserAdapterOutput,
  StatementParserContext,
} from './statement-parser.types';

const HSBC_TYPE_PREFIX =
  /^(VIS|\)\)\)|DD|SO|BP|CR|TFR|ATM|CHQ|DR|OBP|PAY)\s+(.*)$/i;

const HSBC_INFLOW_CODES = new Set(['CR']);
const HSBC_OUTFLOW_CODES = new Set([
  'VIS',
  ')))',
  'DD',
  'SO',
  'BP',
  'ATM',
  'DR',
  'CHQ',
  'OBP',
]);

function normalizeHeader(cell: string): string {
  return cell
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (let i = 0; i < headers.length; i += 1) {
    const h = normalizeHeader(headers[i]);
    if (candidates.some((c) => h === c || h.includes(c))) {
      return i;
    }
  }
  return -1;
}

function deriveOpeningAndClosingFromBalances(rows: ParsedStatementRowDraft[]): {
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
} {
  const withBalance = rows.filter((r) => r.balanceAfterMinor !== null);
  if (withBalance.length === 0) {
    return { openingBalanceMinor: null, closingBalanceMinor: null };
  }

  const first = withBalance[0];
  const last = withBalance[withBalance.length - 1];
  const isDescending = first.txDate > last.txDate;

  if (isDescending) {
    const earliest = last;
    const latest = first;
    return {
      openingBalanceMinor: earliest.balanceAfterMinor! - earliest.amountMinor,
      closingBalanceMinor: latest.balanceAfterMinor!,
    };
  }

  return {
    openingBalanceMinor: first.balanceAfterMinor! - first.amountMinor,
    closingBalanceMinor: last.balanceAfterMinor!,
  };
}

function parseHsbcCsv(
  rawText: string,
  providedRows?: string[][],
): StatementParserAdapterOutput {
  const csvRows = providedRows ?? parseCsvRows(rawText);
  const warnings: string[] = [];
  const rows: ParsedStatementRowDraft[] = [];

  if (csvRows.length === 0) {
    return {
      openingBalanceMinor: null,
      closingBalanceMinor: null,
      currency: 'GBP',
      rows: [],
      warnings: ['CSV statement was empty.'],
    };
  }

  const firstRow = csvRows[0];
  const firstCellIsDate = parseUkDateToIso(firstRow[0]) !== null;

  let startIndex = 0;
  let dateCol = 0;
  let descCol = 1;
  let amountCol = 2;
  let paidOutCol = -1;
  let paidInCol = -1;
  let balanceCol = -1;

  if (!firstCellIsDate) {
    startIndex = 1;
    dateCol = findColumnIndex(firstRow, ['date']);
    descCol = findColumnIndex(firstRow, [
      'description',
      'payment type',
      'details',
      'narrative',
    ]);
    amountCol = findColumnIndex(firstRow, ['amount']);
    paidOutCol = findColumnIndex(firstRow, ['paid out', 'debit', 'money out']);
    paidInCol = findColumnIndex(firstRow, ['paid in', 'credit', 'money in']);
    balanceCol = findColumnIndex(firstRow, ['balance']);

    if (dateCol < 0) dateCol = 0;
    if (descCol < 0) descCol = 1;
    if (amountCol < 0 && paidOutCol < 0 && paidInCol < 0) amountCol = 2;
  }

  for (let i = startIndex; i < csvRows.length; i += 1) {
    const cells = csvRows[i];
    const txDate = parseUkDateToIso(cells[dateCol]);
    if (!txDate) continue;

    const rawDesc = (cells[descCol] || '').trim();
    if (!rawDesc) continue;
    if (/balance\s+(brought|carried)\s+forward/i.test(rawDesc)) continue;

    let amountMinor: number | null = null;
    if (paidOutCol >= 0 || paidInCol >= 0) {
      const paidOut =
        paidOutCol >= 0 ? parseUkMoneyToMinor(cells[paidOutCol]) : null;
      const paidIn =
        paidInCol >= 0 ? parseUkMoneyToMinor(cells[paidInCol]) : null;
      if (paidOut !== null && paidOut !== 0) {
        amountMinor = -Math.abs(paidOut);
      } else if (paidIn !== null && paidIn !== 0) {
        amountMinor = Math.abs(paidIn);
      }
    } else if (amountCol >= 0) {
      amountMinor = parseUkMoneyToMinor(cells[amountCol]);
    }

    if (amountMinor === null || amountMinor === 0) {
      warnings.push(`Skipped HSBC CSV row ${i + 1}: missing or zero amount.`);
      continue;
    }

    const balanceAfterMinor =
      balanceCol >= 0 ? parseUkMoneyToMinor(cells[balanceCol]) : null;

    const typeMatch = HSBC_TYPE_PREFIX.exec(rawDesc);
    const rawType = typeMatch ? typeMatch[1].toUpperCase() : null;

    rows.push({
      txDate,
      rawDescription: rawDesc,
      amountMinor,
      balanceAfterMinor,
      rawType,
      currency: 'GBP',
    });
  }

  const { openingBalanceMinor, closingBalanceMinor } =
    deriveOpeningAndClosingFromBalances(rows);

  return {
    openingBalanceMinor,
    closingBalanceMinor,
    currency: 'GBP',
    rows,
    warnings,
  };
}

export class HsbcUkStatementParser implements StatementParserAdapter {
  readonly institution = 'hsbc' as const;
  readonly supportedFormats = ['csv', 'pdf'] as const;

  canParse(ctx: StatementParserContext): number {
    const fileName = (ctx.fileName || '').toLowerCase();
    if (fileName.includes('hsbc')) return 95;

    if (ctx.fileFormat === 'pdf') {
      const lower = ctx.rawText.toLowerCase();
      if (
        lower.includes('hsbc uk') ||
        lower.includes('hsbc bank') ||
        (lower.includes('balance brought forward') &&
          lower.includes('payment type and details'))
      ) {
        return 95;
      }
      if (lower.includes('balance brought forward')) return 70;
      return 0;
    }

    // CSV detection
    const rows = ctx.csvRows ?? parseCsvRows(ctx.rawText);
    if (rows.length === 0) return 0;

    const headerStr = rows[0].map(normalizeHeader).join(',');
    if (
      headerStr.includes('payment type and details') ||
      (headerStr.includes('paid out') && headerStr.includes('paid in'))
    ) {
      return 85;
    }

    // Classic headerless HSBC UK 3-column CSV: DD/MM/YYYY,Description,Amount
    if (
      rows[0].length === 3 &&
      parseUkDateToIso(rows[0][0]) !== null &&
      parseUkMoneyToMinor(rows[0][2]) !== null
    ) {
      return 80;
    }

    return 0;
  }

  parse(ctx: StatementParserContext): StatementParserAdapterOutput {
    if (ctx.fileFormat === 'pdf') {
      return parseDynamicBankPdf(ctx.rawText, ctx.pdfVisualPages, {
        paymentCodePrefixRegex: HSBC_TYPE_PREFIX,
        inflowCodes: HSBC_INFLOW_CODES,
        outflowCodes: HSBC_OUTFLOW_CODES,
        institutionLabel: 'HSBC UK',
      });
    }
    return parseHsbcCsv(ctx.rawText, ctx.csvRows);
  }
}
