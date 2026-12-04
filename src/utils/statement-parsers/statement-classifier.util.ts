import {
  ClassifierCategoryRef,
  normalizeUkMerchantName,
  suggestCategoryForMerchant,
} from './merchant-normalizer.util';
import {
  ParsedStatementResult,
  ParsedStatementRow,
} from './statement-parser.types';

export type SuggestedImportTransactionType =
  | 'expense'
  | 'income'
  | 'refund'
  | 'transfer'
  | 'debt_payment';

export type StatementImportRowStatus =
  | 'ready'
  | 'review_required'
  | 'duplicate'
  | 'skipped'
  | 'committed';

export const REVIEW_CONFIDENCE_THRESHOLD = 75;

export interface ClassifierAccountRef {
  id: string;
  name: string;
  type?: string | null;
  account_purpose?: string | null;
  institution?: string | null;
}

export interface ClassifierDebtRef {
  id: string;
  creditor: string;
  debt_type?: string | null;
  linked_account_id?: string | null;
  agreed_monthly_payment_minor?: number | string | null;
  min_monthly_payment_minor?: number | string | null;
  status?: string | null;
}

export interface ClassifierIncomeSourceRef {
  id: string;
  name: string;
  expected_amount_minor: number | string;
  payday_day?: number | null;
  is_active?: boolean;
}

export interface ClassifierRecurringRef {
  id: string;
  note?: string | null;
  amount: number | string;
  category_id?: string | null;
  type: string;
  is_active?: boolean;
}

export interface ClassifierPlannedEventRef {
  id: string;
  title: string;
  direction: string;
  amount_minor: number | string;
  due_date: string;
  status: string;
  category_id?: string | null;
  debt_id?: string | null;
  recurring_id?: string | null;
}

export interface ClassifierExistingTransactionRef {
  id: string;
  account_id: string;
  transfer_to_account_id?: string | null;
  linked_debt_id?: string | null;
  category_id?: string | null;
  amount_minor: number | string;
  type: string;
  date: string;
  note?: string | null;
  merchant_normalized?: string | null;
  import_fingerprint?: string | null;
}

export interface StatementClassificationInput {
  parsedStatement: ParsedStatementResult;
  sourceAccount: ClassifierAccountRef;
  allAccounts: ClassifierAccountRef[];
  categories: ClassifierCategoryRef[];
  debts?: ClassifierDebtRef[];
  incomeSources?: ClassifierIncomeSourceRef[];
  recurringBills?: ClassifierRecurringRef[];
  openPlannedEvents?: ClassifierPlannedEventRef[];
  existingTransactions?: ClassifierExistingTransactionRef[];
  reviewConfidenceThreshold?: number;
}

export interface ClassifiedStatementRow {
  rowIndex: number;
  txDate: string;
  rawDescription: string;
  merchantNormalized: string;
  amountMinor: number;
  balanceAfterMinor: number | null;
  currency: string;
  fingerprint: string;
  suggestedType: SuggestedImportTransactionType;
  suggestedCategoryId: string | null;
  suggestedTransferAccountId: string | null;
  suggestedDebtId: string | null;
  matchedRecurringId: string | null;
  matchedPlannedEventId: string | null;
  matchedIncomeSourceId: string | null;
  duplicateTransactionId: string | null;
  confidenceScore: number;
  rowStatus: StatementImportRowStatus;
  classificationReason: string;
  reviewReasons: string[];
  warnings: string[];
}

export interface StatementReconciliationSummary {
  status: 'reconciled' | 'mismatch' | 'unavailable';
  openingBalanceMinor: number | null;
  openingBalance: number | null;
  closingBalanceMinor: number | null;
  closingBalance: number | null;
  netRowsSumMinor: number;
  netRowsSum: number;
  expectedClosingBalanceMinor: number | null;
  expectedClosingBalance: number | null;
  reconciledBalanceDiffMinor: number | null;
  reconciledBalanceDiff: number | null;
  totalRows: number;
  readyCount: number;
  reviewRequiredCount: number;
  duplicateCount: number;
  transferCount: number;
  debtPaymentCount: number;
  refundCount: number;
  incomeCount: number;
  expenseCount: number;
}

export interface ClassifiedStatementResult {
  institution: ParsedStatementResult['institution'];
  fileFormat: ParsedStatementResult['fileFormat'];
  fileHash: string;
  fileName: string | null;
  statementPeriodStart: string | null;
  statementPeriodEnd: string | null;
  currency: string;
  reconciliation: StatementReconciliationSummary;
  rows: ClassifiedStatementRow[];
  warnings: string[];
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const SALARY_INCOME_KEYWORDS =
  /\b(salary|payroll|wages|bacs\s+credit|hmrc|child\s+benefit|pension|dividend|interest\s+paid|cashback|bonus)\b/i;

const REFUND_KEYWORDS =
  /\b(refund|reversal|reversed|chargeback|return|credit\s+voucher|reimburs(?:e|ement))\b/i;

const TRANSFER_KEYWORDS =
  /\b(transfer|tfr|top-?up|topup|apple\s+pay\s+top-?up|internal\s+transfer|faster\s+payment|own\s+account|to\s+savings|from\s+savings|move\s+to|pot\s+transfer)\b/i;

const DEBT_REPAYMENT_KEYWORDS =
  /\b(barclaycard|amex|american\s+express|mbna|capital\s+one|vanquis|aqua\s+card|virgin\s+money\s+card|halifax\s+(?:credit\s+)?card|credit\s+card\s+payment|card\s+repayment|loan\s+repayment|car\s+finance|vehicle\s+finance|klarna|clearpay|paypal\s+credit|zopa\s+loan|novuna|creation\s+finance)\b/i;

const CARD_PAYMENT_RECEIVED_KEYWORDS =
  /\b(payment\s+received|direct\s+debit\s+payment\s*-?\s*thank\s+you|thank\s+you\s+for\s+your\s+payment|faster\s+payment\s+received|card\s+payment\s+received)\b/i;

const GENERIC_ACCOUNT_STOP_WORDS = new Set([
  'account',
  'main',
  'current',
  'bank',
  'uk',
  'card',
  'joint',
  'personal',
  'private',
  'the',
  'my',
]);

function toMajor(minor: number | null): number | null {
  if (minor === null) return null;
  return Number((minor / 100).toFixed(2));
}

function daysBetweenIso(a: string, b: string): number {
  const pa = Date.parse(`${a.slice(0, 10)}T00:00:00.000Z`);
  const pb = Date.parse(`${b.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(pa) || !Number.isFinite(pb)) return 9999;
  return Math.abs(Math.round((pa - pb) / MS_PER_DAY));
}

function isCreditCardAccount(acc: ClassifierAccountRef): boolean {
  const purpose = (acc.account_purpose || '').toLowerCase();
  const type = (acc.type || '').toLowerCase();
  return (
    purpose === 'credit_card' || type === 'credit' || type === 'credit_card'
  );
}

function tokenizeMeaningful(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !GENERIC_ACCOUNT_STOP_WORDS.has(t));
}

function tokenOverlapScore(a: string, b: string): number {
  const ta = new Set(tokenizeMeaningful(a));
  const tb = new Set(tokenizeMeaningful(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const token of ta) {
    if (tb.has(token)) shared += 1;
  }
  return shared / Math.min(ta.size, tb.size);
}

function buildHistoricalMerchantCategoryMap(
  existingTransactions: ClassifierExistingTransactionRef[],
): Map<string, { categoryId: string; count: number }> {
  const counts = new Map<string, Map<string, number>>();
  for (const tx of existingTransactions) {
    if (!tx.category_id) continue;
    if ((tx.type || '').toLowerCase() === 'transfer') continue;
    const merchant = tx.merchant_normalized
      ? tx.merchant_normalized.trim().toLowerCase()
      : tx.note
        ? normalizeUkMerchantName(tx.note).toLowerCase()
        : '';
    if (!merchant || merchant === 'unknown merchant') continue;

    let catMap = counts.get(merchant);
    if (!catMap) {
      catMap = new Map<string, number>();
      counts.set(merchant, catMap);
    }
    catMap.set(tx.category_id, (catMap.get(tx.category_id) || 0) + 1);
  }

  const bestByMerchant = new Map<
    string,
    { categoryId: string; count: number }
  >();
  for (const [merchant, catMap] of counts.entries()) {
    let bestCat = '';
    let bestCount = 0;
    for (const [catId, count] of catMap.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestCat = catId;
      }
    }
    if (bestCat) {
      bestByMerchant.set(merchant, { categoryId: bestCat, count: bestCount });
    }
  }
  return bestByMerchant;
}

function findMatchingTransferAccount(
  rawDescription: string,
  normalizedMerchant: string,
  sourceAccount: ClassifierAccountRef,
  allAccounts: ClassifierAccountRef[],
): { account: ClassifierAccountRef; score: number } | null {
  const haystack = `${rawDescription} ${normalizedMerchant}`.toLowerCase();
  const candidates = allAccounts.filter(
    (a) => a.id !== sourceAccount.id && !isCreditCardAccount(a),
  );

  let best: { account: ClassifierAccountRef; score: number } | null = null;

  for (const acc of candidates) {
    let score = 0;
    const accNameLower = acc.name.trim().toLowerCase();
    const institutionLower = (acc.institution || '').trim().toLowerCase();
    const purposeLower = (acc.account_purpose || '').trim().toLowerCase();

    if (accNameLower.length >= 4 && haystack.includes(accNameLower)) {
      score = Math.max(score, 95);
    }

    if (
      institutionLower &&
      institutionLower !== 'other' &&
      institutionLower !== (sourceAccount.institution || '').toLowerCase() &&
      new RegExp(`\\b${institutionLower}\\b`, 'i').test(haystack)
    ) {
      score = Math.max(score, 90);
    }

    const nameTokens = tokenizeMeaningful(acc.name);
    if (nameTokens.length > 0) {
      const matchedTokens = nameTokens.filter((t) =>
        new RegExp(`\\b${t}\\b`, 'i').test(haystack),
      );
      if (matchedTokens.length > 0) {
        const ratio = matchedTokens.length / nameTokens.length;
        score = Math.max(score, Math.round(70 + ratio * 22));
      }
    }

    if (
      (purposeLower === 'emergency_fund' && /\bemergency\b/i.test(haystack)) ||
      (purposeLower === 'savings' && /\bsavings?\b/i.test(haystack))
    ) {
      score = Math.max(score, 86);
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { account: acc, score };
    }
  }

  return best && best.score >= 80 ? best : null;
}

function findMatchingDebt(
  rawDescription: string,
  normalizedMerchant: string,
  absAmountMinor: number,
  sourceAccount: ClassifierAccountRef,
  debts: ClassifierDebtRef[],
): { debt: ClassifierDebtRef; score: number } | null {
  const activeDebts = debts.filter(
    (d) => (d.status || 'active').toLowerCase() === 'active',
  );
  if (activeDebts.length === 0) return null;

  const haystack = `${rawDescription} ${normalizedMerchant}`.toLowerCase();
  let best: { debt: ClassifierDebtRef; score: number } | null = null;

  for (const debt of activeDebts) {
    let score = 0;
    const creditorLower = debt.creditor.trim().toLowerCase();

    // Direct credit-card statement match (e.g. payment received on card linked to debt)
    if (
      debt.linked_account_id &&
      debt.linked_account_id === sourceAccount.id &&
      CARD_PAYMENT_RECEIVED_KEYWORDS.test(haystack)
    ) {
      score = Math.max(score, 94);
    }

    if (creditorLower.length >= 3 && haystack.includes(creditorLower)) {
      score = Math.max(score, 93);
    } else {
      const overlap = tokenOverlapScore(debt.creditor, haystack);
      if (overlap >= 0.5) {
        score = Math.max(score, Math.round(74 + overlap * 18));
      }
    }

    // Exact scheduled payment boost when description already has debt cues
    const agreedMinor = Math.round(
      Number(debt.agreed_monthly_payment_minor || 0),
    );
    if (
      score >= 70 &&
      agreedMinor > 0 &&
      Math.abs(absAmountMinor - agreedMinor) <= 100
    ) {
      score = Math.min(97, score + 5);
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { debt, score };
    }
  }

  return best && best.score >= 78 ? best : null;
}

function findMatchingPlannedEvent(
  row: ParsedStatementRow,
  normalizedMerchant: string,
  openPlannedEvents: ClassifierPlannedEventRef[],
  usedPlannedEventIds: Set<string>,
): ClassifierPlannedEventRef | null {
  const desiredDirection = row.amountMinor >= 0 ? 'inflow' : 'outflow';
  const absAmount = Math.abs(row.amountMinor);

  let best: { event: ClassifierPlannedEventRef; score: number } | null = null;

  for (const evt of openPlannedEvents) {
    if (usedPlannedEventIds.has(evt.id)) continue;
    const status = (evt.status || 'planned').toLowerCase();
    if (status === 'paid' || status === 'cancelled' || status === 'skipped') {
      continue;
    }
    if (evt.direction !== desiredDirection) continue;

    const dateDiff = daysBetweenIso(row.txDate, evt.due_date);
    if (dateDiff > 5) continue;

    const evtAmount = Math.max(0, Math.round(Number(evt.amount_minor || 0)));
    const amountDiff = Math.abs(absAmount - evtAmount);
    const amountClose =
      evtAmount > 0 &&
      amountDiff <= Math.max(100, Math.round(evtAmount * 0.05));
    const titleScore = tokenOverlapScore(
      evt.title,
      `${row.rawDescription} ${normalizedMerchant}`,
    );

    if (!amountClose && titleScore < 0.5) continue;
    if (amountClose && (titleScore >= 0.34 || dateDiff <= 2)) {
      const score =
        (amountDiff === 0 ? 50 : 35) +
        Math.round(titleScore * 40) +
        Math.max(0, 10 - dateDiff * 2);
      if (!best || score > best.score) {
        best = { event: evt, score };
      }
    }
  }

  return best && best.score >= 55 ? best.event : null;
}

/**
 * 7-Stage Deterministic UK Statement Classifier, Transfer/Debt Deduplicator,
 * Planned-Event Matcher & Opening/Closing Balance Reconciler (Milestone 8.2,
 * Rules F5 & F12 — 100% local in Node, zero external AI).
 */
export function classifyAndReconcileStatement(
  input: StatementClassificationInput,
): ClassifiedStatementResult {
  const {
    parsedStatement,
    sourceAccount,
    allAccounts,
    categories,
    debts = [],
    incomeSources = [],
    recurringBills = [],
    openPlannedEvents = [],
    existingTransactions = [],
  } = input;

  const reviewThreshold =
    input.reviewConfidenceThreshold ?? REVIEW_CONFIDENCE_THRESHOLD;
  const sourceIsCreditCard = isCreditCardAccount(sourceAccount);

  // Pre-index existing transactions for O(1) fingerprint lookup & fast mirror checks
  const existingByFingerprint = new Map<
    string,
    ClassifierExistingTransactionRef
  >();
  for (const tx of existingTransactions) {
    if (tx.account_id === sourceAccount.id && tx.import_fingerprint) {
      existingByFingerprint.set(tx.import_fingerprint, tx);
    }
  }

  const historicalMerchantCategoryMap =
    buildHistoricalMerchantCategoryMap(existingTransactions);
  const usedPlannedEventIds = new Set<string>();
  const seenPriorDebitsInBatch: Array<{
    merchantLower: string;
    absAmountMinor: number;
    categoryId: string | null;
  }> = [];

  const classifiedRows: ClassifiedStatementRow[] = [];

  for (const row of parsedStatement.rows) {
    const merchantNormalized = normalizeUkMerchantName(row.rawDescription);
    const merchantLower = merchantNormalized.toLowerCase();
    const absAmountMinor = Math.abs(row.amountMinor);
    const isInflow = row.amountMinor > 0;
    const rawHaystack = `${row.rawDescription} ${merchantNormalized}`;
    const reviewReasons: string[] = [];

    let suggestedType: SuggestedImportTransactionType = isInflow
      ? 'income'
      : 'expense';
    let suggestedCategoryId: string | null = null;
    let suggestedTransferAccountId: string | null = null;
    let suggestedDebtId: string | null = null;
    let matchedRecurringId: string | null = null;
    let matchedPlannedEventId: string | null = null;
    let matchedIncomeSourceId: string | null = null;
    let duplicateTransactionId: string | null = null;
    let confidenceScore = 55;
    let classificationReason =
      'Default classification by transaction direction';
    let isDuplicate = false;

    // -------------------------------------------------------------------------
    // STAGE 1: Duplicate Fingerprint, Manual Duplicate & Cross-Account Mirrors
    // -------------------------------------------------------------------------
    const fpMatch = existingByFingerprint.get(row.fingerprint);
    if (fpMatch) {
      isDuplicate = true;
      duplicateTransactionId = fpMatch.id;
      confidenceScore = 100;
      if (fpMatch.type === 'transfer') suggestedType = 'transfer';
      else if (fpMatch.type === 'refund') suggestedType = 'refund';
      else if (fpMatch.linked_debt_id) suggestedType = 'debt_payment';
      else if (fpMatch.type === 'income') suggestedType = 'income';
      else suggestedType = 'expense';
      suggestedCategoryId = fpMatch.category_id ?? null;
      suggestedTransferAccountId = fpMatch.transfer_to_account_id ?? null;
      suggestedDebtId = fpMatch.linked_debt_id ?? null;
      classificationReason =
        'Matches previously imported transaction fingerprint';
    }

    // Cross-account internal transfer mirror (HSBC <-> Chase <-> Revolut)
    if (!isDuplicate) {
      const transferMirror = existingTransactions.find((tx) => {
        if ((tx.type || '').toLowerCase() !== 'transfer') return false;
        const txAbs = Math.abs(Math.round(Number(tx.amount_minor || 0)));
        if (txAbs !== absAmountMinor) return false;
        if (daysBetweenIso(row.txDate, tx.date) > 2) return false;

        // If money arrived into sourceAccount, existing transfer must have transfer_to_account_id === sourceAccount.id
        if (isInflow && tx.transfer_to_account_id === sourceAccount.id) {
          return true;
        }
        // If money left sourceAccount, existing transfer must have account_id === sourceAccount.id
        if (
          !isInflow &&
          tx.account_id === sourceAccount.id &&
          tx.transfer_to_account_id
        ) {
          return true;
        }
        return false;
      });

      if (transferMirror) {
        isDuplicate = true;
        duplicateTransactionId = transferMirror.id;
        suggestedType = 'transfer';
        suggestedTransferAccountId = isInflow
          ? transferMirror.account_id
          : (transferMirror.transfer_to_account_id ?? null);
        confidenceScore = 95;
        classificationReason =
          'Already recorded via matching internal transfer on linked bank account (preventing double-count)';
      }
    }

    // Credit card repayment mirror (card statement inflow matching checking debt payment / transfer)
    if (!isDuplicate && sourceIsCreditCard && isInflow) {
      const linkedDebtIds = new Set(
        debts
          .filter((d) => d.linked_account_id === sourceAccount.id)
          .map((d) => d.id),
      );
      const cardMirror = existingTransactions.find((tx) => {
        if (tx.account_id === sourceAccount.id) return false;
        const txAbs = Math.abs(Math.round(Number(tx.amount_minor || 0)));
        if (txAbs !== absAmountMinor) return false;
        if (daysBetweenIso(row.txDate, tx.date) > 3) return false;
        return (
          tx.transfer_to_account_id === sourceAccount.id ||
          (tx.linked_debt_id !== null &&
            tx.linked_debt_id !== undefined &&
            linkedDebtIds.has(tx.linked_debt_id))
        );
      });

      if (cardMirror) {
        isDuplicate = true;
        duplicateTransactionId = cardMirror.id;
        suggestedType = 'debt_payment';
        suggestedDebtId =
          cardMirror.linked_debt_id ?? Array.from(linkedDebtIds)[0] ?? null;
        confidenceScore = 95;
        classificationReason =
          'Credit card repayment already logged from checking account (preventing double-count)';
      }
    }

    // Manual same-account duplicate check (exact amount, +-1 day, matching merchant)
    if (!isDuplicate) {
      const manualMatch = existingTransactions.find((tx) => {
        if (tx.account_id !== sourceAccount.id) return false;
        const txAbs = Math.abs(Math.round(Number(tx.amount_minor || 0)));
        if (txAbs !== absAmountMinor) return false;
        const txIsInflow = tx.type === 'income' || tx.type === 'refund';
        if (tx.type !== 'transfer' && txIsInflow !== isInflow) return false;
        if (daysBetweenIso(row.txDate, tx.date) > 1) return false;

        const existingMerchant = tx.merchant_normalized
          ? tx.merchant_normalized.toLowerCase()
          : tx.note
            ? normalizeUkMerchantName(tx.note).toLowerCase()
            : '';
        return (
          existingMerchant.length > 0 &&
          (existingMerchant === merchantLower ||
            tokenOverlapScore(existingMerchant, merchantLower) >= 0.7)
        );
      });

      if (manualMatch) {
        isDuplicate = true;
        duplicateTransactionId = manualMatch.id;
        confidenceScore = 90;
        suggestedCategoryId = manualMatch.category_id ?? null;
        classificationReason =
          'Matches existing manual transaction on this account with identical amount and merchant';
      }
    }

    // -------------------------------------------------------------------------
    // STAGE 2–6: Classify non-duplicate rows cleanly
    // -------------------------------------------------------------------------
    if (!isDuplicate) {
      let classified = false;

      // STAGE 2: Credit Card & Loan Repayments (checked before generic transfers so card repayments link to Debts)
      const debtMatch = findMatchingDebt(
        row.rawDescription,
        merchantNormalized,
        absAmountMinor,
        sourceAccount,
        debts,
      );
      const hasDebtKeyword =
        DEBT_REPAYMENT_KEYWORDS.test(rawHaystack) ||
        (sourceIsCreditCard &&
          isInflow &&
          CARD_PAYMENT_RECEIVED_KEYWORDS.test(rawHaystack));

      if (
        (debtMatch && (!isInflow || sourceIsCreditCard)) ||
        (hasDebtKeyword && (!isInflow || sourceIsCreditCard))
      ) {
        suggestedType = 'debt_payment';
        suggestedDebtId = debtMatch?.debt.id ?? null;
        confidenceScore = debtMatch ? debtMatch.score : 65;
        classificationReason = debtMatch
          ? `Matched repayment to active debt "${debtMatch.debt.creditor}"`
          : 'Detected credit card or loan repayment without an unambiguous matching debt record';
        classified = true;
      }

      // STAGE 3: Internal Transfers across HSBC / Chase / Revolut / Savings
      if (!classified && !SALARY_INCOME_KEYWORDS.test(rawHaystack)) {
        const transferAccMatch = findMatchingTransferAccount(
          row.rawDescription,
          merchantNormalized,
          sourceAccount,
          allAccounts,
        );
        const hasTransferCue = TRANSFER_KEYWORDS.test(rawHaystack);

        if (transferAccMatch) {
          suggestedType = 'transfer';
          suggestedTransferAccountId = transferAccMatch.account.id;
          confidenceScore = transferAccMatch.score;
          classificationReason = `Matched internal transfer with account "${transferAccMatch.account.name}"`;
          classified = true;
        } else if (hasTransferCue) {
          suggestedType = 'transfer';
          suggestedTransferAccountId = null;
          confidenceScore = 62;
          classificationReason =
            'Detected bank transfer wording; select destination/source account to link cleanly';
          classified = true;
        }
      }

      // STAGE 4: Refunds (Inflow > 0 matching refund cues or a prior merchant debit — Rule F5)
      if (
        !classified &&
        isInflow &&
        !SALARY_INCOME_KEYWORDS.test(rawHaystack)
      ) {
        const hasRefundCue = REFUND_KEYWORDS.test(rawHaystack);
        const priorBatchDebit = seenPriorDebitsInBatch.find(
          (d) =>
            d.merchantLower === merchantLower &&
            d.absAmountMinor >= absAmountMinor,
        );
        const priorHistoricalDebit = existingTransactions.find((tx) => {
          if (tx.type !== 'expense') return false;
          const txAbs = Math.abs(Math.round(Number(tx.amount_minor || 0)));
          if (txAbs < absAmountMinor) return false;
          const txMerch = tx.merchant_normalized
            ? tx.merchant_normalized.toLowerCase()
            : tx.note
              ? normalizeUkMerchantName(tx.note).toLowerCase()
              : '';
          return (
            txMerch === merchantLower &&
            daysBetweenIso(row.txDate, tx.date) <= 60
          );
        });

        if (hasRefundCue || priorBatchDebit || priorHistoricalDebit) {
          suggestedType = 'refund';
          const inheritedCat =
            priorBatchDebit?.categoryId ??
            priorHistoricalDebit?.category_id ??
            historicalMerchantCategoryMap.get(merchantLower)?.categoryId ??
            suggestCategoryForMerchant(
              merchantNormalized,
              row.rawDescription,
              categories,
              'expense',
            )?.categoryId ??
            null;
          suggestedCategoryId = inheritedCat;
          confidenceScore = hasRefundCue ? 90 : 84;
          classificationReason = hasRefundCue
            ? `Detected refund from "${merchantNormalized}" (reduces category spend, not income)`
            : `Inflow matches recent "${merchantNormalized}" expense — classified as refund`;
          classified = true;
        }
      }

      // STAGE 5: Salaries & Expected Income (Inflow > 0)
      if (!classified && isInflow) {
        suggestedType = 'income';

        const activeSources = incomeSources.filter(
          (s) => s.is_active !== false,
        );
        const matchedSource = activeSources.find((src) => {
          const expectedMinor = Math.round(
            Number(src.expected_amount_minor || 0),
          );
          const amountClose =
            expectedMinor > 0 &&
            Math.abs(absAmountMinor - expectedMinor) <=
              Math.round(expectedMinor * 0.15);
          const nameOverlap = tokenOverlapScore(src.name, rawHaystack) >= 0.4;
          return amountClose || nameOverlap;
        });

        if (matchedSource) {
          matchedIncomeSourceId = matchedSource.id;
          confidenceScore = 94;
          classificationReason = `Matched expected income source "${matchedSource.name}"`;
        } else if (SALARY_INCOME_KEYWORDS.test(rawHaystack)) {
          confidenceScore = 88;
          classificationReason = `Matched UK income/salary pattern ("${merchantNormalized}")`;
        } else if (row.rawType === 'CR') {
          confidenceScore = 76;
          classificationReason = `Bank credit inflow from "${merchantNormalized}"`;
        } else {
          confidenceScore = 60;
          classificationReason = `Unrecognized inflow from "${merchantNormalized}" — confirm income, refund, or transfer`;
        }

        const incCat = suggestCategoryForMerchant(
          merchantNormalized,
          row.rawDescription,
          categories,
          'income',
        );
        if (incCat) suggestedCategoryId = incCat.categoryId;
        classified = true;
      }

      // STAGE 6: Recurring Bills, Historical Merchant Categories & UK Keyword Expense Classification
      if (!classified) {
        suggestedType = 'expense';

        // 6A. Match active recurring bills
        const activeRecurring = recurringBills.filter(
          (r) => r.is_active !== false && r.type === 'expense',
        );
        const recurringMatch = activeRecurring.find((rec) => {
          const recMinor = Math.round(Number(rec.amount || 0) * 100);
          const amountClose =
            recMinor > 0 &&
            Math.abs(absAmountMinor - recMinor) <=
              Math.max(100, Math.round(recMinor * 0.1));
          const noteOverlap = rec.note
            ? tokenOverlapScore(rec.note, rawHaystack) >= 0.4
            : false;
          return amountClose && noteOverlap;
        });

        if (recurringMatch) {
          matchedRecurringId = recurringMatch.id;
          suggestedCategoryId = recurringMatch.category_id ?? null;
          confidenceScore = 92;
          classificationReason = `Matched recurring bill "${recurringMatch.note || merchantNormalized}"`;
        } else {
          // 6B. Historical merchant category memory
          const historicalCat =
            historicalMerchantCategoryMap.get(merchantLower);
          if (historicalCat) {
            suggestedCategoryId = historicalCat.categoryId;
            confidenceScore = historicalCat.count >= 2 ? 91 : 85;
            classificationReason = `Matched historical category for "${merchantNormalized}"`;
          } else {
            // 6C. UK merchant keyword rules
            const keywordCat = suggestCategoryForMerchant(
              merchantNormalized,
              row.rawDescription,
              categories,
              'expense',
            );
            if (keywordCat) {
              suggestedCategoryId = keywordCat.categoryId;
              confidenceScore = keywordCat.confidence;
              classificationReason = keywordCat.reason;
            } else {
              confidenceScore = 55;
              classificationReason = `Uncategorized merchant "${merchantNormalized}"`;
            }
          }
        }

        seenPriorDebitsInBatch.push({
          merchantLower,
          absAmountMinor,
          categoryId: suggestedCategoryId,
        });
      }

      // Match against open Planned Events (for 1-to-1 reconciliation in Milestone 8.3)
      const plannedMatch = findMatchingPlannedEvent(
        row,
        merchantNormalized,
        openPlannedEvents,
        usedPlannedEventIds,
      );
      if (plannedMatch) {
        matchedPlannedEventId = plannedMatch.id;
        usedPlannedEventIds.add(plannedMatch.id);
        if (!suggestedCategoryId && plannedMatch.category_id) {
          suggestedCategoryId = plannedMatch.category_id;
        }
        if (!suggestedDebtId && plannedMatch.debt_id) {
          suggestedDebtId = plannedMatch.debt_id;
        }
        confidenceScore = Math.max(confidenceScore, 90);
      }
    }

    // -------------------------------------------------------------------------
    // STAGE 7: Confidence Thresholding -> ready vs review_required vs duplicate
    // -------------------------------------------------------------------------
    let rowStatus: StatementImportRowStatus;
    if (isDuplicate) {
      rowStatus = 'duplicate';
    } else {
      if (confidenceScore < reviewThreshold) {
        reviewReasons.push(
          `Low classification confidence (${confidenceScore}% < ${reviewThreshold}%).`,
        );
      }
      if (row.currency !== 'GBP') {
        reviewReasons.push(
          `Non-GBP statement row (${row.currency}) requires manual verification.`,
        );
      }
      if (suggestedType === 'transfer' && !suggestedTransferAccountId) {
        reviewReasons.push(
          'Select the linked bank or savings account for this internal transfer.',
        );
      }
      if (
        suggestedType === 'debt_payment' &&
        !suggestedDebtId &&
        debts.length > 0
      ) {
        reviewReasons.push(
          'Select the credit card or loan account for this debt repayment.',
        );
      }
      if (
        suggestedType === 'expense' &&
        !suggestedCategoryId &&
        categories.length > 0
      ) {
        reviewReasons.push('Assign a category before confirming this expense.');
      }

      rowStatus = reviewReasons.length > 0 ? 'review_required' : 'ready';
    }

    classifiedRows.push({
      rowIndex: row.rowIndex,
      txDate: row.txDate,
      rawDescription: row.rawDescription,
      merchantNormalized,
      amountMinor: row.amountMinor,
      balanceAfterMinor: row.balanceAfterMinor,
      currency: row.currency,
      fingerprint: row.fingerprint,
      suggestedType,
      suggestedCategoryId,
      suggestedTransferAccountId,
      suggestedDebtId,
      matchedRecurringId,
      matchedPlannedEventId,
      matchedIncomeSourceId,
      duplicateTransactionId,
      confidenceScore,
      rowStatus,
      classificationReason,
      reviewReasons,
      warnings: [...row.warnings],
    });
  }

  // Opening vs closing balance reconciliation summary
  const netRowsSumMinor = classifiedRows.reduce(
    (sum, r) => sum + r.amountMinor,
    0,
  );
  const { openingBalanceMinor, closingBalanceMinor } = parsedStatement;
  let expectedClosingBalanceMinor: number | null = null;
  let reconciledBalanceDiffMinor: number | null = null;
  let reconciliationStatus: 'reconciled' | 'mismatch' | 'unavailable' =
    'unavailable';

  if (openingBalanceMinor !== null && closingBalanceMinor !== null) {
    expectedClosingBalanceMinor = openingBalanceMinor + netRowsSumMinor;
    reconciledBalanceDiffMinor =
      closingBalanceMinor - expectedClosingBalanceMinor;
    reconciliationStatus =
      reconciledBalanceDiffMinor === 0 ? 'reconciled' : 'mismatch';
  }

  const warnings = [...parsedStatement.warnings];
  if (
    reconciliationStatus === 'mismatch' &&
    reconciledBalanceDiffMinor !== null
  ) {
    const mismatchMsg = `Statement balance reconciliation mismatch of £${(reconciledBalanceDiffMinor / 100).toFixed(2)}.`;
    if (!warnings.some((w) => w.includes('reconciliation'))) {
      warnings.push(mismatchMsg);
    }
  }

  const reconciliation: StatementReconciliationSummary = {
    status: reconciliationStatus,
    openingBalanceMinor,
    openingBalance: toMajor(openingBalanceMinor),
    closingBalanceMinor,
    closingBalance: toMajor(closingBalanceMinor),
    netRowsSumMinor,
    netRowsSum: toMajor(netRowsSumMinor) ?? 0,
    expectedClosingBalanceMinor,
    expectedClosingBalance: toMajor(expectedClosingBalanceMinor),
    reconciledBalanceDiffMinor,
    reconciledBalanceDiff: toMajor(reconciledBalanceDiffMinor),
    totalRows: classifiedRows.length,
    readyCount: classifiedRows.filter((r) => r.rowStatus === 'ready').length,
    reviewRequiredCount: classifiedRows.filter(
      (r) => r.rowStatus === 'review_required',
    ).length,
    duplicateCount: classifiedRows.filter((r) => r.rowStatus === 'duplicate')
      .length,
    transferCount: classifiedRows.filter((r) => r.suggestedType === 'transfer')
      .length,
    debtPaymentCount: classifiedRows.filter(
      (r) => r.suggestedType === 'debt_payment',
    ).length,
    refundCount: classifiedRows.filter((r) => r.suggestedType === 'refund')
      .length,
    incomeCount: classifiedRows.filter((r) => r.suggestedType === 'income')
      .length,
    expenseCount: classifiedRows.filter((r) => r.suggestedType === 'expense')
      .length,
  };

  return {
    institution: parsedStatement.institution,
    fileFormat: parsedStatement.fileFormat,
    fileHash: parsedStatement.fileHash,
    fileName: parsedStatement.fileName,
    statementPeriodStart: parsedStatement.statementPeriodStart,
    statementPeriodEnd: parsedStatement.statementPeriodEnd,
    currency: parsedStatement.currency,
    reconciliation,
    rows: classifiedRows,
    warnings,
  };
}
