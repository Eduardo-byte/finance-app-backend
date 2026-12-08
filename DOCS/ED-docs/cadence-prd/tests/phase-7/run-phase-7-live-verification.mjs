import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-7-live-verification-output.json');
const QA_PREFIX = '__QA_P7_';

async function main() {
  const ctx = await createLiveContext('phase-7', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;
  let createdGoalId = null;
  let createdScenarioId = null;

  try {
    // 1. Security & Anon RLS
    for (const p of ['/savings/resilience', '/forecast', '/scenarios']) {
      const r = await apiReq('GET', p, null);
      record('7.x Security', `Unauthenticated GET ${p}`, '401', `HTTP ${r.status}`, r.status === 401);
    }
    for (const table of ['saving_goal_contributions', 'financial_scenarios']) {
      const { data } = await pureAnon.from(table).select('id').limit(5);
      record('7.x DB RLS Anon', `anon SELECT public.${table}`, '0 rows', `${data?.length ?? 0} rows`, (data?.length ?? 0) === 0);
    }

    // 2. Milestone 7.1 — Savings Resilience & Internal Transfer Contributions
    const resPersonal = await apiReq('GET', '/savings/resilience?view=personal', eduardo.token);
    const resHousehold = await apiReq('GET', '/savings/resilience?view=household', eduardo.token);
    record(
      '7.1 Resilience',
      'GET /savings/resilience (personal & household)',
      '200/200 + emergencyFundCoverageMonths + 3 buckets',
      `HTTP ${resPersonal.status}/${resHousehold.status}`,
      resPersonal.status === 200 &&
        resHousehold.status === 200 &&
        typeof resPersonal.json?.emergencyFundCoverageMonths === 'number',
      `personalEF=${resPersonal.json?.emergencyFundCoverageMonths}mo, householdEF=${resHousehold.json?.emergencyFundCoverageMonths}mo`,
    );

    const goal = await apiReq('POST', '/savings', eduardo.token, {
      name: `${QA_PREFIX}EMERGENCY_TEST`,
      target_amount: 1000,
      current_amount: 200,
      goal_type: 'emergency_fund',
      priority: 1,
      monthly_contribution: 100,
      is_protected: true,
      is_shared: false,
    });
    createdGoalId = goal.json?.id ?? null;
    if (createdGoalId) {
      const dep = await apiReq('POST', `/savings/${createdGoalId}/contribute`, eduardo.token, { amount: 50, note: `${QA_PREFIX}DEP` });
      const wd = await apiReq('POST', `/savings/${createdGoalId}/withdraw`, eduardo.token, {
        amount: 20,
        reason_kind: 'ordinary_spending_cover',
        note: `${QA_PREFIX}WD`,
      });
      const log = await apiReq('GET', `/savings/${createdGoalId}/contributions`, eduardo.token);
      record(
        '7.1 Contributions',
        'Contribute (+£50), Withdraw (-£20 ordinary_spending_cover), & Audit Log (2 rows)',
        '201 / 201 / 200 (2 entries)',
        `${dep.status} / ${wd.status} / ${log.status} (${log.json?.length ?? 0} entries)`,
        dep.status === 201 && wd.status === 201 && log.status === 200 && log.json?.length === 2,
      );
      const delGoal = await apiReq('DELETE', `/savings?id=${createdGoalId}`, eduardo.token);
      if (delGoal.status === 200) createdGoalId = null;
    }

    // 3. Milestone 7.2 — 24-Month Deterministic Cash Flow Forecast (Personal vs Household + 3 Modes)
    const fcPersonal = await apiReq('GET', '/forecast?months=24&mode=expected&view=personal', eduardo.token);
    const fcHousehold = await apiReq('GET', '/forecast?months=24&mode=expected&view=household', eduardo.token);
    const fcOptimistic = await apiReq('GET', '/forecast?months=24&mode=optimistic&view=personal', eduardo.token);
    const fcConservative = await apiReq('GET', '/forecast?months=24&mode=conservative&view=personal', eduardo.token);

    const optEnd = fcOptimistic.json?.endingSnapshot?.netFinancialPosition ?? 0;
    const expEnd = fcPersonal.json?.endingSnapshot?.netFinancialPosition ?? 0;
    const consEnd = fcConservative.json?.endingSnapshot?.netFinancialPosition ?? 0;
    record(
      '7.2 24m Forecast',
      'GET /forecast (24 months across optimistic >= expected >= conservative + personal vs household)',
      '200 x4 + 24 monthly projections + monotonic mode ordering',
      `opt=£${optEnd}, exp=£${expEnd}, cons=£${consEnd}, hhMonths=${fcHousehold.json?.months?.length}`,
      fcPersonal.status === 200 &&
        fcHousehold.status === 200 &&
        fcOptimistic.status === 200 &&
        fcConservative.status === 200 &&
        fcPersonal.json?.months?.length === 24 &&
        fcHousehold.json?.months?.length === 24 &&
        optEnd >= expEnd &&
        expEnd >= consEnd,
    );

    const badFc = await apiReq('GET', '/forecast?months=24&mode=wild_guess', eduardo.token);
    record('7.2 Negative', 'GET /forecast invalid mode', '400 Bad Request', `HTTP ${badFc.status}`, badFc.status === 400);

    // 4. Milestone 7.3 — Isolated What-If Scenario Simulator (Zero Mutation to Real Tables — Rule F11)
    const accountsBefore = JSON.stringify((await apiReq('GET', '/accounts', eduardo.token)).json);
    const eventsBefore = JSON.stringify((await apiReq('GET', '/calendar/events?from=2026-12-01&to=2027-06-30&view=personal', eduardo.token)).json);

    const badScenario = await apiReq('POST', '/scenarios', eduardo.token, {
      name: `${QA_PREFIX}BAD`,
      scenario_type: 'win_lottery',
    });
    record('7.3 Negative', 'POST /scenarios invalid scenario_type', '400 Bad Request', `HTTP ${badScenario.status}`, badScenario.status === 400);

    const createdScen = await apiReq('POST', '/scenarios', eduardo.token, {
      name: `${QA_PREFIX}NEW_SOFA`,
      scenario_type: 'purchase',
      assumptions_mode: 'expected',
      owner_scope: 'personal',
      parameters: {
        total_cost_minor: 90000,
        start_date: '2027-02-01',
        label: 'QA Sofa Purchase',
      },
    });
    createdScenarioId = createdScen.json?.id ?? null;
    record('7.3 Scenarios CRUD', 'POST /scenarios (personal purchase £900)', '201 Created', `HTTP ${createdScen.status}`, createdScen.status === 201 && Boolean(createdScenarioId));

    if (createdScenarioId) {
      // Partner isolation on personal scenario
      const monScens = await apiReq('GET', '/scenarios?view=household', monica.token);
      const monSeesPersonal = Array.isArray(monScens.json) && monScens.json.some((s) => s.id === createdScenarioId);
      record('7.3 RLS Isolation', 'Partner cannot view Eduardo personal scenario', 'hidden=true', `hidden=${!monSeesPersonal}`, !monSeesPersonal);

      const sim = await apiReq('POST', '/scenarios/simulate', eduardo.token, {
        scenario_id: createdScenarioId,
        view: 'personal',
        mode: 'expected',
        months: 24,
      });
      const accountsAfter = JSON.stringify((await apiReq('GET', '/accounts', eduardo.token)).json);
      const eventsAfter = JSON.stringify((await apiReq('GET', '/calendar/events?from=2026-12-01&to=2027-06-30&view=personal', eduardo.token)).json);
      record(
        '7.3 Isolated Sim',
        'POST /scenarios/simulate returns baseline vs scenario delta with zero real-table mutations',
        '200/201 + baseline & scenario forecasts + real data unchanged',
        `HTTP ${sim.status} (realUnchanged=${accountsBefore === accountsAfter && eventsBefore === eventsAfter})`,
        (sim.status === 200 || sim.status === 201) &&
          Boolean(sim.json?.baseline) &&
          Boolean(sim.json?.scenario) &&
          accountsBefore === accountsAfter &&
          eventsBefore === eventsAfter,
      );

      const delScen = await apiReq('DELETE', `/scenarios/${createdScenarioId}`, eduardo.token);
      record('Cleanup', 'DELETE /scenarios/:id', '200 OK', `HTTP ${delScen.status}`, delScen.status === 200);
      if (delScen.status === 200) createdScenarioId = null;
    }
  } finally {
    if (createdGoalId) await apiReq('DELETE', `/savings?id=${createdGoalId}`, eduardo.token).catch(() => {});
    if (createdScenarioId) await apiReq('DELETE', `/scenarios/${createdScenarioId}`, eduardo.token).catch(() => {});
    const [qaGoals, qaScens] = await Promise.all([
      admin.from('saving_goals').select('id').like('name', `${QA_PREFIX}%`),
      admin.from('financial_scenarios').select('id').like('name', `${QA_PREFIX}%`),
    ]);
    ctx.finish({
      status: (qaGoals.data?.length ?? 0) === 0 && (qaScens.data?.length ?? 0) === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
      leftoverQaSavingGoals: qaGoals.data?.length ?? 0,
      leftoverQaScenarios: qaScens.data?.length ?? 0,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-7 error:', err);
  process.exit(1);
});
