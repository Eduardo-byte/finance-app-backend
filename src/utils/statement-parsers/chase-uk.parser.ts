import {
  ParsedStatementRowDraft,
  parseCsvRows,
  parseUkDateToIso,
  parseUkMoneyToMinor,
  StatementParserAdapter,
  StatementParserAdapterOutput,
  StatementParserContext,
} from './statement-parser.types';

const CHASE_PDF_DATE_PREFIX =
  /^(\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{2,4}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})\s+(.*)$/;
const MONEY_TOKEN_REGEX = /[+-]?£?\d{1,3}(?:,\d{3})*\.\d{2}/gi;
const SKIPPED_STATUS_REGEX =
  /\b(declined|failed|reverted|reversed|cancelled)\b/i;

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

function deriveBalances(rows: ParsedStatementRowDraft[]): {
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
} {
  const withBalance = rows.filter((r) => r.balanceAfterMinor !== null);
  if (withBalance.length === 0) {
    return { openingBalanceMinor: null, closingBalanceMinor: null };
  }
  const first = withBalance[0];
  const last = withBalance[withBalance.length - 1];
  if (first.txDate > last.txDate) {
    return {
      openingBalanceMinor: last.balanceAfterMinor! - last.amountMinor,
      closingBalanceMinor: first.balanceAfterMinor!,
    };
  }
  return {
    openingBalanceMinor: first.balanceAfterMinor! - first.amountMinor,
    closingBalanceMinor: last.balanceAfterMinor!,
  };
}

function parseChaseCsv(
  rawText: string,
  providedRows?: string[][],
): StatementParserAdapterOutput {
  const csvRows = providedRows ?? parseCsvRows(rawText);
  const warnings: string[] = [];
  const rows: ParsedStatementRowDraft[] = [];

  if (csvRows.length < 2) {
    return {
      openingBalanceMinor: null,
      closingBalanceMinor: null,
      currency: 'GBP',
      rows: [],
      warnings: ['Chase UK CSV contained no transaction rows.'],
    };
  }

  const headers = csvRows[0];
  const dateCol = findColumnIndex(headers, ['date', 'transaction date']);
  const descCol = findColumnIndex(headers, [
    'transaction description',
    'transaction details',
    'description',
    'merchant',
  ]);
  const typeCol = findColumnIndex(headers, ['transaction type', 'type']);
  const statusCol = findColumnIndex(headers, ['status', 'state']);
  const amountCol = findColumnIndex(headers, ['amount gbp', 'amount']);
  const paidOutCol = findColumnIndex(headers, [
    'paid out',
    'debit',
    'money out',
  ]);
  const paidInCol = findColumnIndex(headers, ['paid in', 'credit', 'money in']);
  const balanceCol = findColumnIndex(headers, ['balance']);
  const currencyCol = findColumnIndex(headers, ['currency']);

  for (let i = 1; i < csvRows.length; i += 1) {
    const cells = csvRows[i];
    const txDate = parseUkDateToIso(cells[dateCol >= 0 ? dateCol : 0]);
    if (!txDate) continue;

    const rawDesc = (cells[descCol >= 0 ? descCol : 1] || '').trim();
    const rawType = typeCol >= 0 ? (cells[typeCol] || '').trim() || null : null;
    const statusText = statusCol >= 0 ? (cells[statusCol] || '').trim() : '';

    if (
      SKIPPED_STATUS_REGEX.test(statusText) ||
      (rawType && SKIPPED_STATUS_REGEX.test(rawType))
    ) {
      warnings.push(
        `Skipped Chase row ${i + 1} (${rawDesc || 'unknown'}): ${statusText || rawType}.`,
      );
      continue;
    }

    let amountMinor: number | null = null;
    if (paidOutCol >= 0 || paidInCol >= 0) {
      const outAmt =
        paidOutCol >= 0 ? parseUkMoneyToMinor(cells[paidOutCol]) : null;
      const inAmt =
        paidInCol >= 0 ? parseUkMoneyToMinor(cells[paidInCol]) : null;
      if (outAmt !== null && outAmt !== 0) amountMinor = -Math.abs(outAmt);
      else if (inAmt !== null && inAmt !== 0) amountMinor = Math.abs(inAmt);
    } else if (amountCol >= 0) {
      amountMinor = parseUkMoneyToMinor(cells[amountCol]);
    }

    if (amountMinor === null || amountMinor === 0) {
      warnings.push(`Skipped Chase row ${i + 1}: missing or zero amount.`);
      continue;
    }

    const balanceAfterMinor =
      balanceCol >= 0 ? parseUkMoneyToMinor(cells[balanceCol]) : null;
    const currency =
      currencyCol >= 0 && cells[currencyCol]?.trim()
        ? cells[currencyCol].trim().toUpperCase()
        : 'GBP';

    const rowWarnings: string[] = [];
    if (currency !== 'GBP') {
      rowWarnings.push(`Non-GBP currency detected (${currency}).`);
    }

    rows.push({
      txDate,
      rawDescription: rawDesc || rawType || 'Chase Transaction',
      amountMinor,
      balanceAfterMinor,
      rawType,
      currency,
      warnings: rowWarnings,
    });
  }

  const { openingBalanceMinor, closingBalanceMinor } = deriveBalances(rows);

  return {
    openingBalanceMinor,
    closingBalanceMinor,
    currency: 'GBP',
    rows,
    warnings,
  };
}

function parseChasePdf(rawText: string): StatementParserAdapterOutput {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const warnings: string[] = [];
  const rows: ParsedStatementRowDraft[] = [];

  let openingBalanceMinor: number | null = null;
  let closingBalanceMinor: number | null = null;
  let runningBalanceMinor: number | null = null;

  for (const line of lines) {
    if (/^opening\s+balance/i.test(line)) {
      const monies = line.match(MONEY_TOKEN_REGEX);
      if (monies && monies.length > 0) {
        const parsed = parseUkMoneyToMinor(monies[monies.length - 1]);
        if (parsed !== null) {
          openingBalanceMinor = parsed;
          runningBalanceMinor = parsed;
        }
      }
      continue;
    }

    if (/^closing\s+balance/i.test(line)) {
      const monies = line.match(MONEY_TOKEN_REGEX);
      if (monies && monies.length > 0) {
        const parsed = parseUkMoneyToMinor(monies[monies.length - 1]);
        if (parsed !== null) {
          closingBalanceMinor = parsed;
        }
      }
      continue;
    }

    const dateMatch = CHASE_PDF_DATE_PREFIX.exec(line);
    if (!dateMatch) continue;
    const txDate = parseUkDateToIso(dateMatch[1]);
    if (!txDate) continue;

    const body = dateMatch[2].trim();
    const moneyMatches = [...body.matchAll(MONEY_TOKEN_REGEX)];
    if (moneyMatches.length === 0) continue;

    const firstMoneyIdx = moneyMatches[0].index ?? body.length;
    const rawDesc = body.slice(0, firstMoneyIdx).trim();
    if (!rawDesc || /^(opening|closing|total)\s+balance/i.test(rawDesc)) {
      continue;
    }

    if (SKIPPED_STATUS_REGEX.test(rawDesc)) {
      warnings.push(`Skipped declined/reverted Chase PDF row: ${rawDesc}.`);
      continue;
    }

    let amountMinor: number | null = null;
    let balanceAfterMinor: number | null = null;

    if (moneyMatches.length >= 2) {
      const rawAmt = moneyMatches[moneyMatches.length - 2][0];
      const rawBal = moneyMatches[moneyMatches.length - 1][0];
      const parsedAmt = parseUkMoneyToMinor(rawAmt);
      const parsedBal = parseUkMoneyToMinor(rawBal);
      if (parsedAmt === null || parsedBal === null) continue;

      balanceAfterMinor = parsedBal;
      if (runningBalanceMinor !== null) {
        const delta = parsedBal - runningBalanceMinor;
        if (Math.abs(delta) === Math.abs(parsedAmt)) {
          amountMinor = delta;
        }
      }
      if (amountMinor === null) {
        if (rawAmt.trim().startsWith('-')) {
          amountMinor = -Math.abs(parsedAmt);
        } else if (rawAmt.trim().startsWith('+')) {
          amountMinor = Math.abs(parsedAmt);
        } else if (
          /\b(interest|cashback|refund|salary|received|payment\s+from)\b/i.test(
            rawDesc,
          )
        ) {
          amountMinor = Math.abs(parsedAmt);
        } else {
          amountMinor = -Math.abs(parsedAmt);
        }
      }
      runningBalanceMinor = parsedBal;
    } else {
      const rawAmt = moneyMatches[0][0];
      const parsedAmt = parseUkMoneyToMinor(rawAmt);
      if (parsedAmt === null || parsedAmt === 0) continue;

      if (rawAmt.trim().startsWith('-')) {
        amountMinor = -Math.abs(parsedAmt);
      } else if (rawAmt.trim().startsWith('+')) {
        amountMinor = Math.abs(parsedAmt);
      } else if (
        /\b(interest|cashback|refund|salary|received|payment\s+from)\b/i.test(
          rawDesc,
        )
      ) {
        amountMinor = Math.abs(parsedAmt);
      } else {
        amountMinor = -Math.abs(parsedAmt);
      }
      if (runningBalanceMinor !== null) {
        runningBalanceMinor += amountMinor;
      }
    }

    if (amountMinor === null || amountMinor === 0) continue;

    rows.push({
      txDate,
      rawDescription: rawDesc,
      amountMinor,
      balanceAfterMinor,
      rawType: null,
      currency: 'GBP',
    });
  }

  return {
    openingBalanceMinor,
    closingBalanceMinor,
    currency: 'GBP',
    rows,
    warnings,
  };
}

export class ChaseUkStatementParser implements StatementParserAdapter {
  readonly institution = 'chase' as const;
  readonly supportedFormats = ['csv', 'pdf'] as const;

  canParse(ctx: StatementParserContext): number {
    const fileName = (ctx.fileName || '').toLowerCase();
    if (fileName.includes('chase')) return 95;

    const lower = ctx.rawText.toLowerCase();
    if (ctx.fileFormat === 'pdf') {
      if (
        lower.includes('j.p. morgan europe') ||
        lower.includes('chase.co.uk') ||
        lower.includes('chase uk') ||
        (lower.includes('chase') && lower.includes('opening balance'))
      ) {
        return 95;
      }
      return 0;
    }

    const rows = ctx.csvRows ?? parseCsvRows(ctx.rawText);
    if (rows.length === 0) return 0;

    const headerStr = rows[0].map(normalizeHeader).join(',');
    if (
      headerStr.includes('transaction description') &&
      headerStr.includes('transaction type')
    ) {
      return 92;
    }
    if (headerStr.includes('amount gbp') && headerStr.includes('transaction')) {
      return 88;
    }

    return 0;
  }

  parse(ctx: StatementParserContext): StatementParserAdapterOutput {
    if (ctx.fileFormat === 'pdf') {
      return parseChasePdf(ctx.rawText);
    }
    return parseChaseCsv(ctx.rawText, ctx.csvRows);
  }
}
