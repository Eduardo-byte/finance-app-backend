import { ChaseUkStatementParser } from './chase-uk.parser';
import { GenericCsvStatementParser } from './generic-csv.parser';
import { HsbcUkStatementParser } from './hsbc-uk.parser';
import { extractPdfTextLocally } from './pdf-text-extractor.util';
import { RevolutUkStatementParser } from './revolut-uk.parser';
import {
  computeFileHash,
  finalizeParsedRows,
  MAX_STATEMENT_FILE_BYTES,
  parseCsvRows,
  ParsedStatementResult,
  StatementFileFormat,
  StatementInstitution,
  StatementParserAdapter,
  StatementParserContext,
} from './statement-parser.types';

export interface ParseStatementRequest {
  buffer: Buffer;
  fileName?: string | null;
  fileFormat?: StatementFileFormat;
  institution?: StatementInstitution | 'auto';
  accountId?: string | null;
}

export class StatementParserRegistry {
  private readonly adapters: StatementParserAdapter[] = [];

  constructor(initialAdapters?: StatementParserAdapter[]) {
    const defaults = initialAdapters ?? [
      new HsbcUkStatementParser(),
      new ChaseUkStatementParser(),
      new RevolutUkStatementParser(),
      new GenericCsvStatementParser(),
    ];
    for (const adapter of defaults) {
      this.register(adapter);
    }
  }

  register(adapter: StatementParserAdapter): void {
    const existingIdx = this.adapters.findIndex(
      (a) => a.institution === adapter.institution,
    );
    if (existingIdx >= 0) {
      this.adapters[existingIdx] = adapter;
    } else {
      this.adapters.push(adapter);
    }
  }

  listSupportedInstitutions(): Array<{
    institution: StatementInstitution;
    supportedFormats: ReadonlyArray<StatementFileFormat>;
  }> {
    return this.adapters.map((a) => ({
      institution: a.institution,
      supportedFormats: a.supportedFormats,
    }));
  }

  detectFileFormat(
    buffer: Buffer,
    fileName?: string | null,
  ): StatementFileFormat {
    const header = buffer.subarray(0, 8).toString('ascii');
    if (header.includes('%PDF-')) return 'pdf';

    const lowerName = (fileName || '').trim().toLowerCase();
    if (lowerName.endsWith('.pdf')) return 'pdf';
    return 'csv';
  }

  private resolveAdapter(
    ctx: StatementParserContext,
    requestedInstitution?: StatementInstitution | 'auto',
  ): StatementParserAdapter {
    if (requestedInstitution && requestedInstitution !== 'auto') {
      const explicit = this.adapters.find(
        (a) => a.institution === requestedInstitution,
      );
      if (!explicit) {
        throw new Error(
          `Unsupported statement institution: ${requestedInstitution}.`,
        );
      }
      if (!explicit.supportedFormats.includes(ctx.fileFormat)) {
        throw new Error(
          `${requestedInstitution} parser does not support ${ctx.fileFormat.toUpperCase()} statements.`,
        );
      }
      return explicit;
    }

    let bestAdapter: StatementParserAdapter | null = null;
    let bestScore = 0;

    for (const adapter of this.adapters) {
      if (!adapter.supportedFormats.includes(ctx.fileFormat)) continue;
      const score = adapter.canParse(ctx);
      if (score > bestScore) {
        bestScore = score;
        bestAdapter = adapter;
      }
    }

    if (!bestAdapter || bestScore <= 0) {
      throw new Error(
        `Could not automatically detect bank format for this ${ctx.fileFormat.toUpperCase()} statement. Please select HSBC, Chase, Revolut, or Generic CSV.`,
      );
    }

    return bestAdapter;
  }

  /**
   * Parses a UK bank statement (CSV or PDF) 100% locally in Node.js with zero
   * external AI or third-party uploads (Rule F12).
   */
  async parseStatement(
    request: ParseStatementRequest,
  ): Promise<ParsedStatementResult> {
    const { buffer } = request;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new Error('Statement file buffer is empty.');
    }
    if (buffer.length > MAX_STATEMENT_FILE_BYTES) {
      throw new Error(
        `Statement file exceeds the maximum allowed size of ${MAX_STATEMENT_FILE_BYTES / (1024 * 1024)} MB.`,
      );
    }

    const fileFormat =
      request.fileFormat ?? this.detectFileFormat(buffer, request.fileName);
    const fileHash = computeFileHash(buffer);

    let rawText: string;
    let csvRows: string[][] | undefined;
    let pdfVisualPages: StatementParserContext['pdfVisualPages'];

    if (fileFormat === 'pdf') {
      const extracted = await extractPdfTextLocally(buffer);
      rawText = extracted.text;
      pdfVisualPages = extracted.visualPages;
    } else {
      rawText = buffer.toString('utf8');
      csvRows = parseCsvRows(rawText);
    }

    const ctx: StatementParserContext = {
      fileFormat,
      rawText,
      csvRows,
      pdfVisualPages,
      fileName: request.fileName ?? null,
      accountId: request.accountId ?? null,
    };

    const adapter = this.resolveAdapter(ctx, request.institution);
    const output = adapter.parse(ctx);
    const rows = finalizeParsedRows(output.rows, request.accountId);

    const dates = rows.map((r) => r.txDate).sort();
    const statementPeriodStart =
      output.statementPeriodStart ?? (dates.length > 0 ? dates[0] : null);
    const statementPeriodEnd =
      output.statementPeriodEnd ??
      (dates.length > 0 ? dates[dates.length - 1] : null);

    let reconciledBalanceDiffMinor: number | null = null;
    if (
      output.openingBalanceMinor !== null &&
      output.closingBalanceMinor !== null
    ) {
      const netSumMinor = rows.reduce((sum, r) => sum + r.amountMinor, 0);
      const expectedClosingMinor = output.openingBalanceMinor + netSumMinor;
      reconciledBalanceDiffMinor =
        output.closingBalanceMinor - expectedClosingMinor;
    }

    const warnings = [...(output.warnings ?? [])];
    if (
      reconciledBalanceDiffMinor !== null &&
      reconciledBalanceDiffMinor !== 0
    ) {
      warnings.push(
        `Opening/closing balance reconciliation difference of £${(reconciledBalanceDiffMinor / 100).toFixed(2)} — review parsed rows before confirming.`,
      );
    }

    return {
      institution: adapter.institution,
      fileFormat,
      fileHash,
      fileName: request.fileName ?? null,
      openingBalanceMinor: output.openingBalanceMinor,
      closingBalanceMinor: output.closingBalanceMinor,
      reconciledBalanceDiffMinor,
      statementPeriodStart,
      statementPeriodEnd,
      currency: output.currency || 'GBP',
      rows,
      warnings,
    };
  }
}
