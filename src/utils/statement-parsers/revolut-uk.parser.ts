import {
  ParsedStatementRowDraft,
  parseCsvRows,
  parseUkDateToIso,
  parseUkMoneyToMinor,
  StatementParserAdapter,
  StatementParserAdapterOutput,
  StatementParserContext,
} from './statement-parser.types';

const REVOLUT_PDF_DATE_PREFIX =
  /^(\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\s+(.*)$/;
const MONEY_TOKEN_REGEX = /[+-]?£?\d{1,3}(?:,\d{3})*\.\d{2}/gi;
const SKIPPED_REVOLUT_STATES = new Set([
  'REVERTED',
  'FAILED',
  'DECLINED',
  'PENDING',
  'CANCELLED',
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

function deriveRevolutBalances(rows: ParsedStatementRowDraft[]): {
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

function parseRevolutCsv(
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
      warnings: ['Revolut UK CSV contained no transaction rows.'],
    };
  }

  const headers = csvRows[0];
  const typeCol = findColumnIndex(headers, ['type']);
  const completedDateCol = findColumnIndex(headers, ['completed date']);
  const startedDateCol = findColumnIndex(headers, ['started date', 'date']);
  const descCol = findColumnIndex(headers, ['description']);
  const amountCol = findColumnIndex(headers, ['amount']);
  const feeCol = findColumnIndex(headers, ['fee']);
  const currencyCol = findColumnIndex(headers, ['currency']);
  const stateCol = findColumnIndex(headers, ['state', 'status']);
  const balanceCol = findColumnIndex(headers, ['balance']);

  for (let i = 1; i < csvRows.length; i += 1) {
    const cells = csvRows[i];
    const state =
      stateCol >= 0
        ? (cells[stateCol] || '').trim().toUpperCase()
        : 'COMPLETED';
    const rawDesc = (cells[descCol >= 0 ? descCol : 4] || '').trim();

    if (state && SKIPPED_REVOLUT_STATES.has(state)) {
      warnings.push(
        `Skipped Revolut row ${i + 1} (${rawDesc || 'unknown'}): state=${state}.`,
      );
      continue;
    }

    const completedIso =
      completedDateCol >= 0 ? parseUkDateToIso(cells[completedDateCol]) : null;
    const startedIso =
      startedDateCol >= 0 ? parseUkDateToIso(cells[startedDateCol]) : null;
    const txDate = completedIso ?? startedIso;
    if (!txDate) continue;

    const rawAmountMinor =
      amountCol >= 0 ? parseUkMoneyToMinor(cells[amountCol]) : null;
    if (rawAmountMinor === null) {
      warnings.push(`Skipped Revolut row ${i + 1}: unparseable amount.`);
      continue;
    }

    // Revolut lists Fee as a positive number deducted alongside Amount in Balance
    const feeMinor =
      feeCol >= 0 ? Math.abs(parseUkMoneyToMinor(cells[feeCol]) ?? 0) : 0;
    const netAmountMinor = rawAmountMinor - feeMinor;
    if (netAmountMinor === 0) continue;

    const balanceAfterMinor =
      balanceCol >= 0 ? parseUkMoneyToMinor(cells[balanceCol]) : null;
    const rawType = typeCol >= 0 ? (cells[typeCol] || '').trim() || null : null;
    const currency =
      currencyCol >= 0 && cells[currencyCol]?.trim()
        ? cells[currencyCol].trim().toUpperCase()
        : 'GBP';

    const rowWarnings: string[] = [];
    if (feeMinor > 0) {
      rowWarnings.push(
        `Included Revolut fee of £${(feeMinor / 100).toFixed(2)} in net amount.`,
      );
    }
    if (currency !== 'GBP') {
      rowWarnings.push(
        `Non-GBP currency row (${currency}) — review GBP conversion before confirming.`,
      );
    }

    rows.push({
      txDate,
      rawDescription: rawDesc || rawType || 'Revolut Transaction',
      amountMinor: netAmountMinor,
      balanceAfterMinor,
      rawType,
      currency,
      warnings: rowWarnings,
    });
  }

  const { openingBalanceMinor, closingBalanceMinor } =
    deriveRevolutBalances(rows);

  return {
    openingBalanceMinor,
    closingBalanceMinor,
    currency: 'GBP',
    rows,
    warnings,
  };
}

function parseRevolutPdf(rawText: string): StatementParserAdapterOutput {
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

    // Revolut Balance Summary line: "Account (Current Account)  £500.00  £120.00  £300.00  £680.00"
    if (
      /^account\s*\(/i.test(line) &&
      openingBalanceMinor === null &&
      closingBalanceMinor === null
    ) {
      const monies = line.match(MONEY_TOKEN_REGEX);
      if (monies && monies.length >= 4) {
        openingBalanceMinor = parseUkMoneyToMinor(monies[0]);
        closingBalanceMinor = parseUkMoneyToMinor(monies[monies.length - 1]);
        runningBalanceMinor = openingBalanceMinor;
      }
      continue;
    }

    const dateMatch = REVOLUT_PDF_DATE_PREFIX.exec(line);
    if (!dateMatch) continue;
    const txDate = parseUkDateToIso(dateMatch[1]);
    if (!txDate) continue;

    const body = dateMatch[2].trim();
    const moneyMatches = [...body.matchAll(MONEY_TOKEN_REGEX)];
    if (moneyMatches.length === 0) continue;

    const firstMoneyIdx = moneyMatches[0].index ?? body.length;
    const rawDesc = body.slice(0, firstMoneyIdx).trim();
    if (!rawDesc || /^(date\s+description|balance\s+summary)/i.test(rawDesc)) {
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
          /\b(top-?up|transfer\s+from|salary|refund|received|cashback|interest)\b/i.test(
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
        /\b(top-?up|transfer\s+from|salary|refund|received|cashback|interest)\b/i.test(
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

export class RevolutUkStatementParser implements StatementParserAdapter {
  readonly institution = 'revolut' as const;
  readonly supportedFormats = ['csv', 'pdf'] as const;

  canParse(ctx: StatementParserContext): number {
    const fileName = (ctx.fileName || '').toLowerCase();
    if (fileName.includes('revolut')) return 95;

    const lower = ctx.rawText.toLowerCase();
    if (ctx.fileFormat === 'pdf') {
      if (
        lower.includes('revolut ltd') ||
        lower.includes('revolut bank') ||
        (lower.includes('revolut') &&
          (lower.includes('balance summary') || lower.includes('money out')))
      ) {
        return 95;
      }
      return 0;
    }

    const rows = ctx.csvRows ?? parseCsvRows(ctx.rawText);
    if (rows.length === 0) return 0;

    const headerStr = rows[0].map(normalizeHeader).join(',');
    if (
      headerStr.includes('started date') &&
      headerStr.includes('completed date') &&
      headerStr.includes('product') &&
      headerStr.includes('state')
    ) {
      return 98;
    }

    return 0;
  }

  parse(ctx: StatementParserContext): StatementParserAdapterOutput {
    if (ctx.fileFormat === 'pdf') {
      return parseRevolutPdf(ctx.rawText);
    }
    return parseRevolutCsv(ctx.rawText, ctx.csvRows);
  }
}
