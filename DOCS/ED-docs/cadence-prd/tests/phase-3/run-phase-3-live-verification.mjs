import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-3-live-verification-output.json');
const QA_PREFIX = '__QA_P3_';

async function main() {
  const ctx = await createLiveContext('phase-3', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;
  const created = { accounts: [], txs: [], settlements: [] };

  try {
    // 1. Security & Anon RLS on settlements
    const unauthSettle = await apiReq('GET', '/settlements', null);
    record('3.2 Security', 'Unauthenticated GET /settlements', '401', `HTTP ${unauthSettle.status}`, unauthSettle.status === 401);
    const { data: anonSettle } = await pureAnon.from('settlements').select('id').limit(5);
    record('3.2 DB RLS Anon', 'anon SELECT public.settlements', '0 rows', `${anonSettle?.length ?? 0} rows`, (anonSettle?.length ?? 0) === 0);

    // 2. Account Purpose & Credit/Overdraft Guardrails (Phase 3.1 + 3.3)
    const accA = await apiReq('POST', '/accounts', eduardo.token, {
      name: `${QA_PREFIX}SPENDING_A`,
      type: 'bank',
      balance: 200,
      account_purpose: 'spending',
      included_in_safe_to_spend: true,
      institution: 'hsbc',
      overdraft_limit_minor: 50000,
    });
    const accB = await apiReq('POST', '/accounts', eduardo.token, {
      name: `${QA_PREFIX}SAVINGS_B`,
      type: 'savings',
      balance: 100,
      account_purpose: 'emergency_fund',
      included_in_safe_to_spend: false,
      institution: 'chase',
    });
    if (accA.json?.id) created.accounts.push(accA.json.id);
    if (accB.json?.id) created.accounts.push(accB.json.id);
    record(
      '3.1 Account Purposes',
      'Create spending (overdraft £500) + emergency_fund ring-fenced accounts',
      '201 / 201',
      `HTTP ${accA.status} / ${accB.status}`,
      accA.status === 201 &&
        accB.status === 201 &&
        accA.json?.account_purpose === 'spending' &&
        accB.json?.account_purpose === 'emergency_fund' &&
        accB.json?.included_in_safe_to_spend === false,
    );

    // 3. Internal Transfer Trigger (Debits A, Credits B, £0 income/expense impact — Rule F5)
    const anBefore = await apiReq('GET', '/analytics?month=12&year=2026&filter=my_share', eduardo.token);
    const xfer = await apiReq('POST', '/transactions', eduardo.token, {
      account_id: accA.json.id,
      transfer_to_account_id: accB.json.id,
      amount: 40,
      type: 'transfer',
      date: '2026-12-08',
      note: `${QA_PREFIX}INTERNAL_TRANSFER`,
      scope: 'private',
    });
    if (xfer.json?.id) created.txs.push(xfer.json.id);
    const accsAfterXfer = await apiReq('GET', '/accounts', eduardo.token);
    const balA = Number(accsAfterXfer.json.find((a) => a.id === accA.json.id)?.balance);
    const balB = Number(accsAfterXfer.json.find((a) => a.id === accB.json.id)?.balance);
    const anAfter = await apiReq('GET', '/analytics?month=12&year=2026&filter=my_share', eduardo.token);
    const spentBefore = Number(anBefore.json?.summary?.totalExpense ?? 0);
    const spentAfter = Number(anAfter.json?.summary?.totalExpense ?? 0);
    record(
      '3.1 & 3.3 Transfer',
      'POST /transactions type=transfer (£40 A->B) shifts balances with £0 analytics spend delta',
      '201 + A=£160, B=£140, analyticsSpentDelta=£0',
      `HTTP ${xfer.status} (A=£${balA}, B=£${balB}, delta=£${(spentAfter - spentBefore).toFixed(2)})`,
      xfer.status === 201 &&
        balA === 160 &&
        balB === 140 &&
        Math.round(spentAfter * 100) === Math.round(spentBefore * 100),
    );

    // Negative: self-transfer rejected with 400
    const selfXfer = await apiReq('POST', '/transactions', eduardo.token, {
      account_id: accA.json.id,
      transfer_to_account_id: accA.json.id,
      amount: 10,
      type: 'transfer',
      date: '2026-12-08',
    });
    record('3.1 Negative', 'POST /transactions self-transfer rejected', '400 Bad Request', `HTTP ${selfXfer.status}`, selfXfer.status === 400);

    // 4. Agreed Financial Responsibility (£0 partner debt) vs Reimbursable Split (Rule F3)
    const dashBefore = await apiReq('GET', '/dashboard/summary?showAiInsights=false&view=household', eduardo.token);
    const debtBefore = Number(dashBefore.json?.partnerDebt?.netOwedToMe ?? 0);
    const catsRes = await apiReq('GET', '/categories', eduardo.token);
    const expCat = catsRes.json.find((c) => c.type === 'expense');

    const agreedTx = await apiReq('POST', '/transactions', eduardo.token, {
      account_id: accA.json.id,
      category_id: expCat.id,
      amount: 100,
      type: 'expense',
      date: '2026-12-08',
      note: `${QA_PREFIX}AGREED_BILL`,
      scope: 'shared',
      responsibility_type: 'agreed_responsibility',
      allocation_mode: 'equal_split',
    });
    if (agreedTx.json?.id) created.txs.push(agreedTx.json.id);

    const dashAfterAgreed = await apiReq('GET', '/dashboard/summary?showAiInsights=false&view=household', eduardo.token);
    const debtAfterAgreed = Number(dashAfterAgreed.json?.partnerDebt?.netOwedToMe ?? 0);
    record(
      '3.2 Rule F3 Guard',
      'agreed_responsibility £100 equal_split adds £0.00 to Couple Ledger debt',
      `netOwedToMe unchanged (£${debtBefore.toFixed(2)})`,
      `£${debtAfterAgreed.toFixed(2)}`,
      agreedTx.status === 201 && Math.round(debtAfterAgreed * 100) === Math.round(debtBefore * 100),
    );

    const reimbTx = await apiReq('POST', '/transactions', eduardo.token, {
      account_id: accA.json.id,
      category_id: expCat.id,
      amount: 20,
      type: 'expense',
      date: '2026-12-08',
      note: `${QA_PREFIX}REIMB_SPLIT`,
      scope: 'shared',
      responsibility_type: 'reimbursable_split',
      allocation_mode: 'equal_split',
    });
    if (reimbTx.json?.id) created.txs.push(reimbTx.json.id);

    const dashAfterReimb = await apiReq('GET', '/dashboard/summary?showAiInsights=false&view=household', eduardo.token);
    const debtAfterReimb = Number(dashAfterReimb.json?.partnerDebt?.netOwedToMe ?? 0);
    const debtDelta = Math.round((debtAfterReimb - debtBefore) * 100) / 100;
    record(
      '3.2 Reimbursable',
      'reimbursable_split £20 equal_split increases netOwedToMe by +£10.00',
      '+£10.00',
      `+£${debtDelta.toFixed(2)}`,
      reimbTx.status === 201 && Math.round(debtDelta * 100) === 1000,
    );

    // 5. Settlement Reduces Partner Debt by Exact Amount + Joint Top-Up Calculator (Phase 3.2 & 3.3)
    const settle = await apiReq('POST', '/settlements', eduardo.token, {
      from_user_id: monica.userId,
      to_user_id: eduardo.userId,
      amount: 10,
      note: `${QA_PREFIX}SETTLE_10`,
    });
    if (settle.json?.id) created.settlements.push(settle.json.id);

    const dashAfterSettle = await apiReq('GET', '/dashboard/summary?showAiInsights=false&view=household', eduardo.token);
    const debtAfterSettle = Number(dashAfterSettle.json?.partnerDebt?.netOwedToMe ?? 0);
    record(
      '3.2 Settlements',
      'POST /settlements (£10 Monica->Eduardo) zeroes the +£10 debt back to baseline',
      `201 + netOwedToMe=£${debtBefore.toFixed(2)}`,
      `HTTP ${settle.status} + £${debtAfterSettle.toFixed(2)}`,
      settle.status === 201 && Math.round(debtAfterSettle * 100) === Math.round(debtBefore * 100),
    );

    const topUp = await apiReq('GET', '/household/joint-topup', eduardo.token);
    record(
      '3.3 Joint Top-Up',
      'GET /household/joint-topup returns live joint accounts & contributions',
      '200 + jointAccounts>=1',
      `HTTP ${topUp.status} (${topUp.json?.jointAccounts?.length ?? 0} accounts)`,
      topUp.status === 200 && Array.isArray(topUp.json?.jointAccounts) && topUp.json.jointAccounts.length >= 1,
      `totalJointBalance=£${topUp.json?.totalJointBalance}`,
    );

    // Cleanup
    for (const id of [...created.settlements]) {
      await apiReq('DELETE', `/settlements?id=${id}`, eduardo.token);
    }
    created.settlements = [];
    for (const id of [...created.txs]) {
      await apiReq('DELETE', `/transactions?id=${id}`, eduardo.token);
    }
    created.txs = [];
    for (const id of [...created.accounts]) {
      await apiReq('DELETE', `/accounts?id=${id}`, eduardo.token);
    }
    created.accounts = [];
  } finally {
    for (const id of created.settlements) await apiReq('DELETE', `/settlements?id=${id}`, eduardo.token).catch(() => {});
    for (const id of created.txs) await apiReq('DELETE', `/transactions?id=${id}`, eduardo.token).catch(() => {});
    for (const id of created.accounts) await apiReq('DELETE', `/accounts?id=${id}`, eduardo.token).catch(() => {});

    const [qaAccs, qaTxs, qaSettles] = await Promise.all([
      admin.from('accounts').select('id').like('name', `${QA_PREFIX}%`),
      admin.from('transactions').select('id').like('note', `${QA_PREFIX}%`),
      admin.from('settlements').select('id').like('note', `${QA_PREFIX}%`),
    ]);
    ctx.finish({
      status:
        (qaAccs.data?.length ?? 0) === 0 &&
        (qaTxs.data?.length ?? 0) === 0 &&
        (qaSettles.data?.length ?? 0) === 0
          ? 'CLEANED'
          : 'LEFTOVER_DETECTED',
      leftoverQaAccounts: qaAccs.data?.length ?? 0,
      leftoverQaTransactions: qaTxs.data?.length ?? 0,
      leftoverQaSettlements: qaSettles.data?.length ?? 0,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-3 error:', err);
  process.exit(1);
});
