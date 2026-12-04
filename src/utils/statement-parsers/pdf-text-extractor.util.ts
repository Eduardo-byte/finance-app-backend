import { MAX_STATEMENT_FILE_BYTES } from './statement-parser.types';

interface PdfJsTextItem {
  str: string;
  transform: number[];
  width?: number;
}

interface PdfJsPageData {
  getTextContent: (options?: {
    normalizeWhitespace?: boolean;
    disableCombineTextItems?: boolean;
  }) => Promise<{ items: PdfJsTextItem[] }>;
}

interface PdfParseOptions {
  pagerender?: (pageData: PdfJsPageData) => Promise<string>;
}

interface PdfParseResult {
  numpages: number;
  text: string;
}

type PdfParseFn = (
  dataBuffer: Buffer,
  options?: PdfParseOptions,
) => Promise<PdfParseResult>;

/**
 * Reconstructs visual table lines on a PDF page by grouping text fragments
 * sharing the same vertical Y coordinate (within 2pt tolerance) and ordering
 * fragments left-to-right by X coordinate. Preserves clear column gaps ("  ")
 * for multi-column UK bank statements (Date | Description | Paid Out | Paid In | Balance).
 */
async function renderPagePreservingTableRows(
  pageData: PdfJsPageData,
): Promise<string> {
  const textContent = await pageData.getTextContent({
    normalizeWhitespace: false,
    disableCombineTextItems: false,
  });

  const rowsByY = new Map<number, Array<{ x: number; str: string }>>();

  for (const item of textContent.items) {
    const trimmed = item.str?.trim();
    if (!trimmed) continue;

    const x = Number(item.transform?.[4] ?? 0);
    const y = Number(item.transform?.[5] ?? 0);
    // Bucket within 2pt vertical tolerance so slightly misaligned columns stay on 1 line
    const yBucket = Math.round(y / 2) * 2;
    const existing = rowsByY.get(yBucket) || [];
    existing.push({ x, str: trimmed });
    rowsByY.set(yBucket, existing);
  }

  const sortedYKeys = Array.from(rowsByY.keys()).sort((a, b) => b - a);
  const lines: string[] = [];

  for (const yKey of sortedYKeys) {
    const cols = rowsByY.get(yKey)!;
    cols.sort((a, b) => a.x - b.x);

    let line = '';
    let prevX = -Infinity;
    for (const col of cols) {
      if (line.length === 0) {
        line = col.str;
      } else {
        const gap = col.x - prevX;
        line += gap > 25 ? `  ${col.str}` : ` ${col.str}`;
      }
      prevX = col.x + col.str.length * 4;
    }

    if (line.trim().length > 0) {
      lines.push(line.trim());
    }
  }

  return lines.join('\n');
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

/**
 * Pure-Node fallback extractor for minimal uncompressed PDF streams (e.g.
 * synthetic offline test fixtures) if pdf-parse cannot parse a barebones stream.
 */
function extractUncompressedPdfTextFallback(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const lines: string[] = [];
  const btRegex = /BT([\s\S]*?)ET/g;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = btRegex.exec(raw)) !== null) {
    const block = blockMatch[1];
    const lineParts: string[] = [];

    // Match (text) Tj or [(text) -10 (more)] TJ
    const tokenRegex =
      /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
    let tok: RegExpExecArray | null;
    while ((tok = tokenRegex.exec(block)) !== null) {
      if (tok[1] !== undefined) {
        lineParts.push(unescapePdfLiteral(tok[1]));
      } else if (tok[2] !== undefined) {
        const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
        let inner: RegExpExecArray | null;
        let combined = '';
        while ((inner = innerRegex.exec(tok[2])) !== null) {
          combined += unescapePdfLiteral(inner[1]);
        }
        if (combined) lineParts.push(combined);
      }
    }

    if (lineParts.length > 0) {
      lines.push(lineParts.join('\n'));
    }
  }

  return lines.join('\n').trim();
}

/**
 * Extracts text from a bank statement PDF 100% locally in Node.js using
 * pure-JS pdf-parse (zero external AI or network transmission — Rule F12).
 */
export async function extractPdfTextLocally(
  buffer: Buffer,
): Promise<{ text: string; pageCount: number }> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Statement PDF buffer is empty.');
  }
  if (buffer.length > MAX_STATEMENT_FILE_BYTES) {
    throw new Error(
      `Statement PDF exceeds the maximum allowed size of ${MAX_STATEMENT_FILE_BYTES / (1024 * 1024)} MB.`,
    );
  }
  const header = buffer.subarray(0, 8).toString('ascii');
  if (!header.includes('%PDF-')) {
    throw new Error('Uploaded file does not have a valid %PDF- header.');
  }

  try {
    // Load lib/pdf-parse.js directly to avoid pdf-parse's CLI self-test wrapper
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require('pdf-parse/lib/pdf-parse') as PdfParseFn;
    const result = await pdfParse(buffer, {
      pagerender: renderPagePreservingTableRows,
    });
    const text = (result?.text || '').trim();
    if (text.length > 0) {
      return {
        text,
        pageCount: Math.max(1, Number(result.numpages || 1)),
      };
    }
  } catch {
    // Fall through to uncompressed text-operator fallback below
  }

  const fallbackText = extractUncompressedPdfTextFallback(buffer);
  if (!fallbackText) {
    throw new Error(
      'Unable to extract readable text from this PDF. If it is a scanned image PDF, please export the statement as CSV or a digital text PDF from your bank.',
    );
  }

  return {
    text: fallbackText,
    pageCount: 1,
  };
}
