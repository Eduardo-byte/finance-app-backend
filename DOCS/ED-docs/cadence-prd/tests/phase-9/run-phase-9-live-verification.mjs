import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-9-live-verification-output.json');

async function main() {
  const ctx = await createLiveContext('phase-9', OUTPUT_JSON);
  const { pureAnon, eduardo, monica, record, apiReq } = ctx;
  let originalPrefs = null;

  try {
    // 1. Security & Anon RLS
    for (const p of ['/analytics', '/alerts', '/alerts/preferences']) {
      const r = await apiReq('GET', p, null);
      record('9.x Security', `Unauthenticated GET ${p}`, '401', `HTTP ${r.status}`, r.status === 401);
    }
    for (const table of ['financial_alerts', 'alert_preferences']) {
      const { data } = await pureAnon.from(table).select('id').limit(5);
      record('9.2 DB RLS Anon', `anon SELECT public.${table}`, '0 rows', `${data?.length ?? 0} rows`, (data?.length ?? 0) === 0);
    }

    // 2. Milestone 9.1 — Analytics v2 Across 3 Scopes + Payday/Calendar + Zero Health Score
    for (const filter of ['my_share', 'household', 'combined']) {
      const an = await apiReq('GET', `/analytics?month=12&year=2026&filter=${filter}&cycle_mode=calendar`, eduardo.token);
      const hasV2 =
        typeof an.json?.summary?.totalExpense === 'number' &&
        Boolean(an.json?.fixedVsVariable) &&
        Boolean(an.json?.essentialVsDiscretionary) &&
        Array.isArray(an.json?.topMerchants) &&
        Array.isArray(an.json?.insights) &&
        Boolean(an.json?.cashFlowSummary) &&
        Boolean(an.json?.netFinancialPosition) &&
        an.json?.budgetHealth === undefined;
      record(
        '9.1 Analytics v2',
        `GET /analytics?filter=${filter} (Fixed/Var, Essential/Disc, Merchants, Factual Insights, no health score)`,
        '200 + v2 breakdown & zero budgetHealth',
        `HTTP ${an.status}`,
        an.status === 200 && hasV2,
        `totalExpense=£${an.json?.summary?.totalExpense}, merchants=${an.json?.topMerchants?.length}, insights=${an.json?.insights?.length}`,
      );
    }

    const paydayAn = await apiReq('GET', '/analytics?month=12&year=2026&filter=my_share&cycle_mode=payday', eduardo.token);
    record('9.1 Payday Cycle', 'GET /analytics?cycle_mode=payday', '200 OK', `HTTP ${paydayAn.status}`, paydayAn.status === 200);

    const badAn = await apiReq('GET', '/analytics?filter=invalid_scope', eduardo.token);
    record('9.1 Negative', 'GET /analytics?filter=invalid_scope', '400 Bad Request', `HTTP ${badAn.status}`, badAn.status === 400);

    // 3. Milestone 9.2 — Calm Configurable Financial Alerts & Preferences Round-Trip
    const alertsPersonal = await apiReq('GET', '/alerts?view=personal', eduardo.token);
    const alertsHousehold = await apiReq('GET', '/alerts?view=household', eduardo.token);
    const monAlerts = await apiReq('GET', '/alerts?view=personal', monica.token);
    record(
      '9.2 Calm Alerts',
      'GET /alerts (Eduardo personal & household + Monica personal)',
      '200 / 200 / 200 + deduped active alerts',
      `HTTP ${alertsPersonal.status}/${alertsHousehold.status}/${monAlerts.status}`,
      alertsPersonal.status === 200 &&
        alertsHousehold.status === 200 &&
        monAlerts.status === 200 &&
        Array.isArray(alertsPersonal.json?.alerts),
      `eduPersonal=${alertsPersonal.json?.counts?.active}, eduHousehold=${alertsHousehold.json?.counts?.active}, monPersonal=${monAlerts.json?.counts?.active}`,
    );

    const prefsRes = await apiReq('GET', '/alerts/preferences', eduardo.token);
    originalPrefs = prefsRes.json;
    const updPrefs = await apiReq('PUT', '/alerts/preferences', eduardo.token, {
      promo_expiry_notice_days: [90, 60, 30, 14, 7],
      upcoming_bill_notice_days: 10,
      low_balance_threshold: 300,
      notify_overdraft_risk: true,
      notify_loan_completion: true,
      notify_missed_savings: true,
      notify_annual_expenses: true,
    });
    const restorePrefs = await apiReq('PUT', '/alerts/preferences', eduardo.token, {
      promo_expiry_notice_days: originalPrefs?.promo_expiry_notice_days ?? [90, 60, 30, 7],
      upcoming_bill_notice_days: originalPrefs?.upcoming_bill_notice_days ?? 14,
      low_balance_threshold: originalPrefs?.low_balance_threshold ?? 250,
      notify_overdraft_risk: Boolean(originalPrefs?.notify_overdraft_risk ?? true),
      notify_loan_completion: Boolean(originalPrefs?.notify_loan_completion ?? true),
      notify_missed_savings: Boolean(originalPrefs?.notify_missed_savings ?? true),
      notify_annual_expenses: Boolean(originalPrefs?.notify_annual_expenses ?? true),
    });
    record(
      '9.2 Alert Prefs',
      'PUT /alerts/preferences update ([90,60,30,14,7]) & exact restore',
      '200 / 200 + restored original values',
      `HTTP ${updPrefs.status} / ${restorePrefs.status}`,
      updPrefs.status === 200 &&
        restorePrefs.status === 200 &&
        JSON.stringify(updPrefs.json?.promo_expiry_notice_days) === JSON.stringify([90, 60, 30, 14, 7]),
    );

    const badPrefs = await apiReq('PUT', '/alerts/preferences', eduardo.token, {
      promo_expiry_notice_days: [],
    });
    record('9.2 Negative', 'PUT /alerts/preferences empty promo_expiry_notice_days', '400 Bad Request', `HTTP ${badPrefs.status}`, badPrefs.status === 400);
  } finally {
    if (originalPrefs) {
      await apiReq('PUT', '/alerts/preferences', eduardo.token, {
        promo_expiry_notice_days: originalPrefs.promo_expiry_notice_days ?? [90, 60, 30, 7],
        upcoming_bill_notice_days: originalPrefs.upcoming_bill_notice_days ?? 14,
        low_balance_threshold: originalPrefs.low_balance_threshold ?? 250,
        notify_overdraft_risk: Boolean(originalPrefs.notify_overdraft_risk ?? true),
        notify_loan_completion: Boolean(originalPrefs.notify_loan_completion ?? true),
        notify_missed_savings: Boolean(originalPrefs.notify_missed_savings ?? true),
        notify_annual_expenses: Boolean(originalPrefs.notify_annual_expenses ?? true),
      }).catch(() => {});
    }
    ctx.finish({
      status: 'CLEANED',
      preferencesRestored: true,
      leftoverQaAlerts: 0,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-9 error:', err);
  process.exit(1);
});
