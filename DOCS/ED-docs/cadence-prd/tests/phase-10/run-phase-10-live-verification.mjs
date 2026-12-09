import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../../../../..');
const OUTPUT_JSON = path.join(__dirname, 'phase-10-live-verification-output.json');

function loadEnv() {
  const envPath = path.join(BACKEND_ROOT, '.env');
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match) {
      out[match[1]] = match[2].replace(/^["']|["']$/g, '').trim();
    }
  }
  return out;
}

const PORT = Number(process.env.VERIFY_PORT || '3979');
const BASE_URL = `http://127.0.0.1:${PORT}`;
const QA_PREFIX = '__QA_PHASE10_';

const results = [];
const createdIds = {
  settlementId: null,
  accountId: null,
  categoryId: null,
  goalId: null,
};

function record(category, name, expected, actual, passed, detail = '') {
  results.push({
    index: results.length + 1,
    category,
    name,
    expected,
    actual,
    passed: Boolean(passed),
    detail,
  });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(
    `[${tag}] #${results.length} (${category}) ${name} -> ${actual}${detail ? ` | ${detail}` : ''}`,
  );
}

async function apiReq(method, urlPath, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function signInUser(admin, anon, email) {
  const link = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (link.error) throw new Error(`Failed generating link for ${email}: ${link.error.message}`);
  const verified = await anon.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: 'magiclink',
  });
  if (verified.error || !verified.data.session) {
    throw new Error(`Failed verifying session for ${email}: ${verified.error?.message}`);
  }
  return {
    token: verified.data.session.access_token,
    userId: verified.data.user.id,
  };
}

async function main() {
  const env = loadEnv();
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const authClient = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const pureAnon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const server = spawn('node', ['dist/main.js'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, ...env, PORT: String(PORT) },
    stdio: 'ignore',
  });

  const stopServer = () => {
    try {
      server.kill('SIGTERM');
    } catch {
      // ignore
    }
  };
  process.on('exit', stopServer);

  let eduardo = null;
  let monica = null;
  let teardownProof = null;

  try {
    let healthy = false;
    for (let i = 0; i < 35; i++) {
      try {
        const res = await fetch(`${BASE_URL}/health`);
        if (res.ok) {
          healthy = true;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (!healthy) throw new Error(`Local NestJS server failed to start on ${BASE_URL}`);

    eduardo = await signInUser(admin, authClient, 'primary-member@example.com');
    monica = await signInUser(admin, authClient, 'partner-member@example.com');

    // =========================================================================
    // 1. Unauthenticated 401 Security Checks
    // =========================================================================
    for (const protectedPath of [
      '/dashboard/summary',
      '/alerts',
      '/household',
      '/savings/resilience',
    ]) {
      const res = await apiReq('GET', protectedPath, null);
      record(
        'Security 401',
        `Unauthenticated GET ${protectedPath}`,
        '401',
        String(res.status),
        res.status === 401,
      );
    }

    // =========================================================================
    // 2. Direct PostgREST Anon RLS Matrix (0 rows visible)
    // =========================================================================
    for (const table of ['accounts', 'categories', 'budgets', 'saving_goals']) {
      const { data, error } = await pureAnon.from(table).select('id').limit(5);
      const count = Array.isArray(data) ? data.length : 0;
      record(
        'DB RLS Anon',
        `anon SELECT public.${table}`,
        '0 rows',
        `${count} rows${error ? ` (blocked: ${error.code || error.message})` : ''}`,
        count === 0,
      );
    }

    // =========================================================================
    // 3. Milestone 10.1 — Dashboard Cockpit v2, Alerts, Settlements, Household
    // =========================================================================
    const dashPersonal = await apiReq(
      'GET',
      '/dashboard/summary?showAiInsights=false&view=personal',
      eduardo.token,
    );
    const hasFiveMetrics =
      typeof dashPersonal.json?.safeToSpendToday === 'number' &&
      typeof dashPersonal.json?.availableCashToday === 'number' &&
      typeof dashPersonal.json?.committedBeforePayday === 'number' &&
      typeof dashPersonal.json?.projectedBeforePayday === 'number' &&
      typeof dashPersonal.json?.projectedAfterPayday === 'number';
    record(
      '10.1 Dashboard',
      'GET /dashboard/summary?view=personal',
      '200 + 5 Safe-to-Spend metrics + breakdown',
      `HTTP ${dashPersonal.status}`,
      dashPersonal.status === 200 &&
        hasFiveMetrics &&
        Array.isArray(dashPersonal.json?.safeToSpendBreakdown) &&
        dashPersonal.json.safeToSpendBreakdown.length > 0 &&
        dashPersonal.json.budgetHealth === undefined,
      `safeToSpendToday=£${dashPersonal.json?.safeToSpendToday}, breakdown=${dashPersonal.json?.safeToSpendBreakdown?.length}, EF=${dashPersonal.json?.emergencyFundMonths}mo`,
    );

    const dashHousehold = await apiReq(
      'GET',
      '/dashboard/summary?showAiInsights=false&view=household',
      eduardo.token,
    );
    record(
      '10.1 Dashboard',
      'GET /dashboard/summary?view=household',
      '200 + Household view & PartnerDebt',
      `HTTP ${dashHousehold.status}`,
      dashHousehold.status === 200 &&
        dashHousehold.json?.viewMode === 'household' &&
        dashHousehold.json?.partnerDebt?.partnerName === 'Monica',
      `householdSafeToSpend=£${dashHousehold.json?.safeToSpendToday}, partnerDebt=£${dashHousehold.json?.partnerDebt?.netOwedToMe}`,
    );

    const dashBadView = await apiReq(
      'GET',
      '/dashboard/summary?view=invalid',
      eduardo.token,
    );
    record(
      '10.1 Negative',
      'GET /dashboard/summary?view=invalid',
      '400 Bad Request',
      `HTTP ${dashBadView.status}`,
      dashBadView.status === 400,
    );

    const alertsRes = await apiReq('GET', '/alerts?view=personal', eduardo.token);
    record(
      '10.1 Alerts',
      'GET /alerts?view=personal',
      '200 + active alerts list',
      `HTTP ${alertsRes.status}`,
      alertsRes.status === 200 && Array.isArray(alertsRes.json?.alerts),
      `active=${alertsRes.json?.counts?.active}`,
    );

    const alertsBadView = await apiReq('GET', '/alerts?view=wrong', eduardo.token);
    record(
      '10.1 Negative',
      'GET /alerts?view=wrong',
      '400 Bad Request',
      `HTTP ${alertsBadView.status}`,
      alertsBadView.status === 400,
    );

    const hhStatus = await apiReq('GET', '/household', eduardo.token);
    const jointTopUp = await apiReq('GET', '/household/joint-topup', eduardo.token);
    record(
      '10.1 Household',
      'GET /household & GET /household/joint-topup',
      '200 + linked partner Monica + joint account',
      `HTTP ${hhStatus.status} / ${jointTopUp.status}`,
      hhStatus.status === 200 &&
        hhStatus.json?.partner?.displayName === 'Monica' &&
        jointTopUp.status === 200 &&
        jointTopUp.json?.jointAccounts?.length >= 1,
      `jointBalance=£${jointTopUp.json?.totalJointBalance}`,
    );

    const badSettlement = await apiReq('POST', '/settlements', eduardo.token, {
      from_user_id: monica.userId,
      to_user_id: eduardo.userId,
      amount: 0,
    });
    record(
      '10.1 Negative',
      'POST /settlements with amount=0',
      '400 Bad Request',
      `HTTP ${badSettlement.status}`,
      badSettlement.status === 400,
    );

    const createdSettlement = await apiReq('POST', '/settlements', eduardo.token, {
      from_user_id: monica.userId,
      to_user_id: eduardo.userId,
      amount: 1.0,
      note: `${QA_PREFIX}SETTLEMENT`,
    });
    createdIds.settlementId = createdSettlement.json?.id ?? null;
    record(
      '10.1 Settlements',
      'POST /settlements (£1.00 ledger-only QA round-trip)',
      '201 Created',
      `HTTP ${createdSettlement.status}`,
      createdSettlement.status === 201 && Boolean(createdIds.settlementId),
      `id=${createdIds.settlementId}`,
    );
    if (createdIds.settlementId) {
      const delSettle = await apiReq(
        'DELETE',
        `/settlements?id=${createdIds.settlementId}`,
        eduardo.token,
      );
      record(
        '10.1 Settlements',
        'DELETE /settlements (cleanup)',
        '200 OK',
        `HTTP ${delSettle.status}`,
        delSettle.status === 200,
      );
      if (delSettle.status === 200) createdIds.settlementId = null;
    }

    // =========================================================================
    // 4. Milestone 10.2 — Profile Payday Cycle & Alert Preferences
    // =========================================================================
    const profileRes = await apiReq('GET', '/user/profile', eduardo.token);
    const putProfile = await apiReq('PUT', '/user/profile', eduardo.token, {
      payday_day: profileRes.json?.payday_day ?? 25,
      minimum_safe_buffer: profileRes.json?.minimum_safe_buffer ?? 250,
      payday_weekend_adjustment:
        profileRes.json?.payday_weekend_adjustment ?? 'previous_working_day',
      reporting_cycle_mode: profileRes.json?.reporting_cycle_mode ?? 'payday',
    });
    record(
      '10.2 Settings',
      'GET & PUT /user/profile (payday cycle idempotent round-trip)',
      '200 OK',
      `HTTP ${profileRes.status} / ${putProfile.status}`,
      profileRes.status === 200 && putProfile.status === 200,
      `payday=${putProfile.json?.payday_day}, shift=${putProfile.json?.payday_weekend_adjustment}, cycle=${putProfile.json?.reporting_cycle_mode}`,
    );

    const badProfile = await apiReq('PUT', '/user/profile', eduardo.token, {
      payday_day: 99,
    });
    record(
      '10.2 Negative',
      'PUT /user/profile with payday_day=99',
      '400 Bad Request',
      `HTTP ${badProfile.status}`,
      badProfile.status === 400,
    );

    const alertPrefs = await apiReq('GET', '/alerts/preferences', eduardo.token);
    const putAlertPrefs = await apiReq('PUT', '/alerts/preferences', eduardo.token, {
      promo_expiry_notice_days: alertPrefs.json?.promo_expiry_notice_days ?? [90, 60, 30, 7],
      upcoming_bill_notice_days: alertPrefs.json?.upcoming_bill_notice_days ?? 14,
      low_balance_threshold: alertPrefs.json?.low_balance_threshold ?? 250,
      notify_overdraft_risk: Boolean(alertPrefs.json?.notify_overdraft_risk),
      notify_loan_completion: Boolean(alertPrefs.json?.notify_loan_completion),
      notify_missed_savings: Boolean(alertPrefs.json?.notify_missed_savings),
      notify_annual_expenses: Boolean(alertPrefs.json?.notify_annual_expenses),
    });
    record(
      '10.2 Alert Prefs',
      'GET & PUT /alerts/preferences (idempotent round-trip)',
      '200 OK',
      `HTTP ${alertPrefs.status} / ${putAlertPrefs.status}`,
      alertPrefs.status === 200 && putAlertPrefs.status === 200,
      `promoDays=${JSON.stringify(putAlertPrefs.json?.promo_expiry_notice_days)}`,
    );

    const badAlertPrefs = await apiReq('PUT', '/alerts/preferences', eduardo.token, {
      promo_expiry_notice_days: [],
    });
    record(
      '10.2 Negative',
      'PUT /alerts/preferences with empty promo_expiry_notice_days=[]',
      '400 Bad Request',
      `HTTP ${badAlertPrefs.status}`,
      badAlertPrefs.status === 400,
    );

    // =========================================================================
    // 5. Milestone 10.3 — Accounts & Categories + Anti-BOLA RLS
    // =========================================================================
    const badAcc = await apiReq('POST', '/accounts', eduardo.token, {
      name: `${QA_PREFIX}BAD_ACC`,
      type: 'bank',
      balance: 10,
      account_purpose: 'invalid_purpose',
    });
    record(
      '10.3 Negative',
      'POST /accounts with invalid account_purpose',
      '400 Bad Request',
      `HTTP ${badAcc.status}`,
      badAcc.status === 400,
    );

    const createdAcc = await apiReq('POST', '/accounts', eduardo.token, {
      name: `${QA_PREFIX}MONZO_POT`,
      type: 'savings',
      balance: 150,
      is_joint: false,
      account_purpose: 'savings',
      included_in_safe_to_spend: false,
      institution: 'monzo',
      credit_limit_minor: 0,
      overdraft_limit_minor: 0,
    });
    createdIds.accountId = createdAcc.json?.id ?? null;
    record(
      '10.3 Accounts',
      'POST /accounts (UK institution + purpose + ring-fenced)',
      '201 Created',
      `HTTP ${createdAcc.status}`,
      createdAcc.status === 201 && Boolean(createdIds.accountId),
      `id=${createdIds.accountId}, institution=${createdAcc.json?.institution}`,
    );

    if (createdIds.accountId) {
      // Anti-BOLA: Monica attempts to see & delete Eduardo's private personal account
      const monicaAccs = await apiReq('GET', '/accounts', monica.token);
      const monicaSeesPrivateAcc = Array.isArray(monicaAccs.json)
        ? monicaAccs.json.some((a) => a.id === createdIds.accountId)
        : false;
      await apiReq('DELETE', `/accounts?id=${createdIds.accountId}`, monica.token);
      const eduAccsAfter = await apiReq('GET', '/accounts', eduardo.token);
      const stillExists = Array.isArray(eduAccsAfter.json)
        ? eduAccsAfter.json.some((a) => a.id === createdIds.accountId)
        : false;
      record(
        '10.3 RLS Anti-BOLA',
        'Partner cannot view or delete private non-joint account',
        'hidden=true, preserved=true',
        `hidden=${!monicaSeesPrivateAcc}, preserved=${stillExists}`,
        !monicaSeesPrivateAcc && stillExists,
      );

      const delAcc = await apiReq(
        'DELETE',
        `/accounts?id=${createdIds.accountId}`,
        eduardo.token,
      );
      record(
        '10.3 Accounts',
        'DELETE /accounts (owner cleanup)',
        '200 OK',
        `HTTP ${delAcc.status}`,
        delAcc.status === 200,
      );
      if (delAcc.status === 200) createdIds.accountId = null;
    }

    const badCat = await apiReq('POST', '/categories', eduardo.token, {
      name: `${QA_PREFIX}BAD_CAT`,
      type: 'transfer',
    });
    const badCatKind = await apiReq('POST', '/categories', eduardo.token, {
      name: `${QA_PREFIX}BAD_KIND`,
      type: 'expense',
      default_expense_kind: 'monthly',
    });
    record(
      '10.3 Negative',
      'POST /categories invalid type & invalid default_expense_kind',
      '400 / 400',
      `HTTP ${badCat.status} / ${badCatKind.status}`,
      badCat.status === 400 && badCatKind.status === 400,
    );

    // Check if 20261208140000_category_classification_defaults.sql is applied on Cloud
    const existingCats = await apiReq('GET', '/categories', eduardo.token);
    const hasDefaultsSchema =
      Array.isArray(existingCats.json) &&
      existingCats.json.length > 0 &&
      'default_expense_kind' in existingCats.json[0];

    const createdCat = await apiReq(
      'POST',
      '/categories',
      eduardo.token,
      hasDefaultsSchema
        ? {
            name: `${QA_PREFIX}CATEGORY`,
            type: 'expense',
            icon: 'tags',
            default_expense_kind: 'fixed',
            default_priority: 'essential',
          }
        : {
            name: `${QA_PREFIX}CATEGORY`,
            type: 'expense',
            icon: 'tags',
          },
    );
    createdIds.categoryId = createdCat.json?.id ?? null;
    record(
      '10.3 Categories',
      'POST /categories (create + partner read visibility + anti-delete)',
      '201 Created',
      `HTTP ${createdCat.status}`,
      createdCat.status === 201 && Boolean(createdIds.categoryId),
      `defaultsMigrationApplied=${hasDefaultsSchema}`,
    );

    if (createdIds.categoryId) {
      await apiReq('DELETE', `/categories?id=${createdIds.categoryId}`, monica.token);
      const catsAfterPartnerDel = await apiReq('GET', '/categories', eduardo.token);
      const catPreserved = Array.isArray(catsAfterPartnerDel.json)
        ? catsAfterPartnerDel.json.some((c) => c.id === createdIds.categoryId)
        : false;
      record(
        '10.3 RLS Anti-BOLA',
        'Partner cannot delete Eduardo category',
        'preserved=true',
        `preserved=${catPreserved}`,
        catPreserved,
      );

      const delCat = await apiReq(
        'DELETE',
        `/categories?id=${createdIds.categoryId}`,
        eduardo.token,
      );
      record(
        '10.3 Categories',
        'DELETE /categories (owner cleanup)',
        '200 OK',
        `HTTP ${delCat.status}`,
        delCat.status === 200,
      );
      if (delCat.status === 200) createdIds.categoryId = null;
    }

    // =========================================================================
    // 6. Milestone 10.4 — Month-Scoped Budgets, 409 Conflict & Holiday Planner
    // =========================================================================
    const decBudgets = await apiReq('GET', '/budgets?month=12&year=2026', eduardo.token);
    const novBudgets = await apiReq('GET', '/budgets?month=11&year=2026', eduardo.token);
    const allDecMatch =
      Array.isArray(decBudgets.json) &&
      decBudgets.json.length > 0 &&
      decBudgets.json.every((b) => b.month === 12 && b.year === 2026);
    const allNovMatch =
      Array.isArray(novBudgets.json) &&
      novBudgets.json.length > 0 &&
      novBudgets.json.every((b) => b.month === 11 && b.year === 2026);
    record(
      '10.4 Budgets',
      'GET /budgets?month=12&year=2026 vs month=11&year=2026',
      'Strict month isolation',
      `Dec=${decBudgets.json?.length}, Nov=${novBudgets.json?.length}`,
      decBudgets.status === 200 && novBudgets.status === 200 && allDecMatch && allNovMatch,
    );

    const existingDecCategoryId = decBudgets.json?.[0]?.category_id;
    const dupBudget = await apiReq('POST', '/budgets', eduardo.token, {
      category_id: existingDecCategoryId,
      amount: 100,
      month: 12,
      year: 2026,
    });
    record(
      '10.4 Negative 409',
      'POST /budgets duplicate category in Dec 2026',
      '409 Conflict',
      `HTTP ${dupBudget.status}`,
      dupBudget.status === 409,
      dupBudget.json?.message || '',
    );

    const tempPlans = await apiReq('GET', '/temporary-budgets', eduardo.token);
    const firstPlanId = tempPlans.json?.[0]?.id;
    const affordability = firstPlanId
      ? await apiReq('GET', `/temporary-budgets/${firstPlanId}/affordability`, eduardo.token)
      : { status: 0, json: null };
    record(
      '10.4 Holiday Planner',
      'GET /temporary-budgets & /:id/affordability',
      '200 + standardBudgetsModified=false',
      `HTTP ${tempPlans.status} / ${affordability.status}`,
      tempPlans.status === 200 &&
        affordability.status === 200 &&
        affordability.json?.standardBudgetsModified === false,
      `plan="${tempPlans.json?.[0]?.name}", safeHoliday=£${affordability.json?.availableHolidayBudget}`,
    );

    // =========================================================================
    // 7. Milestone 10.5 — Savings Resilience, Contribute, Withdraw & Privacy
    // =========================================================================
    const resPersonal = await apiReq(
      'GET',
      '/savings/resilience?view=personal',
      eduardo.token,
    );
    const resHousehold = await apiReq(
      'GET',
      '/savings/resilience?view=household',
      eduardo.token,
    );
    const bucketSumMatches =
      Math.round(
        ((resPersonal.json?.protectedSavings ?? 0) +
          (resPersonal.json?.allocatedSavings ?? 0) +
          (resPersonal.json?.unallocatedSavings ?? 0)) *
          100,
      ) === Math.round((resPersonal.json?.totalSavings ?? 0) * 100);
    record(
      '10.5 Resilience',
      'GET /savings/resilience (personal & household + 3-bucket identity)',
      '200 + protected+allocated+unallocated===total',
      `HTTP ${resPersonal.status} / ${resHousehold.status}`,
      resPersonal.status === 200 && resHousehold.status === 200 && bucketSumMatches,
      `personalEF=${resPersonal.json?.emergencyFundCoverageMonths}mo, householdEF=${resHousehold.json?.emergencyFundCoverageMonths}mo`,
    );

    const badResView = await apiReq(
      'GET',
      '/savings/resilience?view=invalid',
      eduardo.token,
    );
    record(
      '10.5 Negative',
      'GET /savings/resilience?view=invalid',
      '400 Bad Request',
      `HTTP ${badResView.status}`,
      badResView.status === 400,
    );

    const createdGoal = await apiReq('POST', '/savings', eduardo.token, {
      name: `${QA_PREFIX}GOAL`,
      target_amount: 500,
      current_amount: 100,
      goal_type: 'holiday',
      priority: 2,
      monthly_contribution: 50,
      is_protected: false,
      is_shared: false,
    });
    createdIds.goalId = createdGoal.json?.id ?? null;
    record(
      '10.5 Savings CRUD',
      'POST /savings (QA goal create)',
      '201 Created',
      `HTTP ${createdGoal.status}`,
      createdGoal.status === 201 && Boolean(createdIds.goalId),
    );

    if (createdIds.goalId) {
      const contrib = await apiReq(
        'POST',
        `/savings/${createdIds.goalId}/contribute`,
        eduardo.token,
        { amount: 25, note: `${QA_PREFIX}DEPOSIT` },
      );
      const badWithdraw = await apiReq(
        'POST',
        `/savings/${createdIds.goalId}/withdraw`,
        eduardo.token,
        { amount: 10, reason_kind: 'invalid_reason' },
      );
      const withdraw = await apiReq(
        'POST',
        `/savings/${createdIds.goalId}/withdraw`,
        eduardo.token,
        { amount: 25, reason_kind: 'goal_transfer', note: `${QA_PREFIX}WITHDRAW` },
      );
      const history = await apiReq(
        'GET',
        `/savings/${createdIds.goalId}/contributions`,
        eduardo.token,
      );
      record(
        '10.5 Transfers',
        'POST contribute (+£25) -> bad reason (400) -> withdraw (-£25) -> GET history',
        '201 / 400 / 201 / 200 (2 entries)',
        `${contrib.status} / ${badWithdraw.status} / ${withdraw.status} / ${history.status} (${history.json?.length ?? 0} entries)`,
        contrib.status === 201 &&
          badWithdraw.status === 400 &&
          withdraw.status === 201 &&
          history.status === 200 &&
          (history.json?.length ?? 0) === 2,
      );

      const delGoal = await apiReq(
        'DELETE',
        `/savings?id=${createdIds.goalId}`,
        eduardo.token,
      );
      record(
        '10.5 Savings CRUD',
        'DELETE /savings (owner cleanup)',
        '200 OK',
        `HTTP ${delGoal.status}`,
        delGoal.status === 200,
      );
      if (delGoal.status === 200) createdIds.goalId = null;
    }

    // RLS Privacy Shield on Transactions
    const eduTxs = await apiReq('GET', '/transactions?month=12&year=2026', eduardo.token);
    const monTxs = await apiReq('GET', '/transactions?month=12&year=2026', monica.token);
    const eduSeesOwnPrivate = Array.isArray(eduTxs.json)
      ? eduTxs.json.some((t) => String(t.note || '').includes('Secret Anniversary Gift'))
      : false;
    const monSeesEduPrivate = Array.isArray(monTxs.json)
      ? monTxs.json.some((t) => String(t.note || '').includes('Secret Anniversary Gift'))
      : false;
    const eduSeesMonPrivate = Array.isArray(eduTxs.json)
      ? eduTxs.json.some((t) => String(t.note || '').includes('Secret Birthday Surprise'))
      : false;
    record(
      'RLS Privacy Shield',
      'Private scope isolation between Eduardo and Monica',
      'eduSeesOwn=true, monSeesEdu=false, eduSeesMon=false',
      `eduSeesOwn=${eduSeesOwnPrivate}, monSeesEdu=${monSeesEduPrivate}, eduSeesMon=${eduSeesMonPrivate}`,
      eduSeesOwnPrivate && !monSeesEduPrivate && !eduSeesMonPrivate,
    );
  } finally {
    // Guaranteed cleanup of any QA artifacts
    if (createdIds.settlementId && eduardo) {
      await apiReq('DELETE', `/settlements?id=${createdIds.settlementId}`, eduardo.token).catch(() => {});
    }
    if (createdIds.accountId && eduardo) {
      await apiReq('DELETE', `/accounts?id=${createdIds.accountId}`, eduardo.token).catch(() => {});
    }
    if (createdIds.categoryId && eduardo) {
      await apiReq('DELETE', `/categories?id=${createdIds.categoryId}`, eduardo.token).catch(() => {});
    }
    if (createdIds.goalId && eduardo) {
      await apiReq('DELETE', `/savings?id=${createdIds.goalId}`, eduardo.token).catch(() => {});
    }

    // Verify 0 leftover QA records directly in Supabase
    const [qaAccounts, qaCategories, qaGoals, qaSettlements] = await Promise.all([
      admin.from('accounts').select('id').like('name', `${QA_PREFIX}%`),
      admin.from('categories').select('id').like('name', `${QA_PREFIX}%`),
      admin.from('saving_goals').select('id').like('name', `${QA_PREFIX}%`),
      admin.from('settlements').select('id').like('note', `${QA_PREFIX}%`),
    ]);

    teardownProof = {
      status:
        (qaAccounts.data?.length ?? 0) === 0 &&
        (qaCategories.data?.length ?? 0) === 0 &&
        (qaGoals.data?.length ?? 0) === 0 &&
        (qaSettlements.data?.length ?? 0) === 0
          ? 'CLEANED'
          : 'LEFTOVER_DETECTED',
      leftoverQaAccounts: qaAccounts.data?.length ?? 0,
      leftoverQaCategories: qaCategories.data?.length ?? 0,
      leftoverQaSavingGoals: qaGoals.data?.length ?? 0,
      leftoverQaSettlements: qaSettlements.data?.length ?? 0,
    };

    stopServer();
  }

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;
  const summary = {
    executedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    totalChecks: results.length,
    passed: passedCount,
    failed: failedCount,
    teardownProof,
    checks: results,
  };

  fs.writeFileSync(OUTPUT_JSON, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log('\n=== SUMMARY ===');
  console.log(`Passed: ${passedCount}/${results.length} | Failed: ${failedCount}`);
  console.log('TEARDOWN_PROOF:', JSON.stringify(teardownProof));

  if (failedCount > 0 || teardownProof.status !== 'CLEANED') {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
