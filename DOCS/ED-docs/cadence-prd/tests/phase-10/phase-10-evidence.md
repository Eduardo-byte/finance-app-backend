# Proof-of-Work Evidence — Phase 10 (Part C) — Dashboard Cockpit v2, Settings, Accounts/Categories, Budgets/Holiday & Savings Resilience

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 10.1–10.5
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:08:26.564Z`
- **Live Result:** **`38/38` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261208140000_category_classification_defaults.sql (created in repo; ready to apply in Supabase Cloud SQL Editor)`

### Domain Unit Test Suites
- `test/unit/dto-mappers-batch1.spec.ts`
- `test/unit/dashboard-summary.service.spec.ts`
- `test/unit/alerts.service.spec.ts`
- `test/unit/settlements.service.spec.ts`
- `test/unit/household.service.spec.ts`
- `test/unit/accounts.service.spec.ts`
- `test/unit/categories.service.spec.ts`
- `test/unit/budgets.service.spec.ts`
- `test/unit/temporary-budgets.service.spec.ts`
- `test/unit/savings-resilience.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `accounts`, `categories`, `budgets`, `saving_goals` | **0 rows (RLS enforced via untouched `pureAnon` client)** |
| Partner (Monica) Anti-BOLA | Cannot view or delete Eduardo private personal account (`hidden=true, preserved=true`) and cannot delete Eduardo category (`preserved=true`) | **Verified live** |
| Couples Private Scope Shield | Eduardo sees `Secret Anniversary Gift` only; Monica cannot see it; Eduardo cannot see `Secret Birthday Surprise` | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-10-live-verification.mjs`](./run-phase-10-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-10-live-verification-output.json`](./phase-10-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | Security 401 | Unauthenticated GET /dashboard/summary | `401` | `401` | **PASS** |
| 2 | Security 401 | Unauthenticated GET /alerts | `401` | `401` | **PASS** |
| 3 | Security 401 | Unauthenticated GET /household | `401` | `401` | **PASS** |
| 4 | Security 401 | Unauthenticated GET /savings/resilience | `401` | `401` | **PASS** |
| 5 | DB RLS Anon | anon SELECT public.accounts | `0 rows` | `0 rows` | **PASS** |
| 6 | DB RLS Anon | anon SELECT public.categories | `0 rows` | `0 rows` | **PASS** |
| 7 | DB RLS Anon | anon SELECT public.budgets | `0 rows` | `0 rows` | **PASS** |
| 8 | DB RLS Anon | anon SELECT public.saving_goals | `0 rows` | `0 rows` | **PASS** |
| 9 | 10.1 Dashboard | GET /dashboard/summary?view=personal | `200 + 5 Safe-to-Spend metrics + breakdown` | `HTTP 200` — safeToSpendToday=£3204.27, breakdown=11, EF=6.01mo | **PASS** |
| 10 | 10.1 Dashboard | GET /dashboard/summary?view=household | `200 + Household view & PartnerDebt` | `HTTP 200` — householdSafeToSpend=£4118.27, partnerDebt=£50 | **PASS** |
| 11 | 10.1 Negative | GET /dashboard/summary?view=invalid | `400 Bad Request` | `HTTP 400` | **PASS** |
| 12 | 10.1 Alerts | GET /alerts?view=personal | `200 + active alerts list` | `HTTP 200` — active=8 | **PASS** |
| 13 | 10.1 Negative | GET /alerts?view=wrong | `400 Bad Request` | `HTTP 400` | **PASS** |
| 14 | 10.1 Household | GET /household & GET /household/joint-topup | `200 + linked partner Monica + joint account` | `HTTP 200 / 200` — jointBalance=£1345 | **PASS** |
| 15 | 10.1 Negative | POST /settlements with amount=0 | `400 Bad Request` | `HTTP 400` | **PASS** |
| 16 | 10.1 Settlements | POST /settlements (£1.00 ledger-only QA round-trip) | `201 Created` | `HTTP 201` — id=b0551c02-dff4-4589-8342-4355a83a5a90 | **PASS** |
| 17 | 10.1 Settlements | DELETE /settlements (cleanup) | `200 OK` | `HTTP 200` | **PASS** |
| 18 | 10.2 Settings | GET & PUT /user/profile (payday cycle idempotent round-trip) | `200 OK` | `HTTP 200 / 200` — payday=25, shift=previous_working_day, cycle=payday | **PASS** |
| 19 | 10.2 Negative | PUT /user/profile with payday_day=99 | `400 Bad Request` | `HTTP 400` | **PASS** |
| 20 | 10.2 Alert Prefs | GET & PUT /alerts/preferences (idempotent round-trip) | `200 OK` | `HTTP 200 / 200` — promoDays=[90,60,30,7] | **PASS** |
| 21 | 10.2 Negative | PUT /alerts/preferences with empty promo_expiry_notice_days=[] | `400 Bad Request` | `HTTP 400` | **PASS** |
| 22 | 10.3 Negative | POST /accounts with invalid account_purpose | `400 Bad Request` | `HTTP 400` | **PASS** |
| 23 | 10.3 Accounts | POST /accounts (UK institution + purpose + ring-fenced) | `201 Created` | `HTTP 201` — id=b385f088-7976-4465-9f11-02f02547e8b7, institution=monzo | **PASS** |
| 24 | 10.3 RLS Anti-BOLA | Partner cannot view or delete private non-joint account | `hidden=true, preserved=true` | `hidden=true, preserved=true` | **PASS** |
| 25 | 10.3 Accounts | DELETE /accounts (owner cleanup) | `200 OK` | `HTTP 200` | **PASS** |
| 26 | 10.3 Negative | POST /categories invalid type & invalid default_expense_kind | `400 / 400` | `HTTP 400 / 400` | **PASS** |
| 27 | 10.3 Categories | POST /categories (create + partner read visibility + anti-delete) | `201 Created` | `HTTP 201` — defaultsMigrationApplied=false | **PASS** |
| 28 | 10.3 RLS Anti-BOLA | Partner cannot delete Eduardo category | `preserved=true` | `preserved=true` | **PASS** |
| 29 | 10.3 Categories | DELETE /categories (owner cleanup) | `200 OK` | `HTTP 200` | **PASS** |
| 30 | 10.4 Budgets | GET /budgets?month=12&year=2026 vs month=11&year=2026 | `Strict month isolation` | `Dec=5, Nov=5` | **PASS** |
| 31 | 10.4 Negative 409 | POST /budgets duplicate category in Dec 2026 | `409 Conflict` | `HTTP 409` — You already have a budget for this category in that month. Edit the existing budget instead. | **PASS** |
| 32 | 10.4 Holiday Planner | GET /temporary-budgets & /:id/affordability | `200 + standardBudgetsModified=false` | `HTTP 200 / 200` — plan="December Festive & Family Break", safeHoliday=£1628 | **PASS** |
| 33 | 10.5 Resilience | GET /savings/resilience (personal & household + 3-bucket identity) | `200 + protected+allocated+unallocated===total` | `HTTP 200 / 200` — personalEF=6.01mo, householdEF=9.44mo | **PASS** |
| 34 | 10.5 Negative | GET /savings/resilience?view=invalid | `400 Bad Request` | `HTTP 400` | **PASS** |
| 35 | 10.5 Savings CRUD | POST /savings (QA goal create) | `201 Created` | `HTTP 201` | **PASS** |
| 36 | 10.5 Transfers | POST contribute (+£25) -> bad reason (400) -> withdraw (-£25) -> GET history | `201 / 400 / 201 / 200 (2 entries)` | `201 / 400 / 201 / 200 (2 entries)` | **PASS** |
| 37 | 10.5 Savings CRUD | DELETE /savings (owner cleanup) | `200 OK` | `HTTP 200` | **PASS** |
| 38 | RLS Privacy Shield | Private scope isolation between Eduardo and Monica | `eduSeesOwn=true, monSeesEdu=false, eduSeesMon=false` | `eduSeesOwn=true, monSeesEdu=false, eduSeesMon=false` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

1) First run of `run-phase-10-live-verification.mjs` surfaced a harness bug where `anon.auth.verifyOtp()` signed Monica into the same client instance used for `anon SELECT` checks; fixed by separating `authClient` from an untouched `pureAnon` client (`38/38 PASS`). 2) Live probe detected `defaultsMigrationApplied=false` on Supabase Cloud for `20261208140000_category_classification_defaults.sql` (noted as a non-blocking Cloud SQL Editor step for Eduardo).

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaAccounts": 0,
  "leftoverQaCategories": 0,
  "leftoverQaSavingGoals": 0,
  "leftoverQaSettlements": 0
}
```
