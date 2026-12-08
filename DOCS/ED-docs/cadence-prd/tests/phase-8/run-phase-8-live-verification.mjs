import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-8-live-verification-output.json');
const QA_PREFIX = '__QA_P8_';

async function main() {
  const ctx = await createLiveContext('phase-8', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;
  const createdImportIds = [];
  let createdAccountId = null;

  try {
    // 1. Security & Anon RLS
    const unauth = await apiReq('GET', '/imports', null);
    record('8.x Security', 'Unauthenticated GET /imports', '401', `HTTP ${unauth.status}`, unauth.status === 401);
    for (const table of ['statement_imports', 'statement_import_rows']) {
      const { data } = await pureAnon.from(table).select('id').limit(5);
      record('8.1 DB RLS Anon', `anon SELECT public.${table}`, '0 rows', `${data?.length ?? 0} rows`, (data?.length ?? 0) === 0);
    }

    // Create isolated QA account so imports never touch Eduardo's real accounts
    const qaAcc = await apiReq('POST', '/accounts', eduardo.token, {
      name: `${QA_PREFIX}IMPORT_SANDBOX`,
      type: 'bank',
      balance: 1500,
      account_purpose: 'spending',
      included_in_safe_to_spend: false,
      institution: 'chase',
    });
    createdAccountId = qaAcc.json?.id ?? null;
    if (!createdAccountId) throw new Error('Failed creating QA import sandbox account');

    // 2. Negative: Invalid institution / empty file rejected cleanly
    const badImport = await apiReq('POST', '/imports/parse', eduardo.token, {
      account_id: createdAccountId,
      institution: 'unknown_crypto_bank',
      file_name: 'bad.csv',
      file_format: 'csv',
      csv_text: 'a,b,c',
    });
    record('8.1 Negative', 'POST /imports/parse invalid institution', '400 Bad Request', `HTTP ${badImport.status}`, badImport.status === 400);

    // 3. Parse HSBC UK CSV (Headerless 3-column + identical same-day coffees deduplication check)
    const hsbcCsv = [
      '14/08/2026,"COSTA COFFEE LONDON",-3.50',
      '14/08/2026,"COSTA COFFEE LONDON",-3.50',
      '25/08/2026,"ACME TECH LTD SALARY",2440.00',
    ].join('\n');
    const hsbcRes = await apiReq('POST', '/imports/parse', eduardo.token, {
      account_id: createdAccountId,
      institution: 'hsbc',
      file_name: `${QA_PREFIX}hsbc-aug.csv`,
      file_format: 'csv',
      csv_text: hsbcCsv,
    });
    const hsbcId = hsbcRes.json?.import?.id ?? hsbcRes.json?.id ?? null;
    if (hsbcId) createdImportIds.push(hsbcId);
    const hsbcRows = hsbcRes.json?.rows ?? [];
    record(
      '8.1 HSBC UK CSV',
      'POST /imports/parse (HSBC headerless CSV + same-day coffee fingerprints + salary)',
      '201 + 3 rows with unique fingerprints',
      `HTTP ${hsbcRes.status} (rows=${hsbcRows.length})`,
      hsbcRes.status === 201 &&
        Boolean(hsbcId) &&
        hsbcRows.length === 3 &&
        new Set(hsbcRows.map((r) => r.fingerprint)).size === 3,
    );

    // 4. Idempotent Re-Upload Guard (Same file_hash on same account!)
    const hsbcDup = await apiReq('POST', '/imports/parse', eduardo.token, {
      account_id: createdAccountId,
      institution: 'hsbc',
      file_name: `${QA_PREFIX}hsbc-aug.csv`,
      file_format: 'csv',
      csv_text: hsbcCsv,
    });
    const dupRejectedOrReused =
      hsbcDup.status === 409 ||
      (hsbcDup.status === 201 && (hsbcDup.json?.import?.id === hsbcId || hsbcDup.json?.alreadyImported === true));
    record(
      '8.1 Idempotency',
      'Re-uploading identical HSBC file_hash enforces idempotency (409 or idempotent reuse)',
      '409 or idempotent reuse of existing import',
      `HTTP ${hsbcDup.status}`,
      dupRejectedOrReused,
    );

    // 5. Parse Chase UK CSV (Skips Declined row, 0p balance reconciliation)
    const chaseCsv = [
      'Date,Transaction Description,Transaction Type,Amount (GBP),Currency,Balance',
      '2026-08-02,Interest Paid,Interest,8.42,GBP,1508.42',
      '2026-08-04,Tesco Express,Purchase,-24.50,GBP,1483.92',
      '2026-08-05,Failed Merchant,Declined,-99.00,GBP,1483.92',
      '2026-08-10,HSBC Transfer,Faster Payment,500.00,GBP,1983.92',
    ].join('\n');
    const chaseRes = await apiReq('POST', '/imports/parse', eduardo.token, {
      account_id: createdAccountId,
      institution: 'chase',
      file_name: `${QA_PREFIX}chase-aug.csv`,
      file_format: 'csv',
      csv_text: chaseCsv,
    });
    const chaseId = chaseRes.json?.import?.id ?? chaseRes.json?.id ?? null;
    if (chaseId) createdImportIds.push(chaseId);
    const chaseImp = chaseRes.json?.import ?? chaseRes.json;
    record(
      '8.1 Chase UK CSV',
      'POST /imports/parse (Chase UK skips Declined row & reconciles balance diff = 0p)',
      '201 + 3 rows + reconciled_balance_diff_minor=0',
      `HTTP ${chaseRes.status} (rows=${chaseRes.json?.rows?.length}, diff=${chaseImp?.reconciled_balance_diff_minor}p)`,
      chaseRes.status === 201 &&
        chaseRes.json?.rows?.length === 3 &&
        chaseImp?.reconciled_balance_diff_minor === 0,
    );

    // 6. Parse Revolut UK CSV (Handles fee, skips REVERTED row, 0p reconciliation)
    const revolutCsv = [
      'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
      'TOPUP,Current,2026-08-01 08:00:00,2026-08-01 08:00:05,Apple Pay Top-Up,200.00,0.00,GBP,COMPLETED,500.00',
      'CARD_PAYMENT,Current,2026-08-03 12:10:00,2026-08-03 12:12:00,Sainsburys,-32.40,0.00,GBP,COMPLETED,467.60',
      'TRANSFER,Current,2026-08-04 14:00:00,2026-08-04 14:00:01,Weekend FX Transfer,-10.00,0.50,GBP,COMPLETED,457.10',
      'CARD_PAYMENT,Current,2026-08-05 15:00:00,,Declined Shop,-15.00,0.00,GBP,REVERTED,457.10',
    ].join('\n');
    const revRes = await apiReq('POST', '/imports/parse', eduardo.token, {
      account_id: createdAccountId,
      institution: 'revolut',
      file_name: `${QA_PREFIX}revolut-aug.csv`,
      file_format: 'csv',
      csv_text: revolutCsv,
    });
    const revId = revRes.json?.import?.id ?? revRes.json?.id ?? null;
    if (revId) createdImportIds.push(revId);
    const revImp = revRes.json?.import ?? revRes.json;
    record(
      '8.1 Revolut UK CSV',
      'POST /imports/parse (Revolut UK accounts for FX fee, skips REVERTED, diff = 0p)',
      '201 + 3 rows + reconciled_balance_diff_minor=0',
      `HTTP ${revRes.status} (rows=${revRes.json?.rows?.length}, diff=${revImp?.reconciled_balance_diff_minor}p)`,
      revRes.status === 201 &&
        revRes.json?.rows?.length === 3 &&
        revImp?.reconciled_balance_diff_minor === 0,
    );

    // 7. Review Queue Edit + Partner RLS Isolation (Phase 8.3)
    if (chaseId && chaseRes.json?.rows?.[0]?.id) {
      const rowId = chaseRes.json.rows[0].id;
      const patchRow = await apiReq('PATCH', `/imports/${chaseId}/rows/${rowId}`, eduardo.token, {
        merchant_normalized: 'Chase Savings Interest',
        row_status: 'ready',
      });
      const detail = await apiReq('GET', `/imports/${chaseId}`, eduardo.token);
      const monAccess = await apiReq('GET', `/imports/${chaseId}`, monica.token);
      record(
        '8.3 Review & RLS',
        'PATCH /imports/:id/rows/:rowId updates merchant + Partner blocked from private account import',
        '200 / 200 / 404 (partner blocked)',
        `HTTP ${patchRow.status} / ${detail.status} / ${monAccess.status}`,
        patchRow.status === 200 &&
          detail.status === 200 &&
          (monAccess.status === 404 || monAccess.status === 403),
      );
    }

    // Cleanup all temporary imports & sandbox account
    for (const id of [...createdImportIds]) {
      const delImp = await apiReq('DELETE', `/imports/${id}`, eduardo.token);
      record('Cleanup', `DELETE /imports/${id.slice(0, 8)}...`, '200 OK', `HTTP ${delImp.status}`, delImp.status === 200);
      if (delImp.status === 200) {
        const idx = createdImportIds.indexOf(id);
        if (idx >= 0) createdImportIds.splice(idx, 1);
      }
    }
    if (createdAccountId) {
      const delAcc = await apiReq('DELETE', `/accounts?id=${createdAccountId}`, eduardo.token);
      record('Cleanup', 'DELETE QA import sandbox account', '200 OK', `HTTP ${delAcc.status}`, delAcc.status === 200);
      if (delAcc.status === 200) createdAccountId = null;
    }
  } finally {
    for (const id of createdImportIds) {
      await apiReq('DELETE', `/imports/${id}`, eduardo.token).catch(() => {});
    }
    if (createdAccountId) {
      await apiReq('DELETE', `/accounts?id=${createdAccountId}`, eduardo.token).catch(() => {});
    }
    const [qaImps, qaAccs] = await Promise.all([
      admin.from('statement_imports').select('id').like('file_name', `${QA_PREFIX}%`),
      admin.from('accounts').select('id').like('name', `${QA_PREFIX}%`),
    ]);
    ctx.finish({
      status: (qaImps.data?.length ?? 0) === 0 && (qaAccs.data?.length ?? 0) === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
      leftoverQaStatementImports: qaImps.data?.length ?? 0,
      leftoverQaAccounts: qaAccs.data?.length ?? 0,
      externalAiCallsMade: 0,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-8 error:', err);
  process.exit(1);
});
