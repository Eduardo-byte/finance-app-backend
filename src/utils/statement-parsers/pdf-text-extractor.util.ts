import { MAX_STATEMENT_FILE_BYTES } from './statement-parser.types';

export interface PdfVisualFragment {
  x: number;
  right: number;
  str: string;
}

export interface PdfVisualLine {
  y: number;
  text: string;
  fragments: PdfVisualFragment[];
}

export interface ExtractedPdfResult {
  text: string;
  pageCount: number;
  visualPages: PdfVisualLine[][];
}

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

function buildVisualLinesFromItems(items: PdfJsTextItem[]): PdfVisualLine[] {
  const rowsByY = new Map<number, PdfVisualFragment[]>();

  for (const item of items) {
    const trimmed = item.str?.trim();
    if (!trimmed) continue;

    const x = Number(item.transform?.[4] ?? 0);
    const width = Number(item.width ?? trimmed.length * 4);
    const y = Number(item.transform?.[5] ?? 0);
    // Bucket within 2pt vertical tolerance so slightly misaligned columns stay on 1 line
    const yBucket = Math.round(y / 2) * 2;
    const existing = rowsByY.get(yBucket) || [];
    existing.push({
      x,
      right: x + (width > 0 ? width : trimmed.length * 4),
      str: trimmed,
    });
    rowsByY.set(yBucket, existing);
  }

  const sortedYKeys = Array.from(rowsByY.keys()).sort((a, b) => b - a);
  const visualLines: PdfVisualLine[] = [];

  for (const yKey of sortedYKeys) {
    const fragments = rowsByY.get(yKey)!;
    fragments.sort((a, b) => a.x - b.x);

    let line = '';
    let prevRight = -Infinity;
    for (const frag of fragments) {
      if (line.length === 0) {
        line = frag.str;
      } else {
        const gap = frag.x - prevRight;
        line += gap > 25 ? `  ${frag.str}` : ` ${frag.str}`;
      }
      prevRight = Math.max(frag.right, frag.x + frag.str.length * 4);
    }

    const trimmedLine = line.trim();
    if (trimmedLine.length > 0) {
      visualLines.push({
        y: yKey,
        text: trimmedLine,
        fragments,
      });
    }
  }

  return visualLines;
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

function buildFallbackVisualPages(text: string): PdfVisualLine[][] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  return [
    lines.map((line, index) => ({
      y: 760 - index * 14,
      text: line,
      fragments: [{ x: 40, right: 40 + line.length * 5, str: line }],
    })),
  ];
}

/**
 * Extracts text AND column-preserving visual line coordinates from a bank
 * statement PDF 100% locally in Node.js using pure-JS pdf-parse (zero external
 * AI or network transmission — Rule F12).
 */
export async function extractPdfTextLocally(
  buffer: Buffer,
): Promise<ExtractedPdfResult> {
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
    const visualPages: PdfVisualLine[][] = [];
    const result = await pdfParse(buffer, {
      pagerender: async (pageData: PdfJsPageData) => {
        const textContent = await pageData.getTextContent({
          normalizeWhitespace: false,
          disableCombineTextItems: false,
        });
        const visualLines = buildVisualLinesFromItems(textContent.items);
        visualPages.push(visualLines);
        return visualLines.map((line) => line.text).join('\n');
      },
    });
    const text = (result?.text || '').trim();
    if (text.length > 0) {
      return {
        text,
        pageCount: Math.max(
          1,
          Number(result.numpages || visualPages.length || 1),
        ),
        visualPages,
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
    visualPages: buildFallbackVisualPages(fallbackText),
  };
}
