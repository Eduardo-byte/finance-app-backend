import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-5-live-verification-output.json');
const QA_PREFIX = '__QA_P5_';

async function main() {
  const ctx = await createLiveContext('phase-5', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;
  const created = { eventId: null, privateEventId: null, reconciledTxId: null };

  try {
    // 1. Security & Anon RLS
    for (const p of ['/calendar/events', '/calendar/projection']) {
      const r = await apiReq('GET', p, null);
      record('5.x Security', `Unauthenticated GET ${p}`, '401', `HTTP ${r.status}`, r.status === 401);
    }
    const { data: anonEvents } = await pureAnon.from('planned_events').select('id').limit(5);
    record('5.1 DB RLS Anon', 'anon SELECT public.planned_events', '0 rows', `${anonEvents?.length ?? 0} rows`, (anonEvents?.length ?? 0) === 0);

    // 2. Recurring Materialization + Live Calendar Events Query (Phase 5.1)
    const evList = await apiReq(
      'GET',
      '/calendar/events?from=2026-12-01&to=2026-12-31&view=personal&include_materialized=true',
      eduardo.token,
    );
    record(
      '5.1 Calendar Events',
      'GET /calendar/events (Dec 2026 materialized recurring + income + debt)',
      '200 + events array',
      `HTTP ${evList.status} (${evList.json?.events?.length ?? (Array.isArray(evList.json) ? evList.json.length : 0)} events)`,
      evList.status === 200 && (Array.isArray(evList.json) || Array.isArray(evList.json?.events)),
    );

    // 3. Negative Validation
    const badEv = await apiReq('POST', '/calendar/events', eduardo.token, {
      title: `${QA_PREFIX}BAD`,
      event_type: 'invalid_event_type',
      due_date: '2026-12-20',
      amount: 25,
    });
    record('5.2 Negative', 'POST /calendar/events invalid event_type', '400 Bad Request', `HTTP ${badEv.status}`, badEv.status === 400);

    // 4. Create Planned Event (Does NOT mutate account balance prematurely) & Private RLS Check
    const accs = await apiReq('GET', '/accounts', eduardo.token);
    const personalAcc = accs.json.find((a) => !a.is_joint && a.user_id === eduardo.userId && a.account_purpose === 'spending');
    const startBal = Number(personalAcc.balance);

    const newEv = await apiReq('POST', '/calendar/events', eduardo.token, {
      account_id: personalAcc.id,
      title: `${QA_PREFIX}CAR_SERVICE`,
      event_type: 'one_off',
      direction: 'outflow',
      amount: 15,
      due_date: '2026-12-22',
      status: 'planned',
      responsibility_type: 'personal',
      scope: 'private',
      note: `${QA_PREFIX}NOTE`,
    });
    created.eventId = newEv.json?.id ?? null;

    const accsMid = await apiReq('GET', '/accounts', eduardo.token);
    const midBal = Number(accsMid.json.find((a) => a.id === personalAcc.id)?.balance);
    record(
      '5.2 Planned Event',
      'POST /calendar/events creates planned event without altering live account balance',
      `201 + balance unchanged (£${startBal.toFixed(2)})`,
      `HTTP ${newEv.status} + £${midBal.toFixed(2)}`,
      newEv.status === 201 && Boolean(created.eventId) && Math.round(midBal * 100) === Math.round(startBal * 100),
    );

    if (created.eventId) {
      // Partner RLS isolation on scope='private' planned event
      const monEvs = await apiReq('GET', '/calendar/events?from=2026-12-01&to=2026-12-31&view=household', monica.token);
      const monArr = Array.isArray(monEvs.json) ? monEvs.json : monEvs.json?.events ?? [];
      const monSeesPrivate = monArr.some((e) => e.id === created.eventId);
      record(
        '5.1 RLS Privacy',
        'Partner cannot view Eduardo scope=private planned event',
        'hidden=true',
        `hidden=${!monSeesPrivate}`,
        !monSeesPrivate,
      );

      // 5. Reconcile Planned Event 1-to-1 -> Marks status='paid' & links posted transaction (Phase 5.2)
      const rec = await apiReq('POST', `/calendar/events/${created.eventId}/reconcile`, eduardo.token, {
        create_transaction: true,
        account_id: personalAcc.id,
        amount: 15,
        date: '2026-12-08',
        note: `${QA_PREFIX}RECONCILED_TX`,
      });
      created.reconciledTxId = rec.json?.reconciled_transaction_id ?? rec.json?.transaction?.id ?? rec.json?.event?.reconciled_transaction_id ?? null;
      const evStatus = rec.json?.status ?? rec.json?.event?.status;
      record(
        '5.2 Reconcile',
        'POST /calendar/events/:id/reconcile marks event paid & links transaction 1-to-1',
        '200/201 + status=paid + reconciled_transaction_id',
        `HTTP ${rec.status} (status=${evStatus}, txId=${created.reconciledTxId ? 'linked' : 'none'})`,
        (rec.status === 200 || rec.status === 201) && evStatus === 'paid' && Boolean(created.reconciledTxId),
      );
    }

    // 6. Daily Projected Balance Engine & Low/Negative Buffer Flags (Phase 5.3)
    const projPersonal = await apiReq(
      'GET',
      '/calendar/projection?from=2026-12-01&to=2026-12-31&view=personal',
      eduardo.token,
    );
    const projHousehold = await apiReq(
      'GET',
      '/calendar/projection?from=2026-12-01&to=2026-12-31&view=household',
      eduardo.token,
    );
    const days = projPersonal.json?.days ?? [];
    record(
      '5.3 Daily Projection',
      'GET /calendar/projection (Dec 2026 personal & household — 31 daily points + buffer flags)',
      '200/200 + 31 days with projectedBalance, belowBuffer, isNegative',
      `HTTP ${projPersonal.status}/${projHousehold.status} (${days.length} days)`,
      projPersonal.status === 200 &&
        projHousehold.status === 200 &&
        days.length === 31 &&
        typeof days[0]?.projectedBalance === 'number' &&
        typeof days[0]?.belowBuffer === 'boolean' &&
        typeof days[0]?.isNegative === 'boolean',
      `opening=£${projPersonal.json?.openingBalance}, lowest=£${projPersonal.json?.lowestBalance}`,
    );

    const badProj = await apiReq('GET', '/calendar/projection?from=2026-12-31&to=2026-12-01', eduardo.token);
    record('5.3 Negative', 'GET /calendar/projection inverted date range', '400 Bad Request', `HTTP ${badProj.status}`, badProj.status === 400);

    // Cleanup reconciled event & linked transaction (restoring exact account balance)
    if (created.eventId) {
      const delEv = await apiReq('DELETE', `/calendar/events/${created.eventId}`, eduardo.token);
      record('Cleanup', 'DELETE /calendar/events/:id', '200 OK', `HTTP ${delEv.status}`, delEv.status === 200);
      if (delEv.status === 200) created.eventId = null;
    }
    if (created.reconciledTxId) {
      const delTx = await apiReq('DELETE', `/transactions?id=${created.reconciledTxId}`, eduardo.token);
      record('Cleanup', 'DELETE reconciled QA transaction', '200 OK', `HTTP ${delTx.status}`, delTx.status === 200);
      if (delTx.status === 200) created.reconciledTxId = null;
    }

    const accsEnd = await apiReq('GET', '/accounts', eduardo.token);
    const endBal = Number(accsEnd.json.find((a) => a.id === personalAcc.id)?.balance);
    record(
      'Balance Invariant',
      'Account balance restored identically after reconcile cleanup',
      `£${startBal.toFixed(2)}`,
      `£${endBal.toFixed(2)}`,
      Math.round(endBal * 100) === Math.round(startBal * 100),
    );
  } finally {
    if (created.eventId) await apiReq('DELETE', `/calendar/events/${created.eventId}`, eduardo.token).catch(() => {});
    if (created.reconciledTxId) await apiReq('DELETE', `/transactions?id=${created.reconciledTxId}`, eduardo.token).catch(() => {});
    const [qaEvs, qaTxs] = await Promise.all([
      admin.from('planned_events').select('id').like('title', `${QA_PREFIX}%`),
      admin.from('transactions').select('id').like('note', `${QA_PREFIX}%`),
    ]);
    ctx.finish({
      status: (qaEvs.data?.length ?? 0) === 0 && (qaTxs.data?.length ?? 0) === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
      leftoverQaPlannedEvents: qaEvs.data?.length ?? 0,
      leftoverQaTransactions: qaTxs.data?.length ?? 0,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-5 error:', err);
  process.exit(1);
});
