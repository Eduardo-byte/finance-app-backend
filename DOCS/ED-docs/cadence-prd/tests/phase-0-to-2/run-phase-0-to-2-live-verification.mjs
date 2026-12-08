import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-0-to-2-live-verification-output.json');
const QA_PREFIX = '__QA_P0_2_';

async function main() {
  const ctx = await createLiveContext('phase-0-to-2', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;
  const createdTxIds = [];
  let teardownProof = null;

  try {
    // 1. Health & Keep-Alive Endpoints (Phase 1.2)
    const health = await apiReq('GET', '/health', null);
    record(
      '1.2 Health',
      'GET /health (public liveness + 6h DB heartbeat)',
      '200 + status=ok',
      `HTTP ${health.status}`,
      health.status === 200 && health.json?.status === 'ok',
      `dbStatus=${health.json?.database?.status ?? 'n/a'}`,
    );

    const healthDb = await apiReq('GET', '/health/db', null);
    record(
      '1.2 Health',
      'GET /health/db (live Supabase PostgreSQL 17 ping)',
      '200 + status=ok',
      `HTTP ${healthDb.status}`,
      healthDb.status === 200 && healthDb.json?.status === 'ok',
      `latencyMs=${healthDb.json?.latencyMs ?? 'n/a'}`,
    );

    // 2. Auth Guard 401 + Removed Dead /all Route (Phase 1.1)
    for (const p of ['/accounts', '/transactions', '/household', '/analytics']) {
      const res = await apiReq('GET', p, null);
      record('1.1 Security', `Unauthenticated GET ${p}`, '401', `HTTP ${res.status}`, res.status === 401);
    }
    const deadAll = await apiReq('GET', '/all', eduardo.token);
    record('1.1 Security', 'Removed dead GET /all route returns 404', '404', `HTTP ${deadAll.status}`, deadAll.status === 404);

    // 3. Direct PostgREST Anon RLS Matrix (0 rows across core Phase 0-2 tables)
    for (const table of ['profiles', 'households', 'transactions', 'transaction_allocations']) {
      const { data, error } = await pureAnon.from(table).select('id').limit(5);
      const count = Array.isArray(data) ? data.length : 0;
      record(
        '2.1 DB RLS Anon',
        `anon SELECT public.${table}`,
        '0 rows',
        `${count} rows${error ? ` (blocked: ${error.code || error.message})` : ''}`,
        count === 0,
      );
    }

    // 4. Canonical Household Sync & Linked Partner Verification (Phase 2.2)
    const eduHH = await apiReq('GET', '/household', eduardo.token);
    const monHH = await apiReq('GET', '/household', monica.token);
    record(
      '2.2 Household',
      'Eduardo & Monica share identical canonical household ID',
      '200 + matching householdId',
      `HTTP ${eduHH.status}/${monHH.status}`,
      eduHH.status === 200 &&
        monHH.status === 200 &&
        Boolean(eduHH.json?.householdId) &&
        eduHH.json?.householdId === monHH.json?.householdId &&
        eduHH.json?.partner?.displayName === 'Monica' &&
        monHH.json?.partner?.displayName === 'Eduardo',
      `householdId=${eduHH.json?.householdId}`,
    );

    // 5. Couples Private Scope RLS Shield (Phase 0.1 + Phase 2.1)
    const eduTxs = await apiReq('GET', '/transactions?month=12&year=2026', eduardo.token);
    const monTxs = await apiReq('GET', '/transactions?month=12&year=2026', monica.token);
    const eduOwnPrivate = Array.isArray(eduTxs.json) && eduTxs.json.some((t) => String(t.note || '').includes('Secret Anniversary Gift'));
    const monSeesEduPrivate = Array.isArray(monTxs.json) && monTxs.json.some((t) => String(t.note || '').includes('Secret Anniversary Gift'));
    const monOwnPrivate = Array.isArray(monTxs.json) && monTxs.json.some((t) => String(t.note || '').includes('Secret Birthday Surprise'));
    const eduSeesMonPrivate = Array.isArray(eduTxs.json) && eduTxs.json.some((t) => String(t.note || '').includes('Secret Birthday Surprise'));
    record(
      '2.1 Couples RLS',
      'Strict scope=private invisibility (Eduardo <-> Monica)',
      'both see own, neither sees partner private',
      `eduOwn=${eduOwnPrivate}, monSeesEdu=${monSeesEduPrivate}, monOwn=${monOwnPrivate}, eduSeesMon=${eduSeesMonPrivate}`,
      eduOwnPrivate && !monSeesEduPrivate && monOwnPrivate && !eduSeesMonPrivate,
    );

    // 6. Atomic 50/50 Odd-Penny Split (£10.01 -> 501p payer / 500p partner) & Refund Balance Netting (Phase 2.3)
    const accsRes = await apiReq('GET', '/accounts', eduardo.token);
    const personalAcc = Array.isArray(accsRes.json)
      ? accsRes.json.find((a) => !a.is_joint && a.user_id === eduardo.userId && a.account_purpose === 'spending')
      : null;
    const catsRes = await apiReq('GET', '/categories', eduardo.token);
    const expCat = Array.isArray(catsRes.json) ? catsRes.json.find((c) => c.type === 'expense') : null;

    if (!personalAcc || !expCat) {
      throw new Error('Could not locate Eduardo personal spending account or expense category');
    }
    const startBalance = Number(personalAcc.balance);

    // Create £10.01 equal_split expense
    const splitTx = await apiReq('POST', '/transactions', eduardo.token, {
      account_id: personalAcc.id,
      category_id: expCat.id,
      amount: 10.01,
      type: 'expense',
      date: '2026-12-08',
      note: `${QA_PREFIX}ODD_PENNY_SPLIT`,
      scope: 'shared',
      responsibility_type: 'reimbursable_split',
      allocation_mode: 'equal_split',
    });
    if (splitTx.json?.id) createdTxIds.push(splitTx.json.id);

    const allocs = Array.isArray(splitTx.json?.allocations) ? splitTx.json.allocations : [];
    const eduAlloc = allocs.find((a) => a.user_id === eduardo.userId)?.amount_minor;
    const monAlloc = allocs.find((a) => a.user_id === monica.userId)?.amount_minor;
    record(
      '2.3 Atomic Splits',
      'POST /transactions £10.01 equal_split -> deterministic 501p / 500p',
      '201 + 501p Eduardo / 500p Monica (sum 1001p)',
      `HTTP ${splitTx.status} (${eduAlloc}p / ${monAlloc}p)`,
      splitTx.status === 201 && eduAlloc === 501 && monAlloc === 500,
      `txId=${splitTx.json?.id}`,
    );

    // Create £10.01 refund -> balance returns exactly to startBalance
    const refundTx = await apiReq('POST', '/transactions', eduardo.token, {
      account_id: personalAcc.id,
      category_id: expCat.id,
      amount: 10.01,
      type: 'refund',
      date: '2026-12-08',
      note: `${QA_PREFIX}REFUND_NET`,
      scope: 'shared',
      responsibility_type: 'personal',
      allocation_mode: 'mine',
    });
    if (refundTx.json?.id) createdTxIds.push(refundTx.json.id);

    const accsAfterRefund = await apiReq('GET', '/accounts', eduardo.token);
    const balAfterRefund = Number(accsAfterRefund.json.find((a) => a.id === personalAcc.id)?.balance);
    record(
      '2.3 Refund Trigger',
      'POST /transactions type=refund £10.01 restores exact account balance',
      `201 + balance=£${startBalance.toFixed(2)}`,
      `HTTP ${refundTx.status} + balance=£${balAfterRefund.toFixed(2)}`,
      refundTx.status === 201 && Math.round(balAfterRefund * 100) === Math.round(startBalance * 100),
    );

    // Negative: Invalid transaction type returns 400
    const badTx = await apiReq('POST', '/transactions', eduardo.token, {
      account_id: personalAcc.id,
      amount: 5,
      type: 'crypto_swap',
      date: '2026-12-08',
    });
    record('2.3 Negative', 'POST /transactions invalid type', '400 Bad Request', `HTTP ${badTx.status}`, badTx.status === 400);

    // Analytics Filter Modes Baseline (Phase 0.5)
    for (const mode of ['my_share', 'household', 'combined']) {
      const an = await apiReq('GET', `/analytics?month=12&year=2026&filter=${mode}`, eduardo.token);
      record(
        '0.5 Analytics',
        `GET /analytics?filter=${mode}`,
        '200 OK',
        `HTTP ${an.status}`,
        an.status === 200 && an.json?.period?.filter === mode,
        `totalExpense=£${an.json?.summary?.totalExpense}`,
      );
    }

    // Cleanup QA transactions & confirm balance intact
    for (const id of [...createdTxIds]) {
      const del = await apiReq('DELETE', `/transactions?id=${id}`, eduardo.token);
      record('Cleanup', `DELETE /transactions?id=${id.slice(0, 8)}...`, '200 OK', `HTTP ${del.status}`, del.status === 200);
      if (del.status === 200) {
        const idx = createdTxIds.indexOf(id);
        if (idx >= 0) createdTxIds.splice(idx, 1);
      }
    }

    const accsFinal = await apiReq('GET', '/accounts', eduardo.token);
    const finalBalance = Number(accsFinal.json.find((a) => a.id === personalAcc.id)?.balance);
    record(
      'Balance Invariant',
      'Eduardo personal account balance unchanged after QA cleanup',
      `£${startBalance.toFixed(2)}`,
      `£${finalBalance.toFixed(2)}`,
      Math.round(finalBalance * 100) === Math.round(startBalance * 100),
    );
  } finally {
    for (const id of createdTxIds) {
      await apiReq('DELETE', `/transactions?id=${id}`, eduardo.token).catch(() => {});
    }
    const qaTxs = await admin.from('transactions').select('id').like('note', `${QA_PREFIX}%`);
    teardownProof = {
      status: (qaTxs.data?.length ?? 0) === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
      leftoverQaTransactions: qaTxs.data?.length ?? 0,
    };
    ctx.finish(teardownProof);
  }
}

main().catch((err) => {
  console.error('Fatal phase-0-to-2 error:', err);
  process.exit(1);
});
