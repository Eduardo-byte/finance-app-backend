import { Test, TestingModule } from '@nestjs/testing';

interface Transaction {
  id: string;
  type: 'expense' | 'income' | 'settlement';
  paid_by_id: string | null; // Null means paid by joint account
  amount_minor: number;
}

interface Allocation {
  transaction_id: string;
  user_id: string;
  amount_minor: number;
}

interface Settlement {
  from_user_id: string;
  to_user_id: string;
  amount_minor: number;
}

// Symmetrical Couples Ledger calculator in minor units
function calculateCoupleDebt(
  currentUserId: string,
  partnerId: string | null,
  transactions: Transaction[],
  allocations: Allocation[],
  settlements: Settlement[],
): number {
  if (!partnerId) return 0;

  let netOwedToMe = 0;

  // 1. Calculate expense contribution balance
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;

    const payerId = tx.paid_by_id;
    const txAllocations = allocations.filter((a) => a.transaction_id === tx.id);

    // Sum allocated amount for partner and current user
    const partnerAlloc =
      txAllocations.find((a) => a.user_id === partnerId)?.amount_minor || 0;
    const myAlloc =
      txAllocations.find((a) => a.user_id === currentUserId)?.amount_minor || 0;

    if (payerId === currentUserId) {
      // I personally funded this transaction.
      // Therefore, the amount allocated to partner is money they owe me.
      netOwedToMe += partnerAlloc;
    } else if (payerId === partnerId) {
      // Partner personally funded this transaction.
      // Therefore, the amount allocated to me is money I owe partner.
      netOwedToMe -= myAlloc;
    } else if (payerId === null) {
      // Joint account paid. No individual funding exists, so no partner debt is created!
      // (Both users contributed to joint funds outside this transaction, so split is 0-debt)
    }
  }

  // 2. Add settlements paid by me to partner (decreases what I owe, or partner owes me more)
  const settlementsPaidByMe = settlements
    .filter(
      (s) => s.from_user_id === currentUserId && s.to_user_id === partnerId,
    )
    .reduce((sum, s) => sum + s.amount_minor, 0);

  // 3. Subtract settlements paid by partner to me (partner paid me back)
  const settlementsPaidByPartner = settlements
    .filter(
      (s) => s.from_user_id === partnerId && s.to_user_id === currentUserId,
    )
    .reduce((sum, s) => sum + s.amount_minor, 0);

  netOwedToMe += settlementsPaidByMe;
  netOwedToMe -= settlementsPaidByPartner;

  return netOwedToMe;
}

describe('Absolute Couples Financial Calculations (Minor Units)', () => {
  const eduardoId = 'eduardo-uuid';
  const monicaId = 'monica-uuid';

  it('Scenario 1: Eduardo pays £20 entirely for Monica', () => {
    const transactions: Transaction[] = [
      {
        id: 'tx-1',
        type: 'expense',
        paid_by_id: eduardoId,
        amount_minor: 2000,
      },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-1', user_id: monicaId, amount_minor: 2000 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      [],
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      [],
    );

    // Eduardo is owed £20 (positive)
    expect(eduardoPerspective).toBe(2000);
    // Monica owes £20 (negative)
    expect(monicaPerspective).toBe(-2000);
  });

  it('Scenario 2: Monica pays £40 split equally (50/50)', () => {
    const transactions: Transaction[] = [
      { id: 'tx-2', type: 'expense', paid_by_id: monicaId, amount_minor: 4000 },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-2', user_id: eduardoId, amount_minor: 2000 },
      { transaction_id: 'tx-2', user_id: monicaId, amount_minor: 2000 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      [],
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      [],
    );

    // Eduardo owes Monica £20 (negative)
    expect(eduardoPerspective).toBe(-2000);
    // Monica is owed £20 (positive)
    expect(monicaPerspective).toBe(2000);
  });

  it('Scenario 3: Eduardo pays £30 entirely for himself', () => {
    const transactions: Transaction[] = [
      {
        id: 'tx-3',
        type: 'expense',
        paid_by_id: eduardoId,
        amount_minor: 3000,
      },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-3', user_id: eduardoId, amount_minor: 3000 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      [],
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      [],
    );

    expect(eduardoPerspective).toBe(0);
    expect(monicaPerspective).toBe(0);
  });

  it('Scenario 4: £50 paid from joint account (paid_by_id is null), split 50/50', () => {
    const transactions: Transaction[] = [
      { id: 'tx-4', type: 'expense', paid_by_id: null, amount_minor: 5000 },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-4', user_id: eduardoId, amount_minor: 2500 },
      { transaction_id: 'tx-4', user_id: monicaId, amount_minor: 2500 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      [],
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      [],
    );

    expect(eduardoPerspective).toBe(0);
    expect(monicaPerspective).toBe(0);
  });

  it('Scenario 5: Eduardo pays £100, allocated custom split 70/30 (70% Monica, 30% Eduardo)', () => {
    const transactions: Transaction[] = [
      {
        id: 'tx-5',
        type: 'expense',
        paid_by_id: eduardoId,
        amount_minor: 10000,
      },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-5', user_id: eduardoId, amount_minor: 3000 },
      { transaction_id: 'tx-5', user_id: monicaId, amount_minor: 7000 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      [],
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      [],
    );

    // Eduardo is owed £70 (Monica's share)
    expect(eduardoPerspective).toBe(7000);
    // Monica owes £70
    expect(monicaPerspective).toBe(-7000);
  });

  it('Scenario 6: Monica settles £20 debt to Eduardo', () => {
    // Monica pays £20 settlement to Eduardo
    const settlements: Settlement[] = [
      { from_user_id: monicaId, to_user_id: eduardoId, amount_minor: 2000 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      [],
      [],
      settlements,
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      [],
      [],
      settlements,
    );

    // From Eduardo's perspective: Monica paid me £20, so they owe me £20 LESS (negative shift in debt, meaning they paid me back)
    // Wait, the debt starts at 0, so if Monica pays £20, the netOwedToMe shifts by -£20.
    // That means Eduardo has received £20.
    expect(eduardoPerspective).toBe(-2000);
    // Monica paid Eduardo £20, so Monica's netOwedToMe shifts by +£20 (meaning she owes £20 less / Monica is "ahead" by £20)
    expect(monicaPerspective).toBe(2000);
  });

  it('Scenario 7: Symmetrical Settlement clearance verification (Groceries + dinner + settlement)', () => {
    // 1. Eduardo pays £40 groceries, split 50/50
    // 2. Monica pays £30 dinner, split 50/50
    // 3. Monica pays Eduardo £5 settlement
    const transactions: Transaction[] = [
      {
        id: 'tx-1',
        type: 'expense',
        paid_by_id: eduardoId,
        amount_minor: 4000,
      },
      { id: 'tx-2', type: 'expense', paid_by_id: monicaId, amount_minor: 3000 },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-1', user_id: eduardoId, amount_minor: 2000 },
      { transaction_id: 'tx-1', user_id: monicaId, amount_minor: 2000 },
      { transaction_id: 'tx-2', user_id: eduardoId, amount_minor: 1500 },
      { transaction_id: 'tx-2', user_id: monicaId, amount_minor: 1500 },
    ];
    const settlements: Settlement[] = [
      { from_user_id: monicaId, to_user_id: eduardoId, amount_minor: 500 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      settlements,
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      settlements,
    );

    // Groceries split: Monica owes Eduardo £20
    // Dinner split: Eduardo owes Monica £15
    // Running net: Monica owes Eduardo £5.
    // Monica pays Eduardo £5 settlement.
    // Final net: 0! Fully settled!
    expect(eduardoPerspective).toBe(0);
    expect(monicaPerspective).toBe(0);
  });

  it('Scenario 8: Odd penny splitting (£10.01 split equally into £5.01 and £5.00)', () => {
    const transactions: Transaction[] = [
      {
        id: 'tx-odd',
        type: 'expense',
        paid_by_id: eduardoId,
        amount_minor: 1001,
      },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-odd', user_id: eduardoId, amount_minor: 501 },
      { transaction_id: 'tx-odd', user_id: monicaId, amount_minor: 500 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      [],
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      [],
    );

    // Monica's share is 500, so Monica owes Eduardo 500
    expect(eduardoPerspective).toBe(500);
    // Monica owes 500
    expect(monicaPerspective).toBe(-500);
  });

  it('Scenario 9: Income transactions do NOT create partner debt', () => {
    // Monica logs £1500 salary
    const transactions: Transaction[] = [
      {
        id: 'tx-inc',
        type: 'income',
        paid_by_id: monicaId,
        amount_minor: 150000,
      },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-inc', user_id: monicaId, amount_minor: 150000 },
    ];

    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      monicaId,
      transactions,
      allocations,
      [],
    );
    const monicaPerspective = calculateCoupleDebt(
      monicaId,
      eduardoId,
      transactions,
      allocations,
      [],
    );

    // Income allocation has zero impact on Who-Owes-Who debt
    expect(eduardoPerspective).toBe(0);
    expect(monicaPerspective).toBe(0);
  });

  it('Scenario 10: Revoking partnership access / No partner id', () => {
    const transactions: Transaction[] = [
      {
        id: 'tx-1',
        type: 'expense',
        paid_by_id: eduardoId,
        amount_minor: 2000,
      },
    ];
    const allocations: Allocation[] = [
      { transaction_id: 'tx-1', user_id: monicaId, amount_minor: 2000 },
    ];

    // Monica is no longer linked (partnerId is null)
    const eduardoPerspective = calculateCoupleDebt(
      eduardoId,
      null,
      transactions,
      allocations,
      [],
    );

    expect(eduardoPerspective).toBe(0);
  });
});
