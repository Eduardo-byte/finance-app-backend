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

export class GenericCsvStatementParser implements StatementParserAdapter {
  readonly institution = 'generic_csv' as const;
  readonly supportedFormats = ['csv', 'pdf'] as const;

  canParse(ctx: StatementParserContext): number {
    if (ctx.fileFormat === 'pdf') {
      return ctx.rawText.trim().length > 0 ? 40 : 0;
    }
    const rows = ctx.csvRows ?? parseCsvRows(ctx.rawText);
    if (rows.length < 2) return 0;

    const headers = rows[0];
    const hasDate = findColumnIndex(headers, ['date']) >= 0;
    const hasDesc =
      findColumnIndex(headers, [
        'description',
        'details',
        'merchant',
        'narrative',
        'payee',
        'memo',
      ]) >= 0;
    const hasMoney =
      findColumnIndex(headers, [
        'amount',
        'value',
        'debit',
        'credit',
        'paid out',
        'paid in',
        'money out',
        'money in',
      ]) >= 0;

    return hasDate && hasDesc && hasMoney ? 50 : 10;
  }

  parse(ctx: StatementParserContext): StatementParserAdapterOutput {
    if (ctx.fileFormat === 'pdf') {
      return parseDynamicBankPdf(ctx.rawText, ctx.pdfVisualPages, {
        institutionLabel: 'UK Bank',
      });
    }
    const csvRows = ctx.csvRows ?? parseCsvRows(ctx.rawText);
    const warnings: string[] = [];
    const rows: ParsedStatementRowDraft[] = [];

    if (csvRows.length < 2) {
      return {
        openingBalanceMinor: null,
        closingBalanceMinor: null,
        currency: 'GBP',
        rows: [],
        warnings: ['CSV contained no transaction rows.'],
      };
    }

    const headers = csvRows[0];
    const dateCol = findColumnIndex(headers, ['date']);
    const descCol = findColumnIndex(headers, [
      'description',
      'details',
      'merchant',
      'narrative',
      'payee',
      'memo',
    ]);
    const amountCol = findColumnIndex(headers, ['amount', 'value']);
    const debitCol = findColumnIndex(headers, [
      'paid out',
      'debit',
      'money out',
      'outflow',
    ]);
    const creditCol = findColumnIndex(headers, [
      'paid in',
      'credit',
      'money in',
      'inflow',
    ]);
    const balanceCol = findColumnIndex(headers, ['balance']);

    for (let i = 1; i < csvRows.length; i += 1) {
      const cells = csvRows[i];
      const txDate = parseUkDateToIso(cells[dateCol >= 0 ? dateCol : 0]);
      if (!txDate) continue;

      const rawDescription = (cells[descCol >= 0 ? descCol : 1] || '').trim();
      if (!rawDescription) continue;

      let amountMinor: number | null = null;
      if (debitCol >= 0 || creditCol >= 0) {
        const debit =
          debitCol >= 0 ? parseUkMoneyToMinor(cells[debitCol]) : null;
        const credit =
          creditCol >= 0 ? parseUkMoneyToMinor(cells[creditCol]) : null;
        if (debit !== null && debit !== 0) amountMinor = -Math.abs(debit);
        else if (credit !== null && credit !== 0)
          amountMinor = Math.abs(credit);
      } else if (amountCol >= 0) {
        amountMinor = parseUkMoneyToMinor(cells[amountCol]);
      }

      if (amountMinor === null || amountMinor === 0) {
        warnings.push(`Skipped CSV row ${i + 1}: missing or zero amount.`);
        continue;
      }

      const balanceAfterMinor =
        balanceCol >= 0 ? parseUkMoneyToMinor(cells[balanceCol]) : null;

      rows.push({
        txDate,
        rawDescription,
        amountMinor,
        balanceAfterMinor,
        rawType: null,
        currency: 'GBP',
      });
    }

    const withBalance = rows.filter((r) => r.balanceAfterMinor !== null);
    let openingBalanceMinor: number | null = null;
    let closingBalanceMinor: number | null = null;
    if (withBalance.length > 0) {
      const first = withBalance[0];
      const last = withBalance[withBalance.length - 1];
      if (first.txDate > last.txDate) {
        openingBalanceMinor = last.balanceAfterMinor! - last.amountMinor;
        closingBalanceMinor = first.balanceAfterMinor!;
      } else {
        openingBalanceMinor = first.balanceAfterMinor! - first.amountMinor;
        closingBalanceMinor = last.balanceAfterMinor!;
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
}
