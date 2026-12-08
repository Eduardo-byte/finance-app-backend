# Proof-of-Work Evidence — Phase 7 — Savings Resilience, 24-Month Deterministic Forecast & What-If Simulator

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 7.1–7.3
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:29:39.119Z`
- **Live Result:** **`14/14` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261203191500_savings_resilience_and_contributions.sql`
- `20261204131500_financial_scenarios.sql`

### Domain Unit Test Suites
- `test/unit/savings-resilience.spec.ts`
- `test/unit/forecast.service.spec.ts`
- `test/unit/scenarios.service.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `public.saving_goal_contributions`, `public.financial_scenarios` | **0 rows (RLS enforced)** |
| Partner (Monica) | Cannot view Eduardo `owner_scope = personal` What-If scenario | **Verified live (`hidden=true`)** |
| Isolated Simulation (`Rule F11`) | `POST /scenarios/simulate` computes full 24-month baseline vs scenario delta with **zero mutations** to live `accounts` or `planned_events` | **Verified live (`realUnchanged=true`)** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-7-live-verification.mjs`](./run-phase-7-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-7-live-verification-output.json`](./phase-7-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 7.x Security | Unauthenticated GET /savings/resilience | `401` | `HTTP 401` | **PASS** |
| 2 | 7.x Security | Unauthenticated GET /forecast | `401` | `HTTP 401` | **PASS** |
| 3 | 7.x Security | Unauthenticated GET /scenarios | `401` | `HTTP 401` | **PASS** |
| 4 | 7.x DB RLS Anon | anon SELECT public.saving_goal_contributions | `0 rows` | `0 rows` | **PASS** |
| 5 | 7.x DB RLS Anon | anon SELECT public.financial_scenarios | `0 rows` | `0 rows` | **PASS** |
| 6 | 7.1 Resilience | GET /savings/resilience (personal & household) | `200/200 + emergencyFundCoverageMonths + 3 buckets` | `HTTP 200/200` — personalEF=6.01mo, householdEF=9.44mo | **PASS** |
| 7 | 7.1 Contributions | Contribute (+£50), Withdraw (-£20 ordinary_spending_cover), & Audit Log (2 rows) | `201 / 201 / 200 (2 entries)` | `201 / 201 / 200 (2 entries)` | **PASS** |
| 8 | 7.2 24m Forecast | GET /forecast (24 months across optimistic >= expected >= conservative + personal vs household) | `200 x4 + 24 monthly projections + monotonic mode ordering` | `opt=£56515.36, exp=£54248.36, cons=£50847.86, hhMonths=24` | **PASS** |
| 9 | 7.2 Negative | GET /forecast invalid mode | `400 Bad Request` | `HTTP 400` | **PASS** |
| 10 | 7.3 Negative | POST /scenarios invalid scenario_type | `400 Bad Request` | `HTTP 400` | **PASS** |
| 11 | 7.3 Scenarios CRUD | POST /scenarios (personal purchase £900) | `201 Created` | `HTTP 201` | **PASS** |
| 12 | 7.3 RLS Isolation | Partner cannot view Eduardo personal scenario | `hidden=true` | `hidden=true` | **PASS** |
| 13 | 7.3 Isolated Sim | POST /scenarios/simulate returns baseline vs scenario delta with zero real-table mutations | `200/201 + baseline & scenario forecasts + real data unchanged` | `HTTP 201 (realUnchanged=true)` | **PASS** |
| 14 | Cleanup | DELETE /scenarios/:id | `200 OK` | `HTTP 200` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; verified live 24-month monotonic ordering (`optimistic £56,515.36 >= expected £54,248.36 >= conservative £50,847.86`), Personal (`6.01 mo`) vs Household (`9.44 mo`) Emergency Fund coverage, and Aug 2027 `+£127.23` vs `+£227.23` unit acceptance checks.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaSavingGoals": 0,
  "leftoverQaScenarios": 0
}
```
