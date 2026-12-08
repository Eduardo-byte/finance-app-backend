import { createHash } from 'crypto';
import type { PdfVisualLine } from './pdf-text-extractor.util';

export type StatementInstitution = 'hsbc' | 'chase' | 'revolut' | 'generic_csv';
export type StatementFileFormat = 'csv' | 'pdf';

export const VALID_STATEMENT_INSTITUTIONS = new Set<string>([
  'hsbc',
  'chase',
  'revolut',
  'generic_csv',
]);

export const VALID_STATEMENT_FILE_FORMATS = new Set<string>(['csv', 'pdf']);

export const MAX_STATEMENT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface ParsedStatementRowDraft {
  txDate: string; // UTC YYYY-MM-DD
  rawDescription: string;
  amountMinor: number; // signed integer pence: negative = outflow, positive = inflow
  balanceAfterMinor: number | null;
  rawType?: string | null;
  currency?: string;
  warnings?: string[];
}

export interface ParsedStatementRow {
  rowIndex: number;
  txDate: string;
  rawDescription: string;
  amountMinor: number;
  balanceAfterMinor: number | null;
  rawType: string | null;
  currency: string;
  fingerprint: string;
  warnings: string[];
}

export interface ParsedStatementResult {
  institution: StatementInstitution;
  fileFormat: StatementFileFormat;
  fileHash: string;
  fileName: string | null;
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
  reconciledBalanceDiffMinor: number | null;
  statementPeriodStart: string | null;
  statementPeriodEnd: string | null;
  currency: string;
  rows: ParsedStatementRow[];
  warnings: string[];
}

export interface StatementParserContext {
  fileFormat: StatementFileFormat;
  rawText: string;
  csvRows?: string[][];
  pdfVisualPages?: PdfVisualLine[][];
  fileName?: string | null;
  accountId?: string | null;
}

export interface StatementParserAdapterOutput {
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
  statementPeriodStart?: string | null;
  statementPeriodEnd?: string | null;
  currency?: string;
  rows: ParsedStatementRowDraft[];
  warnings?: string[];
}

export interface StatementParserAdapter {
  readonly institution: StatementInstitution;
  readonly supportedFormats: ReadonlyArray<StatementFileFormat>;
  /**
   * Returns a confidence score 0..100 indicating how strongly the input matches
   * this institution's statement structure.
   */
  canParse(ctx: StatementParserContext): number;
  parse(ctx: StatementParserContext): StatementParserAdapterOutput;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/**
 * Computes a deterministic SHA-256 hex digest of raw statement bytes for
 * file-level idempotency (`UNIQUE (account_id, file_hash)`).
 */
export function computeFileHash(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export function normalizeFingerprintDescription(
  rawDescription: string,
): string {
  return rawDescription.trim().replace(/\s+/g, ' ').toUpperCase();
}

/**
 * Computes a deterministic SHA-256 row fingerprint incorporating the occurrence
 * index so legitimate duplicate same-day identical charges (e.g. 2x £3.50 coffee)
 * get distinct fingerprints while re-importing the same statement collides 100%.
 */
export function computeRowImportFingerprint(params: {
  accountId?: string | null;
  txDate: string;
  amountMinor: number;
  rawDescription: string;
  occurrenceIndex: number;
}): string {
  const normalizedDesc = normalizeFingerprintDescription(params.rawDescription);
  const payload = [
    params.accountId?.trim() || 'unassigned',
    params.txDate,
    String(Math.round(params.amountMinor)),
    normalizedDesc,
    `#${params.occurrenceIndex}`,
  ].join('|');
  return createHash('sha256').update(payload).digest('hex');
}

export function finalizeParsedRows(
  drafts: ParsedStatementRowDraft[],
  accountId?: string | null,
): ParsedStatementRow[] {
  const occurrenceCounters = new Map<string, number>();

  return drafts.map((draft, rowIndex) => {
    const normalizedDesc = normalizeFingerprintDescription(
      draft.rawDescription,
    );
    const key = `${draft.txDate}|${draft.amountMinor}|${normalizedDesc}`;
    const occurrenceIndex = occurrenceCounters.get(key) ?? 0;
    occurrenceCounters.set(key, occurrenceIndex + 1);

    const fingerprint = computeRowImportFingerprint({
      accountId,
      txDate: draft.txDate,
      amountMinor: draft.amountMinor,
      rawDescription: draft.rawDescription,
      occurrenceIndex,
    });

    return {
      rowIndex,
      txDate: draft.txDate,
      rawDescription: draft.rawDescription.trim().replace(/\s+/g, ' '),
      amountMinor: Math.round(draft.amountMinor),
      balanceAfterMinor:
        draft.balanceAfterMinor === null ||
        draft.balanceAfterMinor === undefined
          ? null
          : Math.round(draft.balanceAfterMinor),
      rawType: draft.rawType ?? null,
      currency: (draft.currency || 'GBP').trim().toUpperCase(),
      fingerprint,
      warnings: draft.warnings ? [...draft.warnings] : [],
    };
  });
}

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, CRLF/LF, quoted fields
 * with embedded commas/newlines, and escaped double quotes ("").
 */
export function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = cleaned[i + 1];
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

/**
 * Parses UK/GBP monetary strings strictly into signed integer pence without
 * floating-point drift. Supports £1,234.56, -£45.20, £-45.20, (45.20),
 * 12.50 DR (negative), 12.50 CR (positive), and plain decimals.
 */
export function parseUkMoneyToMinor(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return Math.round(raw * 100);
  }

  let s = raw.trim();
  if (!s || s === '-' || s === '—' || s.toLowerCase() === 'n/a') {
    return null;
  }

  let isNegative = false;

  // Parentheses accounting notation: (45.20)
  if (s.startsWith('(') && s.endsWith(')')) {
    isNegative = true;
    s = s.slice(1, -1).trim();
  }

  // Trailing DR/CR or D/C debit/credit indicators
  if (/\b(DR|D)\b$/i.test(s)) {
    isNegative = true;
    s = s.replace(/\b(DR|D)\b$/i, '').trim();
  } else if (/\b(CR|C)\b$/i.test(s)) {
    s = s.replace(/\b(CR|C)\b$/i, '').trim();
  }

  // Strip currency codes/symbols & commas/spaces while preserving sign
  s = s.replace(/\b(GBP|EUR|USD)\b/gi, '').replace(/[£€$,\s]/g, '');

  if (s.startsWith('-')) {
    isNegative = true;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  } else if (s.endsWith('-')) {
    isNegative = true;
    s = s.slice(0, -1);
  }

  if (!/^\d+(\.\d+)?$/.test(s)) {
    return null;
  }

  const [wholePart, fracPart = ''] = s.split('.');
  const pounds = parseInt(wholePart, 10);
  let pence: number;
  if (fracPart.length === 0) {
    pence = 0;
  } else if (fracPart.length === 1) {
    pence = parseInt(fracPart, 10) * 10;
  } else if (fracPart.length === 2) {
    pence = parseInt(fracPart, 10);
  } else {
    // Round half-up cleanly on 3+ decimals (e.g. fractional FX fees)
    pence = Math.round(Number(`0.${fracPart}`) * 100);
  }

  const absMinor = pounds * 100 + pence;
  if (absMinor === 0) return 0;
  return isNegative ? -absMinor : absMinor;
}

function validateAndFormatUtcDate(
  year: number,
  month: number,
  day: number,
): string | null {
  if (
    year < 1990 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function expandTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

/**
 * Parses common UK bank CSV & PDF date strings strictly in UTC to YYYY-MM-DD.
 * Supports: YYYY-MM-DD (+ timestamps), DD/MM/YYYY, DD/MM/YY, DD-MM-YYYY,
 * DD MMM YYYY, DD MMMM YYYY, DD MMM YY.
 */
export function parseUkDateToIso(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  // 1. ISO YYYY-MM-DD (optionally followed by T or space timestamp)
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s);
  if (isoMatch) {
    return validateAndFormatUtcDate(
      parseInt(isoMatch[1], 10),
      parseInt(isoMatch[2], 10),
      parseInt(isoMatch[3], 10),
    );
  }

  // 2. UK numeric DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, or 2-digit year DD/MM/YY
  const ukNumericMatch =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (ukNumericMatch) {
    const day = parseInt(ukNumericMatch[1], 10);
    const month = parseInt(ukNumericMatch[2], 10);
    const rawYear = parseInt(ukNumericMatch[3], 10);
    const year =
      ukNumericMatch[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    return validateAndFormatUtcDate(year, month, day);
  }

  // 3. UK named month: "14 Aug 2026", "03 Sept 26", "5 November 2026"
  const ukNamedMatch =
    /^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (ukNamedMatch) {
    const day = parseInt(ukNamedMatch[1], 10);
    const month = MONTH_NAME_MAP[ukNamedMatch[2].toLowerCase()];
    if (!month) return null;
    const rawYear = parseInt(ukNamedMatch[3], 10);
    const year =
      ukNamedMatch[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    return validateAndFormatUtcDate(year, month, day);
  }

  // 4. Month-first named month: "Aug 14, 2026" (occasionally used in PDF exports)
  const monthFirstMatch =
    /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(?:\s.*)?$/.exec(s);
  if (monthFirstMatch) {
    const month = MONTH_NAME_MAP[monthFirstMatch[1].toLowerCase()];
    if (!month) return null;
    const day = parseInt(monthFirstMatch[2], 10);
    const year = parseInt(monthFirstMatch[3], 10);
    return validateAndFormatUtcDate(year, month, day);
  }

  return null;
}
