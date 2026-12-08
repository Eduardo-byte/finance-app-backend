# Proof-of-Work Evidence — Phase 4 — Payday-Cycle Engine, Income Sources, Safe-to-Spend v2 & Holiday Budget Overrides

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 4.1–4.3
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:30:13.996Z`
- **Live Result:** **`16/16` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261201143500_income_sources_and_payday_cycle_preferences.sql`
- `20261201163500_shared_budgets_and_temporary_budget_plans.sql`

### Domain Unit Test Suites
- `test/unit/payday-cycle.util.spec.ts`
- `test/unit/income-sources.service.spec.ts`
- `test/unit/temporary-budgets.service.spec.ts`
- `test/unit/safe-to-spend-acceptance.spec.ts`
- `test/unit/dashboard-summary.service.spec.ts`
- `test/unit/budgets.service.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `income_sources`, `temporary_budget_plans`, `temporary_budget_items` | **0 rows (RLS enforced)** |
| Partner (Monica) | Cannot view Eduardo `is_household_visible = false` private income source | **Verified live (`hidden=true`)** |
| PRD Section 19 Live Check | Temporary Holiday Override returns exact `£1,213.27` before savings & `£613.27` safe holiday budget with `standardBudgetsModified=false` | **Verified live to exact penny** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-4-live-verification.mjs`](./run-phase-4-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-4-live-verification-output.json`](./phase-4-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 4.x Security | Unauthenticated GET /income-sources | `401` | `HTTP 401` | **PASS** |
| 2 | 4.x Security | Unauthenticated GET /temporary-budgets | `401` | `HTTP 401` | **PASS** |
| 3 | 4.x Security | Unauthenticated GET /dashboard/summary | `401` | `HTTP 401` | **PASS** |
| 4 | 4.x DB RLS Anon | anon SELECT public.income_sources | `0 rows` | `0 rows` | **PASS** |
| 5 | 4.x DB RLS Anon | anon SELECT public.temporary_budget_plans | `0 rows` | `0 rows` | **PASS** |
| 6 | 4.x DB RLS Anon | anon SELECT public.temporary_budget_items | `0 rows` | `0 rows` | **PASS** |
| 7 | 4.1 Payday Cycle | GET /income-sources/cycle?mode=payday returns UTC cycle bounds | `200 + cycleStartDate & cycleEndDate` | `HTTP 200` — 2026-11-25 -> 2026-12-24 | **PASS** |
| 8 | 4.1 Negative | POST /income-sources negative amount | `400 Bad Request` | `HTTP 400` | **PASS** |
| 9 | 4.1 Income CRUD | POST /income-sources (private personal income source) | `201 Created` | `HTTP 201` — id=c0475380-7280-4fd1-a0ee-53fbff808933 | **PASS** |
| 10 | 4.1 RLS Isolation | Partner cannot view Eduardo non-household-visible income source | `hidden=true` | `hidden=true` | **PASS** |
| 11 | 4.1 Income CRUD | PUT /income-sources updates expected_amount to £500 | `200 OK` | `HTTP 200` | **PASS** |
| 12 | 4.1 Income CRUD | DELETE /income-sources cleanup | `200 OK` | `HTTP 200` | **PASS** |
| 13 | 4.2 Holiday Override | POST /temporary-budgets (PRD Section 19 exact holiday scenario) | `201 Created` | `HTTP 201` | **PASS** |
| 14 | 4.2 Section 19 Math | GET /temporary-budgets/:id/affordability matches exact PRD £1,213.27 & £613.27 + standard budgets untouched | `availableBeforeSavings=£1213.27, availableHolidayBudget=£613.27, untouched=true` | `beforeSavings=£1213.27, holiday=£613.27, untouched=true` | **PASS** |
| 15 | 4.2 Holiday Override | DELETE /temporary-budgets cleanup | `200 OK` | `HTTP 200` | **PASS** |
| 16 | 4.3 Safe-to-Spend v2 | Dual cycle (payday vs calendar) & Personal vs Household isolation + zero budgetHealth | `200/200/200 + distinct personal vs household + breakdown present` | `personal=£3204.27, calendar=£3204.27, household=£4118.27` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; live affordability check matched PRD Section 19 exact-penny outputs (`£1,213.27` & `£613.27`) without touching standard budgets.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaIncomeSources": 0,
  "leftoverQaTemporaryBudgets": 0
}
```
