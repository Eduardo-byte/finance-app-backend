import type {
  PdfVisualFragment,
  PdfVisualLine,
} from './pdf-text-extractor.util';
import {
  ParsedStatementRowDraft,
  parseUkDateToIso,
  parseUkMoneyToMinor,
  StatementParserAdapterOutput,
} from './statement-parser.types';

export interface DynamicPdfParserOptions {
  paymentCodePrefixRegex?: RegExp;
  inflowCodes?: ReadonlySet<string>;
  outflowCodes?: ReadonlySet<string>;
  skippedStatusRegex?: RegExp;
  institutionLabel?: string;
}

interface ColumnRange {
  x: number;
  right: number;
}

interface DetectedTableColumns {
  paidOut: ColumnRange | null;
  paidIn: ColumnRange | null;
  amount: ColumnRange | null;
  balance: ColumnRange | null;
  firstMoneyX: number;
}

interface MergedMoneyFragment {
  x: number;
  right: number;
  raw: string;
  minor: number;
  explicitSign: '+' | '-' | null;
}

const DATE_PREFIX_REGEX =
  /^(\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{2,4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2})(?:\s+(.*))?$/;

const MONEY_TOKEN_REGEX =
  /[+-]?£?\d{1,3}(?:,\d{3})*\.\d{2}(?:\s?(?:DR|CR|D|C))?/gi;

const PURE_MONEY_FRAGMENT_REGEX =
  /^[+-]?£?\d{1,3}(?:,\d{3})*\.\d{2}(?:\s?(?:DR|CR|D|C))?$/i;

const STANDALONE_TYPE_SUBTITLE_REGEX =
  /^(payment|transfer|purchase|direct debit|standing order|card payment|faster payment|interest|cashback|refund|fee|top-?up|bank transfer|round-?up|atm|withdrawal|deposit|salary|credit|debit|cheque)$/i;

const TABLE_NOISE_LINE_REGEX =
  /^(page\s+\d+(\s+of\s+\d+)?|continued\s+on\s+next\s+page|your\s+statement|account\s+summary|your\s+bank\s+account|international\s+bank|bank\s+identifier|sort\s+code|account\s+number|iban|bic|contact\s+tel|text\s+phone|www\.|https?:|hsbc\s+uk\s+bank|j\.p\.\s+morgan|fscs|\.|[A-Z])$/i;

function compactLetters(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, '');
}

function isOpeningBalanceLine(text: string): boolean {
  const compact = compactLetters(text);
  if (
    compact.includes('openingbalance') &&
    compact.includes('closingbalance')
  ) {
    return false;
  }
  return (
    compact.includes('balancebroughtforward') ||
    compact.includes('openingbalance') ||
    compact.includes('startbalance') ||
    compact.includes('previousbalance') ||
    compact.includes('broughtforward')
  );
}

function isClosingBalanceLine(text: string): boolean {
  const compact = compactLetters(text);
  if (
    compact.includes('openingbalance') &&
    compact.includes('closingbalance')
  ) {
    return false;
  }
  return (
    compact.includes('balancecarriedforward') ||
    compact.includes('closingbalance') ||
    compact.includes('endbalance') ||
    compact.includes('carriedforward')
  );
}

function isFinalClosingBalance(text: string): boolean {
  const compact = compactLetters(text);
  return compact.includes('closingbalance') || compact.includes('endbalance');
}

function extractLastMoneyMinor(text: string): number | null {
  const matches = text.match(MONEY_TOKEN_REGEX);
  if (!matches || matches.length === 0) return null;
  return parseUkMoneyToMinor(matches[matches.length - 1]);
}

function detectExplicitSign(raw: string): '+' | '-' | null {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('-') ||
    trimmed.startsWith('(') ||
    /\b(DR|D)\b$/i.test(trimmed)
  ) {
    return '-';
  }
  if (trimmed.startsWith('+') || /\b(CR|C)\b$/i.test(trimmed)) {
    return '+';
  }
  return null;
}

function classifyHeaderColumn(
  compactLabel: string,
): 'paidOut' | 'paidIn' | 'amount' | 'balance' | null {
  if (!compactLabel) return null;
  if (compactLabel.includes('balance')) return 'balance';
  if (
    compactLabel.includes('paidout') ||
    compactLabel.includes('moneyout') ||
    compactLabel.includes('paymentsout') ||
    compactLabel === 'debit' ||
    compactLabel === 'debits' ||
    compactLabel.includes('withdraw') ||
    compactLabel === 'out'
  ) {
    return 'paidOut';
  }
  if (
    compactLabel.includes('paidin') ||
    compactLabel.includes('moneyin') ||
    compactLabel.includes('paymentsin') ||
    compactLabel === 'credit' ||
    compactLabel === 'credits' ||
    compactLabel.includes('deposit') ||
    compactLabel.includes('receipt') ||
    compactLabel === 'in'
  ) {
    return 'paidIn';
  }
  if (compactLabel.includes('amount') || compactLabel === 'value') {
    return 'amount';
  }
  return null;
}

/**
 * Dynamically detects table column headers and their horizontal bounds on any
 * UK bank statement PDF page (tolerant of broken PDF font kerning such as
 * "£ Paid  o ut", "£ Paid  in", "£ Balanc e").
 */
export function detectTableColumns(
  line: PdfVisualLine,
): DetectedTableColumns | null {
  const compactFull = compactLetters(line.text);
  if (!compactFull.includes('date')) return null;
  if (
    compactFull.includes('openingbalance') ||
    compactFull.includes('closingbalance') ||
    compactFull.includes('statementperiod')
  ) {
    return null;
  }

  let paidOut: ColumnRange | null = null;
  let paidIn: ColumnRange | null = null;
  let amount: ColumnRange | null = null;
  let balance: ColumnRange | null = null;

  const frags = line.fragments;
  let idx = 0;
  while (idx < frags.length) {
    const current = frags[idx];
    const singleKind = classifyHeaderColumn(compactLetters(current.str));

    if (singleKind) {
      const range = { x: current.x, right: current.right };
      if (singleKind === 'paidOut') paidOut = range;
      else if (singleKind === 'paidIn') paidIn = range;
      else if (singleKind === 'amount') amount = range;
      else if (singleKind === 'balance') balance = range;
      idx += 1;
      continue;
    }

    // Check 2-fragment merge (e.g. "Paid" + "out", "Money" + "in", "£ Paid" + "out")
    if (idx + 1 < frags.length) {
      const next = frags[idx + 1];
      if (next.x - current.right <= 20) {
        const pairKind = classifyHeaderColumn(
          compactLetters(`${current.str}${next.str}`),
        );
        if (pairKind) {
          const range = { x: current.x, right: next.right };
          if (pairKind === 'paidOut') paidOut = range;
          else if (pairKind === 'paidIn') paidIn = range;
          else if (pairKind === 'amount') amount = range;
          else if (pairKind === 'balance') balance = range;
          idx += 2;
          continue;
        }
      }
    }

    idx += 1;
  }

  const detectedCols = [paidOut, paidIn, amount, balance].filter(
    (col): col is ColumnRange => col !== null,
  );
  if (detectedCols.length === 0) {
    // Handle single-fragment synthetic header lines cleanly
    const hasMoneyHeader =
      compactFull.includes('paidout') ||
      compactFull.includes('moneyout') ||
      compactFull.includes('amount') ||
      compactFull.includes('balance');
    if (hasMoneyHeader && frags.length === 1) {
      return {
        paidOut: null,
        paidIn: null,
        amount: null,
        balance: null,
        firstMoneyX: Infinity,
      };
    }
    return null;
  }

  const firstMoneyX = Math.min(...detectedCols.map((col) => col.x));
  return { paidOut, paidIn, amount, balance, firstMoneyX };
}

function extractVisualMoneyAndDesc(
  line: PdfVisualLine,
  columns: DetectedTableColumns,
): {
  moneyFragments: MergedMoneyFragment[];
  dateToken: string | null;
  descParts: string[];
} {
  const moneyFragments: MergedMoneyFragment[] = [];
  const rawDescFragments: PdfVisualFragment[] = [];
  const frags = line.fragments;

  let i = 0;
  while (i < frags.length) {
    const frag = frags[i];
    const trimmed = frag.str.trim();

    // Merge split currency sign ("£" + "12.50")
    if (
      (trimmed === '£' || trimmed === '-£' || trimmed === '+£') &&
      i + 1 < frags.length &&
      frags[i + 1].x - frag.right <= 12
    ) {
      const combined = `${trimmed}${frags[i + 1].str.trim()}`;
      if (PURE_MONEY_FRAGMENT_REGEX.test(combined)) {
        const minor = parseUkMoneyToMinor(combined);
        if (minor !== null) {
          moneyFragments.push({
            x: frag.x,
            right: frags[i + 1].right,
            raw: combined,
            minor,
            explicitSign: detectExplicitSign(combined),
          });
          i += 2;
          continue;
        }
      }
    }

    if (
      PURE_MONEY_FRAGMENT_REGEX.test(trimmed) &&
      frag.right >= columns.firstMoneyX - 30
    ) {
      let raw = trimmed;
      let right = frag.right;

      // Merge trailing overdraft/credit marker ("186.07" + "D" or "DR" or "CR")
      if (
        i + 1 < frags.length &&
        frags[i + 1].x - frag.right <= 20 &&
        /^(D|DR|CR|C)$/i.test(frags[i + 1].str.trim())
      ) {
        raw = `${raw} ${frags[i + 1].str.trim()}`;
        right = frags[i + 1].right;
        i += 1;
      }

      const minor = parseUkMoneyToMinor(raw);
      if (minor !== null) {
        moneyFragments.push({
          x: frag.x,
          right,
          raw,
          minor,
          explicitSign: detectExplicitSign(raw),
        });
        i += 1;
        continue;
      }
    }

    rawDescFragments.push(frag);
    i += 1;
  }

  let dateToken: string | null = null;
  const descParts: string[] = [];

  if (rawDescFragments.length > 0) {
    const joinedDesc = rawDescFragments
      .map((f) => f.str.trim())
      .filter((s) => s.length > 0 && s !== '.')
      .join(' ')
      .trim();

    const dateMatch = DATE_PREFIX_REGEX.exec(joinedDesc);
    if (dateMatch) {
      const parsedDate = parseUkDateToIso(dateMatch[1]);
      if (parsedDate) {
        dateToken = parsedDate;
        const remainder = (dateMatch[2] || '').trim();
        if (remainder.length > 0) {
          descParts.push(remainder);
        }
      } else if (joinedDesc) {
        descParts.push(joinedDesc);
      }
    } else if (joinedDesc) {
      descParts.push(joinedDesc);
    }
  }

  return { moneyFragments, dateToken, descParts };
}

function assignSplitColumnAmounts(
  moneyFragments: MergedMoneyFragment[],
  columns: DetectedTableColumns,
): {
  paidOutMinor: number | null;
  paidInMinor: number | null;
  balanceAfterMinor: number | null;
} {
  let paidOutMinor: number | null = null;
  let paidInMinor: number | null = null;
  let balanceAfterMinor: number | null = null;

  for (const frag of moneyFragments) {
    const candidates: Array<{
      kind: 'paidOut' | 'paidIn' | 'balance';
      dist: number;
    }> = [];

    if (columns.paidOut) {
      candidates.push({
        kind: 'paidOut',
        dist: Math.abs(frag.right - columns.paidOut.right),
      });
    }
    if (columns.paidIn) {
      candidates.push({
        kind: 'paidIn',
        dist: Math.abs(frag.right - columns.paidIn.right),
      });
    }
    if (columns.balance) {
      candidates.push({
        kind: 'balance',
        dist: Math.abs(frag.right - columns.balance.right),
      });
    }

    candidates.sort((a, b) => a.dist - b.dist);
    const best = candidates[0];
    if (!best || best.dist > 55) continue;

    if (best.kind === 'paidOut') {
      paidOutMinor = Math.abs(frag.minor);
    } else if (best.kind === 'paidIn') {
      paidInMinor = Math.abs(frag.minor);
    } else {
      balanceAfterMinor = frag.minor;
    }
  }

  return { paidOutMinor, paidInMinor, balanceAfterMinor };
}

function resolveSignedAmountFallback(params: {
  rawAmt: string;
  parsedAmt: number;
  balanceAfterMinor: number | null;
  runningBalanceMinor: number | null;
  rawDesc: string;
  rawType: string | null;
  inflowCodes?: ReadonlySet<string>;
  outflowCodes?: ReadonlySet<string>;
}): number {
  const {
    rawAmt,
    parsedAmt,
    balanceAfterMinor,
    runningBalanceMinor,
    rawDesc,
    rawType,
    inflowCodes,
    outflowCodes,
  } = params;

  const absAmt = Math.abs(parsedAmt);
  const explicitSign = detectExplicitSign(rawAmt);
  if (explicitSign === '-') return -absAmt;
  if (explicitSign === '+') return absAmt;

  if (balanceAfterMinor !== null && runningBalanceMinor !== null) {
    const delta = balanceAfterMinor - runningBalanceMinor;
    if (Math.abs(delta) === absAmt) {
      return delta;
    }
  }

  if (rawType && inflowCodes?.has(rawType)) return absAmt;
  if (rawType && outflowCodes?.has(rawType)) return -absAmt;

  if (
    /\b(salary|credit|refund|interest|cashback|deposit|received|payment\s+from|top-?up)\b/i.test(
      rawDesc,
    )
  ) {
    return absAmt;
  }

  return -absAmt;
}

function buildVisualPagesFromRawText(rawText: string): PdfVisualLine[][] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  return [
    lines.map((line, idx) => ({
      y: 760 - idx * 14,
      text: line,
      fragments: [{ x: 40, right: 40 + line.length * 5, str: line }],
    })),
  ];
}

/**
 * Dynamic, bank-agnostic UK PDF bank statement parser.
 * Automatically adapts to split Paid-Out/Paid-In column tables (HSBC, Lloyds,
 * Barclays, NatWest, Santander, Nationwide), signed single-amount & stacked
 * 3-line tables (Chase UK, Monzo, Starling, Revolut), and headerless layouts
 * using PDF column coordinates + running-balance delta solving.
 */
export function parseDynamicBankPdf(
  rawText: string,
  visualPagesInput?: PdfVisualLine[][],
  options: DynamicPdfParserOptions = {},
): StatementParserAdapterOutput {
  const pages =
    visualPagesInput && visualPagesInput.length > 0
      ? visualPagesInput
      : buildVisualPagesFromRawText(rawText);

  const warnings: string[] = [];
  const rows: ParsedStatementRowDraft[] = [];

  const hasAnyTableHeader = pages.some((page) =>
    page.some((line) => detectTableColumns(line) !== null),
  );

  let openingBalanceMinor: number | null = null;
  let closingBalanceMinor: number | null = null;
  let runningBalanceMinor: number | null = null;
  let currentDate: string | null = null;
  let activeColumns: DetectedTableColumns | null = null;
  let reachedFinalClosing = false;

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx += 1) {
    if (reachedFinalClosing) break;
    const pageLines = pages[pageIdx];
    const pageHasHeader = pageLines.some(
      (line) => detectTableColumns(line) !== null,
    );

    let inTable = !hasAnyTableHeader || (pageIdx > 0 && !pageHasHeader);
    let pendingDescParts: string[] = [];
    let lastEmittedRowIndex: number | null = null;

    for (const line of pageLines) {
      const lineText = line.text.trim();
      if (!lineText) continue;

      // Detect table header on this page -> enter table & refresh column geometry
      const detectedHeader = detectTableColumns(line);
      if (detectedHeader) {
        activeColumns =
          detectedHeader.firstMoneyX < Infinity
            ? detectedHeader
            : activeColumns;
        inTable = true;
        pendingDescParts = [];
        lastEmittedRowIndex = null;
        continue;
      }

      if (!inTable) continue;

      const hasSplitColumns = Boolean(
        activeColumns?.paidOut && activeColumns?.paidIn,
      );

      // Opening balance line inside table (e.g. "04 Jun 26 BALANCE BROUGHT FORW ARD 1,193.13" or "01 Nov 2026 Opening balance £0.00")
      if (isOpeningBalanceLine(lineText)) {
        const dateMatch = DATE_PREFIX_REGEX.exec(lineText);
        if (dateMatch) {
          currentDate = parseUkDateToIso(dateMatch[1]) ?? currentDate;
        }
        let parsedOpening: number | null = null;
        if (hasSplitColumns && activeColumns) {
          const extracted = extractVisualMoneyAndDesc(line, activeColumns);
          if (extracted.moneyFragments.length > 0) {
            parsedOpening =
              extracted.moneyFragments[extracted.moneyFragments.length - 1]
                .minor;
          }
        }
        if (parsedOpening === null) {
          parsedOpening = extractLastMoneyMinor(lineText);
        }
        if (parsedOpening !== null) {
          if (openingBalanceMinor === null) {
            openingBalanceMinor = parsedOpening;
          }
          runningBalanceMinor = parsedOpening;
        }
        pendingDescParts = [];
        lastEmittedRowIndex = null;
        continue;
      }

      // Closing balance line inside table (e.g. "BALANCE CARRIED FORW ARD 694.33" or "30 Nov 2026 Closing balance £0.00")
      if (isClosingBalanceLine(lineText)) {
        let parsedClosing: number | null = null;
        if (hasSplitColumns && activeColumns) {
          const extracted = extractVisualMoneyAndDesc(line, activeColumns);
          if (extracted.moneyFragments.length > 0) {
            parsedClosing =
              extracted.moneyFragments[extracted.moneyFragments.length - 1]
                .minor;
          }
        }
        if (parsedClosing === null) {
          parsedClosing = extractLastMoneyMinor(lineText);
        }
        if (parsedClosing !== null) {
          closingBalanceMinor = parsedClosing;
          runningBalanceMinor = parsedClosing;
        }
        pendingDescParts = [];
        lastEmittedRowIndex = null;
        inTable = false;
        if (isFinalClosingBalance(lineText)) {
          reachedFinalClosing = true;
          break;
        }
        continue;
      }

      if (TABLE_NOISE_LINE_REGEX.test(lineText)) {
        continue;
      }

      // PATH A: Split-column visual PDF table (HSBC, Lloyds, Barclays, NatWest, Santander, Nationwide)
      if (hasSplitColumns && activeColumns) {
        const { moneyFragments, dateToken, descParts } =
          extractVisualMoneyAndDesc(line, activeColumns);

        if (dateToken) {
          currentDate = dateToken;
        }

        if (moneyFragments.length === 0) {
          if (descParts.length > 0) {
            pendingDescParts.push(...descParts);
            if (pendingDescParts.length > 4) {
              pendingDescParts = pendingDescParts.slice(-4);
            }
          }
          continue;
        }

        const { paidOutMinor, paidInMinor, balanceAfterMinor } =
          assignSplitColumnAmounts(moneyFragments, activeColumns);

        let amountMinor: number | null = null;
        if (paidOutMinor !== null && paidOutMinor !== 0) {
          amountMinor = -paidOutMinor;
        } else if (paidInMinor !== null && paidInMinor !== 0) {
          amountMinor = paidInMinor;
        }

        if (amountMinor === null || !currentDate) {
          if (balanceAfterMinor !== null) {
            runningBalanceMinor = balanceAfterMinor;
          }
          pendingDescParts = [];
          continue;
        }

        const fullDescription = [...pendingDescParts, ...descParts]
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        pendingDescParts = [];

        if (
          !fullDescription ||
          /^(total|subtotal|summary|opening|closing)\b/i.test(fullDescription)
        ) {
          if (balanceAfterMinor !== null) {
            runningBalanceMinor = balanceAfterMinor;
          }
          continue;
        }

        if (options.skippedStatusRegex?.test(fullDescription)) {
          warnings.push(
            `Skipped declined/reverted ${options.institutionLabel || 'PDF'} row: ${fullDescription}.`,
          );
          continue;
        }

        const codeMatch = options.paymentCodePrefixRegex?.exec(fullDescription);
        const rawType = codeMatch ? codeMatch[1].toUpperCase() : null;

        rows.push({
          txDate: currentDate,
          rawDescription: fullDescription,
          amountMinor,
          balanceAfterMinor,
          rawType,
          currency: 'GBP',
        });
        lastEmittedRowIndex = rows.length - 1;
        runningBalanceMinor =
          balanceAfterMinor !== null
            ? balanceAfterMinor
            : runningBalanceMinor !== null
              ? runningBalanceMinor + amountMinor
              : null;
        continue;
      }

      // PATH B: Single-amount, stacked multi-line (Chase UK, Monzo, Starling), or plain-text PDFs
      let body = lineText;
      const dateMatch = DATE_PREFIX_REGEX.exec(lineText);
      let lineStartedWithDate = false;
      if (dateMatch) {
        const parsedDate = parseUkDateToIso(dateMatch[1]);
        if (parsedDate) {
          currentDate = parsedDate;
          body = (dateMatch[2] || '').trim();
          lineStartedWithDate = true;
        }
      }

      const moneyMatches = [...body.matchAll(MONEY_TOKEN_REGEX)];
      if (moneyMatches.length === 0) {
        // Standalone transaction type subtitle right beneath a stacked row (Chase: "Payment", "Transfer", "Purchase")
        if (
          !lineStartedWithDate &&
          pendingDescParts.length === 0 &&
          lastEmittedRowIndex !== null &&
          rows[lastEmittedRowIndex].rawType === null &&
          STANDALONE_TYPE_SUBTITLE_REGEX.test(lineText)
        ) {
          rows[lastEmittedRowIndex].rawType = lineText;
          continue;
        }

        const cleanLine = lineStartedWithDate ? body : lineText;
        if (
          cleanLine &&
          !/^(total|subtotal|summary)\b/i.test(cleanLine) &&
          !TABLE_NOISE_LINE_REGEX.test(cleanLine)
        ) {
          pendingDescParts.push(cleanLine);
          if (pendingDescParts.length > 3) {
            pendingDescParts = pendingDescParts.slice(-3);
          }
        }
        continue;
      }

      if (!currentDate) {
        pendingDescParts = [];
        continue;
      }

      const firstMoneyIdx = moneyMatches[0].index ?? body.length;
      const inlineDesc = body.slice(0, firstMoneyIdx).trim();
      const rawDesc = [...pendingDescParts, inlineDesc]
        .filter((part) => part.length > 0)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      pendingDescParts = [];

      if (
        !rawDesc ||
        /^(total|subtotal|summary|opening|closing)\b/i.test(rawDesc)
      ) {
        continue;
      }

      if (options.skippedStatusRegex?.test(rawDesc)) {
        warnings.push(
          `Skipped declined/reverted ${options.institutionLabel || 'PDF'} row: ${rawDesc}.`,
        );
        continue;
      }

      const codeMatch = options.paymentCodePrefixRegex?.exec(rawDesc);
      const rawType = codeMatch ? codeMatch[1].toUpperCase() : null;

      let amountMinor: number | null = null;
      let balanceAfterMinor: number | null = null;

      if (moneyMatches.length >= 2) {
        const rawAmt = moneyMatches[moneyMatches.length - 2][0];
        const rawBal = moneyMatches[moneyMatches.length - 1][0];
        const parsedAmt = parseUkMoneyToMinor(rawAmt);
        const parsedBal = parseUkMoneyToMinor(rawBal);
        if (parsedAmt === null || parsedBal === null) continue;

        balanceAfterMinor = parsedBal;
        amountMinor = resolveSignedAmountFallback({
          rawAmt,
          parsedAmt,
          balanceAfterMinor: parsedBal,
          runningBalanceMinor,
          rawDesc,
          rawType,
          inflowCodes: options.inflowCodes,
          outflowCodes: options.outflowCodes,
        });
        runningBalanceMinor = parsedBal;
      } else {
        const rawAmt = moneyMatches[0][0];
        const parsedAmt = parseUkMoneyToMinor(rawAmt);
        if (parsedAmt === null || parsedAmt === 0) continue;

        amountMinor = resolveSignedAmountFallback({
          rawAmt,
          parsedAmt,
          balanceAfterMinor: null,
          runningBalanceMinor,
          rawDesc,
          rawType,
          inflowCodes: options.inflowCodes,
          outflowCodes: options.outflowCodes,
        });
        if (runningBalanceMinor !== null) {
          runningBalanceMinor += amountMinor;
        }
      }

      if (amountMinor === null || amountMinor === 0) continue;

      rows.push({
        txDate: currentDate,
        rawDescription: rawDesc,
        amountMinor,
        balanceAfterMinor,
        rawType,
        currency: 'GBP',
      });
      lastEmittedRowIndex = rows.length - 1;
    }
  }

  // Derive opening/closing balances from running balances if statement omitted explicit lines
  if (openingBalanceMinor === null || closingBalanceMinor === null) {
    const withBalance = rows.filter((row) => row.balanceAfterMinor !== null);
    if (withBalance.length > 0) {
      const first = withBalance[0];
      const last = withBalance[withBalance.length - 1];
      const isDescending = first.txDate > last.txDate;
      if (openingBalanceMinor === null) {
        openingBalanceMinor = isDescending
          ? last.balanceAfterMinor! - last.amountMinor
          : first.balanceAfterMinor! - first.amountMinor;
      }
      if (closingBalanceMinor === null) {
        closingBalanceMinor = isDescending
          ? first.balanceAfterMinor!
          : last.balanceAfterMinor!;
      }
    }
  }

  return {
    openingBalanceMinor,
    closingBalanceMinor,
    currency: 'GBP',
    rows,
    warnings,
  };
}
