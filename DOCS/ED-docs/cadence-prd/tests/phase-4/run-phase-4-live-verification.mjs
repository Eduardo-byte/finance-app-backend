import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-4-live-verification-output.json');
const QA_PREFIX = '__QA_P4_';

async function main() {
  const ctx = await createLiveContext('phase-4', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;
  const created = { incomeId: null, tempPlanId: null };

  try {
    // 1. Security & Anon RLS
    for (const p of ['/income-sources', '/temporary-budgets', '/dashboard/summary']) {
      const r = await apiReq('GET', p, null);
      record('4.x Security', `Unauthenticated GET ${p}`, '401', `HTTP ${r.status}`, r.status === 401);
    }
    for (const table of ['income_sources', 'temporary_budget_plans', 'temporary_budget_items']) {
      const { data } = await pureAnon.from(table).select('id').limit(5);
      record('4.x DB RLS Anon', `anon SELECT public.${table}`, '0 rows', `${data?.length ?? 0} rows`, (data?.length ?? 0) === 0);
    }

    // 2. Milestone 4.1 — Income Sources CRUD, Cycle Window & Partner Isolation
    const cycleRes = await apiReq('GET', '/income-sources/cycle?mode=payday', eduardo.token);
    record(
      '4.1 Payday Cycle',
      'GET /income-sources/cycle?mode=payday returns UTC cycle bounds',
      '200 + cycleStartDate & cycleEndDate',
      `HTTP ${cycleRes.status}`,
      cycleRes.status === 200 && Boolean(cycleRes.json?.cycleStartDate) && Boolean(cycleRes.json?.cycleEndDate),
      `${cycleRes.json?.cycleStartDate} -> ${cycleRes.json?.cycleEndDate}`,
    );

    const badIncome = await apiReq('POST', '/income-sources', eduardo.token, {
      name: `${QA_PREFIX}BAD`,
      expected_amount: -50,
      payday_day: 25,
    });
    record('4.1 Negative', 'POST /income-sources negative amount', '400 Bad Request', `HTTP ${badIncome.status}`, badIncome.status === 400);

    const newInc = await apiReq('POST', '/income-sources', eduardo.token, {
      name: `${QA_PREFIX}FREELANCE`,
      expected_amount: 450,
      frequency: 'monthly',
      payday_day: 15,
      weekend_adjustment: 'previous_working_day',
      is_primary: false,
      is_household_visible: false,
      is_active: true,
    });
    created.incomeId = newInc.json?.id ?? null;
    record(
      '4.1 Income CRUD',
      'POST /income-sources (private personal income source)',
      '201 Created',
      `HTTP ${newInc.status}`,
      newInc.status === 201 && Boolean(created.incomeId),
      `id=${created.incomeId}`,
    );

    if (created.incomeId) {
      // Anti-BOLA: Monica must not see private income source (is_household_visible=false)
      const monIncs = await apiReq('GET', '/income-sources?includeHousehold=true', monica.token);
      const monSeesPrivateInc = Array.isArray(monIncs.json) && monIncs.json.some((i) => i.id === created.incomeId);
      record(
        '4.1 RLS Isolation',
        'Partner cannot view Eduardo non-household-visible income source',
        'hidden=true',
        `hidden=${!monSeesPrivateInc}`,
        !monSeesPrivateInc,
      );

      const updInc = await apiReq('PUT', '/income-sources', eduardo.token, {
        id: created.incomeId,
        expected_amount: 500,
      });
      record('4.1 Income CRUD', 'PUT /income-sources updates expected_amount to £500', '200 OK', `HTTP ${updInc.status}`, updInc.status === 200 && Number(updInc.json?.expected_amount) === 500);

      const delInc = await apiReq('DELETE', `/income-sources?id=${created.incomeId}`, eduardo.token);
      record('4.1 Income CRUD', 'DELETE /income-sources cleanup', '200 OK', `HTTP ${delInc.status}`, delInc.status === 200);
      if (delInc.status === 200) created.incomeId = null;
    }

    // 3. Milestone 4.2 — Shared Budgets + Temporary Holiday Budget Override (Standard Budgets Untouched)
    const stdBudgetsBefore = await apiReq('GET', '/budgets?month=12&year=2026', eduardo.token);
    const stdSignatureBefore = JSON.stringify(stdBudgetsBefore.json);

    const createdPlan = await apiReq('POST', '/temporary-budgets', eduardo.token, {
      name: `${QA_PREFIX}ALGARVE_HOLIDAY`,
      cycle_start: '2027-08-01',
      cycle_end: '2027-08-31',
      expected_income_override: 2440,
      fixed_commitments_override: 866.73,
      savings_contribution: 500,
      safety_buffer: 100,
      is_shared: false,
      status: 'draft',
      items: [
        { label: 'Groceries & Nappies', item_kind: 'override_expense', planned_amount: 270, replaces_standard_category: true },
        { label: 'Fuel', item_kind: 'override_expense', planned_amount: 40, replaces_standard_category: true },
        { label: 'Other planned expenses', item_kind: 'override_expense', planned_amount: 50, replaces_standard_category: false },
      ],
    });
    created.tempPlanId = createdPlan.json?.id ?? null;
    record(
      '4.2 Holiday Override',
      'POST /temporary-budgets (PRD Section 19 exact holiday scenario)',
      '201 Created',
      `HTTP ${createdPlan.status}`,
      createdPlan.status === 201 && Boolean(created.tempPlanId),
    );

    if (created.tempPlanId) {
      const aff = await apiReq('GET', `/temporary-budgets/${created.tempPlanId}/affordability`, eduardo.token);
      const stdBudgetsAfter = await apiReq('GET', '/budgets?month=12&year=2026', eduardo.token);
      const untouched = JSON.stringify(stdBudgetsAfter.json) === stdSignatureBefore;
      record(
        '4.2 Section 19 Math',
        'GET /temporary-budgets/:id/affordability matches exact PRD £1,213.27 & £613.27 + standard budgets untouched',
        'availableBeforeSavings=£1213.27, availableHolidayBudget=£613.27, untouched=true',
        `beforeSavings=£${aff.json?.availableBeforeSavingsAndHoliday}, holiday=£${aff.json?.availableHolidayBudget}, untouched=${untouched}`,
        aff.status === 200 &&
          Math.round(Number(aff.json?.availableBeforeSavingsAndHoliday) * 100) === 121327 &&
          Math.round(Number(aff.json?.availableHolidayBudget) * 100) === 61327 &&
          aff.json?.standardBudgetsModified === false &&
          untouched,
      );

      const delPlan = await apiReq('DELETE', `/temporary-budgets?id=${created.tempPlanId}`, eduardo.token);
      record('4.2 Holiday Override', 'DELETE /temporary-budgets cleanup', '200 OK', `HTTP ${delPlan.status}`, delPlan.status === 200);
      if (delPlan.status === 200) created.tempPlanId = null;
    }

    // 4. Milestone 4.3 — Safe-to-Spend v2 (Personal vs Household + Payday vs Calendar)
    const pPayday = await apiReq('GET', '/dashboard/summary?showAiInsights=false&view=personal&cycle=payday', eduardo.token);
    const pCalendar = await apiReq('GET', '/dashboard/summary?showAiInsights=false&view=personal&cycle=calendar', eduardo.token);
    const hhPayday = await apiReq('GET', '/dashboard/summary?showAiInsights=false&view=household&cycle=payday', eduardo.token);
    record(
      '4.3 Safe-to-Spend v2',
      'Dual cycle (payday vs calendar) & Personal vs Household isolation + zero budgetHealth',
      '200/200/200 + distinct personal vs household + breakdown present',
      `personal=£${pPayday.json?.safeToSpendToday}, calendar=£${pCalendar.json?.safeToSpendToday}, household=£${hhPayday.json?.safeToSpendToday}`,
      pPayday.status === 200 &&
        pCalendar.status === 200 &&
        hhPayday.status === 200 &&
        pPayday.json?.cycleWindow?.cycleMode === 'payday' &&
        pCalendar.json?.cycleWindow?.cycleMode === 'calendar' &&
        pPayday.json?.safeToSpendToday !== hhPayday.json?.safeToSpendToday &&
        pPayday.json?.budgetHealth === undefined,
    );
  } finally {
    if (created.incomeId) await apiReq('DELETE', `/income-sources?id=${created.incomeId}`, eduardo.token).catch(() => {});
    if (created.tempPlanId) await apiReq('DELETE', `/temporary-budgets?id=${created.tempPlanId}`, eduardo.token).catch(() => {});
    const [qaInc, qaPlans] = await Promise.all([
      admin.from('income_sources').select('id').like('name', `${QA_PREFIX}%`),
      admin.from('temporary_budget_plans').select('id').like('name', `${QA_PREFIX}%`),
    ]);
    ctx.finish({
      status: (qaInc.data?.length ?? 0) === 0 && (qaPlans.data?.length ?? 0) === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
      leftoverQaIncomeSources: qaInc.data?.length ?? 0,
      leftoverQaTemporaryBudgets: qaPlans.data?.length ?? 0,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-4 error:', err);
  process.exit(1);
});
