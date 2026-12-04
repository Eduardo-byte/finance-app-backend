import {
  classifyAndReconcileStatement,
  ClassifierAccountRef,
  ClassifierCategoryRef,
  ClassifierDebtRef,
  normalizeUkMerchantName,
  StatementParserRegistry,
} from 'src/utils/statement-parsers';

const ACCOUNTS: ClassifierAccountRef[] = [
  {
    id: 'acc-hsbc',
    name: 'HSBC Main',
    type: 'checking',
    account_purpose: 'spending',
    institution: 'hsbc',
  },
  {
    id: 'acc-chase',
    name: 'Chase Savings',
    type: 'savings',
    account_purpose: 'emergency_fund',
    institution: 'chase',
  },
  {
    id: 'acc-revolut',
    name: 'Revolut Travel',
    type: 'checking',
    account_purpose: 'spending',
    institution: 'revolut',
  },
  {
    id: 'acc-barclaycard',
    name: 'Barclaycard 0%',
    type: 'credit_card',
    account_purpose: 'credit_card',
    institution: 'other',
  },
];

const CATEGORIES: ClassifierCategoryRef[] = [
  { id: 'cat-groceries', name: 'Groceries', type: 'expense' },
  { id: 'cat-bills', name: 'Bills & Utilities', type: 'expense' },
  { id: 'cat-fuel', name: 'Fuel', type: 'expense' },
  { id: 'cat-dining', name: 'Dining Out', type: 'expense' },
  { id: 'cat-shopping', name: 'Shopping', type: 'expense' },
  { id: 'cat-salary', name: 'Salary', type: 'income' },
];

const DEBTS: ClassifierDebtRef[] = [
  {
    id: 'debt-barclaycard',
    creditor: 'Barclaycard',
    debt_type: 'credit_card',
    linked_account_id: 'acc-barclaycard',
    agreed_monthly_payment_minor: 30000,
    min_monthly_payment_minor: 5000,
    status: 'active',
  },
];

describe('Deterministic Statement Classifier, Deduplicator & Reconciler (Milestone 8.2)', () => {
  const registry = new StatementParserRegistry();

  it('normalizes messy UK bank descriptions across HSBC, Chase, and Revolut cleanly', () => {
    expect(normalizeUkMerchantName('VIS TESCO STORES 2345 LONDON GB')).toBe(
      'Tesco',
    );
    expect(normalizeUkMerchantName('))) COSTA COFFEE 1042 CARD 4821')).toBe(
      'Costa Coffee',
    );
    expect(normalizeUkMerchantName('DD OCTOPUS ENERGY LTD REF 991234')).toBe(
      'Octopus Energy',
    );
    expect(normalizeUkMerchantName('AMZNMKTPLACE AMAZON.CO.UK ON 14 AUG')).toBe(
      'Amazon',
    );
    expect(
      normalizeUkMerchantName('CARD PAYMENT TO SAINSBURYS SUPERSTORE 0412'),
    ).toBe("Sainsbury's");
  });

  it('classifies salaries, recurring bills, planned events, UK merchants, refunds, transfers, and debt repayments on an HSBC CSV', async () => {
    const hsbcCsv = Buffer.from(
      [
        'Date,Description,Paid out,Paid in,Balance',
        '01/08/2026,"VIS TESCO STORES 2345 LONDON GB",65.40,,1934.60',
        '05/08/2026,"DD OCTOPUS ENERGY LTD REF 8821",142.50,,1792.10',
        '10/08/2026,"TFR TO CHASE SAVINGS",500.00,,1292.10',
        '12/08/2026,"BP BARCLAYCARD PAYMENT",300.00,,992.10',
        '14/08/2026,"AMZNMKTPLACE AMAZON.CO.UK",42.00,,950.10',
        '16/08/2026,"AMZNMKTPLACE AMAZON.CO.UK REFUND",,42.00,992.10',
        '25/08/2026,"CR ACME TECH LTD SALARY",,2440.00,3432.10',
      ].join('\n'),
      'utf8',
    );

    const parsed = await registry.parseStatement({
      buffer: hsbcCsv,
      fileName: 'hsbc-aug.csv',
      accountId: 'acc-hsbc',
    });

    const result = classifyAndReconcileStatement({
      parsedStatement: parsed,
      sourceAccount: ACCOUNTS[0], // HSBC Main
      allAccounts: ACCOUNTS,
      categories: CATEGORIES,
      debts: DEBTS,
      incomeSources: [
        {
          id: 'inc-primary',
          name: 'Acme Tech Salary',
          expected_amount_minor: 244000,
          payday_day: 25,
          is_active: true,
        },
      ],
      recurringBills: [
        {
          id: 'rec-octopus',
          note: 'Octopus Energy',
          amount: 142.5,
          category_id: 'cat-bills',
          type: 'expense',
          is_active: true,
        },
      ],
      openPlannedEvents: [
        {
          id: 'evt-octopus-aug',
          title: 'Octopus Energy Direct Debit',
          direction: 'outflow',
          amount_minor: 14250,
          due_date: '2026-08-05',
          status: 'planned',
          category_id: 'cat-bills',
          recurring_id: 'rec-octopus',
        },
      ],
    });

    // Opening vs closing reconciled to 0p!
    expect(result.reconciliation.status).toBe('reconciled');
    expect(result.reconciliation.reconciledBalanceDiffMinor).toBe(0);
    expect(result.reconciliation.readyCount).toBe(7);
    expect(result.reconciliation.reviewRequiredCount).toBe(0);

    // 1. Tesco -> Groceries expense
    expect(result.rows[0]).toMatchObject({
      merchantNormalized: 'Tesco',
      suggestedType: 'expense',
      suggestedCategoryId: 'cat-groceries',
      rowStatus: 'ready',
    });

    // 2. Octopus Energy -> matched recurring bill + matched planned event for 1-to-1 reconciliation
    expect(result.rows[1]).toMatchObject({
      merchantNormalized: 'Octopus Energy',
      suggestedType: 'expense',
      suggestedCategoryId: 'cat-bills',
      matchedRecurringId: 'rec-octopus',
      matchedPlannedEventId: 'evt-octopus-aug',
      rowStatus: 'ready',
    });

    // 3. Transfer to Chase Savings -> internal transfer (zero expense inflation!)
    expect(result.rows[2]).toMatchObject({
      suggestedType: 'transfer',
      suggestedTransferAccountId: 'acc-chase',
      rowStatus: 'ready',
    });

    // 4. Barclaycard Payment -> debt_payment linked to active Barclaycard debt!
    expect(result.rows[3]).toMatchObject({
      suggestedType: 'debt_payment',
      suggestedDebtId: 'debt-barclaycard',
      rowStatus: 'ready',
    });

    // 5 & 6. Amazon purchase + Amazon refund -> refund inherits Shopping category (NEVER fake income!)
    expect(result.rows[4]).toMatchObject({
      merchantNormalized: 'Amazon',
      suggestedType: 'expense',
      suggestedCategoryId: 'cat-shopping',
    });
    expect(result.rows[5]).toMatchObject({
      merchantNormalized: 'Amazon',
      suggestedType: 'refund',
      suggestedCategoryId: 'cat-shopping',
      rowStatus: 'ready',
    });

    // 7. Salary -> matched primary income source
    expect(result.rows[6]).toMatchObject({
      suggestedType: 'income',
      matchedIncomeSourceId: 'inc-primary',
      rowStatus: 'ready',
    });
  });

  it('deduplicates cross-account HSBC <-> Chase transfer mirrors, credit card repayment mirrors, and exact fingerprints', async () => {
    // Scenario A: Importing Chase statement containing +£500.00 from HSBC (already recorded as HSBC->Chase transfer)
    const chaseCsv = Buffer.from(
      [
        'Date,Transaction Description,Transaction Type,Amount (GBP),Currency,Balance',
        '2026-08-10,Faster Payment From HSBC Main,Faster Payment,500.00,GBP,1500.00',
        '2026-08-12,Shell Service Station,Purchase,-55.00,GBP,1445.00',
      ].join('\n'),
      'utf8',
    );
    const parsedChase = await registry.parseStatement({
      buffer: chaseCsv,
      fileName: 'chase.csv',
      accountId: 'acc-chase',
    });

    const classifiedChase = classifyAndReconcileStatement({
      parsedStatement: parsedChase,
      sourceAccount: ACCOUNTS[1], // Chase Savings
      allAccounts: ACCOUNTS,
      categories: CATEGORIES,
      debts: DEBTS,
      existingTransactions: [
        // Existing HSBC -> Chase transfer already imported on 2026-08-10
        {
          id: 'tx-hsbc-to-chase',
          account_id: 'acc-hsbc',
          transfer_to_account_id: 'acc-chase',
          amount_minor: 50000,
          type: 'transfer',
          date: '2026-08-10',
          note: 'Transfer to Chase Savings',
        },
        // Existing exact fingerprint for Shell fuel transaction
        {
          id: 'tx-shell-existing',
          account_id: 'acc-chase',
          category_id: 'cat-fuel',
          amount_minor: 5500,
          type: 'expense',
          date: '2026-08-12',
          import_fingerprint: parsedChase.rows[1].fingerprint,
        },
      ],
    });

    // Both rows cleanly marked duplicate — zero double-counted transfers & zero duplicate imports!
    expect(classifiedChase.rows[0]).toMatchObject({
      suggestedType: 'transfer',
      suggestedTransferAccountId: 'acc-hsbc',
      rowStatus: 'duplicate',
      duplicateTransactionId: 'tx-hsbc-to-chase',
    });
    expect(classifiedChase.rows[1]).toMatchObject({
      rowStatus: 'duplicate',
      duplicateTransactionId: 'tx-shell-existing',
      confidenceScore: 100,
    });
    expect(classifiedChase.reconciliation.duplicateCount).toBe(2);

    // Scenario B: Importing Barclaycard statement containing "+£300 Payment Received - Thank You"
    // when checking already logged the £300 repayment 1 day earlier -> duplicate (zero double-counting!)
    const cardCsv = Buffer.from(
      [
        'Date,Description,Amount',
        '13/08/2026,"DIRECT DEBIT PAYMENT - THANK YOU",300.00',
      ].join('\n'),
      'utf8',
    );
    const parsedCard = await registry.parseStatement({
      buffer: cardCsv,
      fileName: 'barclaycard.csv',
      institution: 'generic_csv',
      accountId: 'acc-barclaycard',
    });

    const classifiedCard = classifyAndReconcileStatement({
      parsedStatement: parsedCard,
      sourceAccount: ACCOUNTS[3], // Barclaycard credit card
      allAccounts: ACCOUNTS,
      categories: CATEGORIES,
      debts: DEBTS,
      existingTransactions: [
        {
          id: 'tx-checking-card-pay',
          account_id: 'acc-hsbc',
          linked_debt_id: 'debt-barclaycard',
          amount_minor: 30000,
          type: 'transfer',
          date: '2026-08-12',
          note: 'Barclaycard payment',
        },
      ],
    });

    expect(classifiedCard.rows[0]).toMatchObject({
      suggestedType: 'debt_payment',
      suggestedDebtId: 'debt-barclaycard',
      rowStatus: 'duplicate',
      duplicateTransactionId: 'tx-checking-card-pay',
    });
  });

  it('flags ambiguous transfers, unknown merchants, non-GBP Revolut rows as review_required and detects balance mismatch', async () => {
    const revolutCsv = Buffer.from(
      [
        'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
        'CARD_PAYMENT,Current,2026-08-02 10:00:00,2026-08-02 10:01:00,Mysterious Local Shop XYZ,-18.99,0.00,GBP,COMPLETED,481.01',
        'TRANSFER,Current,2026-08-03 11:00:00,2026-08-03 11:01:00,Internal Transfer Unknown Pot,-50.00,0.00,GBP,COMPLETED,431.01',
        'CARD_PAYMENT,Current,2026-08-04 12:00:00,2026-08-04 12:01:00,Lisbon Cafe,-12.00,0.00,EUR,COMPLETED,419.01',
      ].join('\n'),
      'utf8',
    );

    const parsed = await registry.parseStatement({
      buffer: revolutCsv,
      fileName: 'revolut-aug.csv',
      accountId: 'acc-revolut',
    });

    // Inject an artificial £5.00 closing balance discrepancy to verify mismatch reporting
    const parsedWithMismatch = {
      ...parsed,
      closingBalanceMinor: (parsed.closingBalanceMinor ?? 0) + 500,
    };

    const classified = classifyAndReconcileStatement({
      parsedStatement: parsedWithMismatch,
      sourceAccount: ACCOUNTS[2], // Revolut Travel
      allAccounts: ACCOUNTS,
      categories: CATEGORIES,
      debts: DEBTS,
    });

    expect(classified.reconciliation.status).toBe('mismatch');
    expect(classified.reconciliation.reconciledBalanceDiffMinor).toBe(500);
    expect(classified.reconciliation.reviewRequiredCount).toBe(3);

    // Row 0: unknown uncategorized merchant -> review_required
    expect(classified.rows[0].rowStatus).toBe('review_required');
    expect(classified.rows[0].reviewReasons.length).toBeGreaterThan(0);

    // Row 1: ambiguous transfer with no matched destination account -> review_required
    expect(classified.rows[1].suggestedType).toBe('transfer');
    expect(classified.rows[1].suggestedTransferAccountId).toBeNull();
    expect(classified.rows[1].rowStatus).toBe('review_required');

    // Row 2: EUR currency row -> review_required with non-GBP notice
    expect(classified.rows[2].rowStatus).toBe('review_required');
    expect(
      classified.rows[2].reviewReasons.some((r) => /Non-GBP/i.test(r)),
    ).toBe(true);
  });
});
