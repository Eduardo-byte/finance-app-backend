# Proof-of-Work Evidence — Phase 9 — Financial Analytics v2 & Calm Configurable Financial Alerts

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 9.1–9.2
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:29:42.913Z`
- **Live Result:** **`13/13` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261207134500_financial_alerts_and_preferences.sql`

### Domain Unit Test Suites
- `test/unit/analytics-v2.spec.ts`
- `test/unit/alerts.service.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `public.financial_alerts`, `public.alert_preferences` | **0 rows (RLS enforced)** |
| Primary vs Partner Isolation | Eduardo personal alerts (`8 active`) vs Monica personal alerts (`2 active`) independently evaluated per user | **Verified live** |
| Factual Non-Judgmental Standard (`Rule F13`) | `GET /analytics` returns Fixed vs Variable, Essential vs Discretionary, Top Merchants, Net Cash Flow, Net Position, and factual `insights[]` with `budgetHealth === undefined` | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-9-live-verification.mjs`](./run-phase-9-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-9-live-verification-output.json`](./phase-9-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 9.x Security | Unauthenticated GET /analytics | `401` | `HTTP 401` | **PASS** |
| 2 | 9.x Security | Unauthenticated GET /alerts | `401` | `HTTP 401` | **PASS** |
| 3 | 9.x Security | Unauthenticated GET /alerts/preferences | `401` | `HTTP 401` | **PASS** |
| 4 | 9.2 DB RLS Anon | anon SELECT public.financial_alerts | `0 rows` | `0 rows` | **PASS** |
| 5 | 9.2 DB RLS Anon | anon SELECT public.alert_preferences | `0 rows` | `0 rows` | **PASS** |
| 6 | 9.1 Analytics v2 | GET /analytics?filter=my_share (Fixed/Var, Essential/Disc, Merchants, Factual Insights, no health score) | `200 + v2 breakdown & zero budgetHealth` | `HTTP 200` — totalExpense=£335.3, merchants=7, insights=2 | **PASS** |
| 7 | 9.1 Analytics v2 | GET /analytics?filter=household (Fixed/Var, Essential/Disc, Merchants, Factual Insights, no health score) | `200 + v2 breakdown & zero budgetHealth` | `HTTP 200` — totalExpense=£483, merchants=4, insights=2 | **PASS** |
| 8 | 9.1 Analytics v2 | GET /analytics?filter=combined (Fixed/Var, Essential/Disc, Merchants, Factual Insights, no health score) | `200 + v2 breakdown & zero budgetHealth` | `HTTP 200` — totalExpense=£576.8, merchants=7, insights=2 | **PASS** |
| 9 | 9.1 Payday Cycle | GET /analytics?cycle_mode=payday | `200 OK` | `HTTP 200` | **PASS** |
| 10 | 9.1 Negative | GET /analytics?filter=invalid_scope | `400 Bad Request` | `HTTP 400` | **PASS** |
| 11 | 9.2 Calm Alerts | GET /alerts (Eduardo personal & household + Monica personal) | `200 / 200 / 200 + deduped active alerts` | `HTTP 200/200/200` — eduPersonal=8, eduHousehold=8, monPersonal=2 | **PASS** |
| 12 | 9.2 Alert Prefs | PUT /alerts/preferences update ([90,60,30,14,7]) & exact restore | `200 / 200 + restored original values` | `HTTP 200 / 200` | **PASS** |
| 13 | 9.2 Negative | PUT /alerts/preferences empty promo_expiry_notice_days | `400 Bad Request` | `HTTP 400` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; preferences update (`[90, 60, 30, 14, 7]`) and exact restore succeeded cleanly.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "preferencesRestored": true,
  "leftoverQaAlerts": 0
}
```
