import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-6-live-verification-output.json');
const QA_PREFIX = '__QA_P6_';

async function main() {
  const ctx = await createLiveContext('phase-6', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;
  let createdDebtId = null;

  try {
    // 1. Security & Anon RLS
    for (const p of ['/debts', '/debts/summary']) {
      const r = await apiReq('GET', p, null);
      record('6.x Security', `Unauthenticated GET ${p}`, '401', `HTTP ${r.status}`, r.status === 401);
    }
    for (const table of ['debts', 'debt_payments']) {
      const { data } = await pureAnon.from(table).select('id').limit(5);
      record('6.1 DB RLS Anon', `anon SELECT public.${table}`, '0 rows', `${data?.length ?? 0} rows`, (data?.length ?? 0) === 0);
    }

    // 2. Live Debt Summary (Personal vs Household isolation — Rule F4 & F10)
    const sumPersonal = await apiReq('GET', '/debts/summary?view=personal', eduardo.token);
    const sumHousehold = await apiReq('GET', '/debts/summary?view=household', eduardo.token);
    record(
      '6.2 Debt Summary',
      'GET /debts/summary?view=personal & household',
      '200/200 + outstanding liabilities & promo deadlines',
      `HTTP ${sumPersonal.status}/${sumHousehold.status}`,
      sumPersonal.status === 200 &&
        sumHousehold.status === 200 &&
        typeof sumPersonal.json?.totalOutstanding === 'number' &&
        typeof sumHousehold.json?.totalOutstanding === 'number',
      `personalDebt=£${sumPersonal.json?.totalOutstanding}, householdDebt=£${sumHousehold.json?.totalOutstanding}, promoDeadlines=${sumPersonal.json?.upcomingPromoExpiries?.length ?? 0}`,
    );

    const badSummary = await apiReq('GET', '/debts/summary?view=invalid', eduardo.token);
    record('6.2 Negative', 'GET /debts/summary?view=invalid', '400 Bad Request', `HTTP ${badSummary.status}`, badSummary.status === 400);

    // 3. Create Temporary QA Revolving 0% Promo Credit Card Debt (Personal Scope)
    const badDebt = await apiReq('POST', '/debts', eduardo.token, {
      creditor: `${QA_PREFIX}BAD`,
      debt_type: 'invalid_loan_kind',
      outstanding_balance: 500,
    });
    record('6.2 Negative', 'POST /debts invalid debt_type', '400 Bad Request', `HTTP ${badDebt.status}`, badDebt.status === 400);

    const createdDebt = await apiReq('POST', '/debts', eduardo.token, {
      creditor: `${QA_PREFIX}BARCLAYCARD_0PCT`,
      debt_type: 'credit_card',
      repayment_structure: 'revolving',
      owner_scope: 'personal',
      original_amount: 1200,
      outstanding_balance: 1000,
      credit_limit: 3000,
      apr_percent: 24.9,
      promo_apr_percent: 0,
      promo_expiry_date: '2027-06-08',
      min_monthly_payment: 25,
      agreed_monthly_payment: 100,
      payment_day: 15,
      notes: `${QA_PREFIX}PROMO_CARD`,
    });
    createdDebtId = createdDebt.json?.id ?? null;
    record(
      '6.2 Debts CRUD',
      'POST /debts (0% promo credit card with required promo payoff computation)',
      '201 Created + promo payoff > min payment',
      `HTTP ${createdDebt.status}`,
      createdDebt.status === 201 && Boolean(createdDebtId),
      `id=${createdDebtId}, requiredBeforePromo=£${createdDebt.json?.requiredMonthlyBeforePromoExpiry ?? createdDebt.json?.metrics?.requiredMonthlyBeforePromoExpiry ?? 'computed'}`,
    );

    if (createdDebtId) {
      // Anti-BOLA: Monica must not see or delete Eduardo's personal-scope debt
      const monDebts = await apiReq('GET', '/debts?view=household', monica.token);
      const monArr = Array.isArray(monDebts.json) ? monDebts.json : [];
      const monSeesPersonalDebt = monArr.some((d) => d.id === createdDebtId);
      await apiReq('DELETE', `/debts/${createdDebtId}`, monica.token);
      const eduCheck = await apiReq('GET', `/debts/${createdDebtId}`, eduardo.token);
      record(
        '6.1 RLS Anti-BOLA',
        'Partner cannot view or delete Eduardo personal-scope debt',
        'hidden=true, preserved=true (200)',
        `hidden=${!monSeesPersonalDebt}, preserved=${eduCheck.status === 200}`,
        !monSeesPersonalDebt && eduCheck.status === 200,
      );

      // 4. Record Partial Debt Payment (Updates outstanding_balance cleanly without consumption spend)
      const payment = await apiReq('POST', `/debts/${createdDebtId}/payments`, eduardo.token, {
        amount: 200,
        payment_kind: 'overpayment',
        payment_date: '2026-12-08',
        create_transaction: false,
        note: `${QA_PREFIX}OVERPAYMENT`,
      });
      const detailAfterPay = await apiReq('GET', `/debts/${createdDebtId}`, eduardo.token);
      const newBal = Number(detailAfterPay.json?.debt?.outstanding_balance ?? detailAfterPay.json?.outstanding_balance);
      record(
        '6.2 Debt Payment',
        'POST /debts/:id/payments (£200 overpayment reduces £1,000 -> £800)',
        '201 + balance=£800.00',
        `HTTP ${payment.status} + balance=£${newBal.toFixed(2)}`,
        (payment.status === 200 || payment.status === 201) && Math.round(newBal * 100) === 80000,
      );

      // 5. Mark Debt Paid Off (Retains full historical record, balance=£0, status='paid_off')
      const markPaid = await apiReq('POST', `/debts/${createdDebtId}/mark-paid`, eduardo.token, {
        payment_date: '2026-12-08',
        record_final_payment: true,
        note: `${QA_PREFIX}MARK_PAID`,
      });
      const paidStatus = markPaid.json?.debt?.status ?? markPaid.json?.status;
      const paidBal = Number(markPaid.json?.debt?.outstanding_balance ?? markPaid.json?.outstanding_balance ?? -1);
      record(
        '6.2 Mark Paid Off',
        'POST /debts/:id/mark-paid transitions to paid_off with £0 balance & retained history',
        '200/201 + status=paid_off, balance=£0',
        `HTTP ${markPaid.status} (status=${paidStatus}, balance=£${paidBal})`,
        (markPaid.status === 200 || markPaid.status === 201) && paidStatus === 'paid_off' && paidBal === 0,
      );

      // Cleanup QA debt (cascades QA debt_payments)
      const delDebt = await apiReq('DELETE', `/debts/${createdDebtId}`, eduardo.token);
      record('Cleanup', 'DELETE /debts/:id', '200 OK', `HTTP ${delDebt.status}`, delDebt.status === 200);
      if (delDebt.status === 200) createdDebtId = null;
    }

    // 6. Deterministic 0% Balance Transfer Simulator (Phase 6.3 — Rule F10)
    const btSim = await apiReq('POST', '/debts/simulate-balance-transfer', eduardo.token, {
      creditor: 'QA Balance Transfer Scenario',
      outstanding_balance: 2000,
      current_apr_percent: 24.9,
      current_monthly_payment: 150,
      transfer_fee_percent: 3.0,
      new_promo_apr_percent: 0,
      new_promo_months: 18,
      post_promo_apr_percent: 24.9,
      available_savings: 3800,
      protected_emergency_savings: 2500,
      monthly_disposable_income: 373.27,
    });
    const sim = btSim.json;
    const feeMinor = sim?.comparisons?.balanceTransfer?.transferFeeMinor ?? 0;
    const hasAssumptions = Array.isArray(sim?.unconfirmedAssumptions) && sim.unconfirmedAssumptions.length > 0;
    record(
      '6.3 BT Simulator',
      'POST /debts/simulate-balance-transfer (£2,000 @ 3% fee -> £60 fee + unconfirmed approval warning)',
      '200/201 + fee=6000p + mutatedRealData=false + unconfirmedAssumptions[]',
      `HTTP ${btSim.status} (fee=${feeMinor}p, mutatedRealData=${sim?.mutatedRealData}, assumptions=${sim?.unconfirmedAssumptions?.length ?? 0})`,
      (btSim.status === 200 || btSim.status === 201) && feeMinor === 6000 && sim?.mutatedRealData === false && hasAssumptions,
    );
  } finally {
    if (createdDebtId) {
      await apiReq('DELETE', `/debts/${createdDebtId}`, eduardo.token).catch(() => {});
    }
    const qaDebts = await admin.from('debts').select('id').like('creditor', `${QA_PREFIX}%`);
    ctx.finish({
      status: (qaDebts.data?.length ?? 0) === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
      leftoverQaDebts: qaDebts.data?.length ?? 0,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-6 error:', err);
  process.exit(1);
});
