# Proof-of-Work Evidence — Phase 6 — Debt & Credit Management + 0% Balance Transfer Simulator

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 6.1–6.3
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:29:34.739Z`
- **Live Result:** **`13/13` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261202143000_debts_and_debt_payments.sql`

### Domain Unit Test Suites
- `test/unit/debts-schema-migration.spec.ts`
- `test/unit/debts.service.spec.ts`
- `test/unit/debts-and-transfer.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `public.debts`, `public.debt_payments` | **0 rows (RLS enforced)** |
| Partner (Monica) | Cannot view or delete Eduardo `owner_scope = personal` debt (Anti-BOLA) | **Verified live (`hidden=true, preserved=true`)** |
| Honest Modeling (`Rule F10`) | Balance Transfer simulator calculates exact `£60.00` (3% of `£2,000`) fee, sets `mutatedRealData=false`, and returns 4 explicit `unconfirmedAssumptions[]` | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-6-live-verification.mjs`](./run-phase-6-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-6-live-verification-output.json`](./phase-6-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 6.x Security | Unauthenticated GET /debts | `401` | `HTTP 401` | **PASS** |
| 2 | 6.x Security | Unauthenticated GET /debts/summary | `401` | `HTTP 401` | **PASS** |
| 3 | 6.1 DB RLS Anon | anon SELECT public.debts | `0 rows` | `0 rows` | **PASS** |
| 4 | 6.1 DB RLS Anon | anon SELECT public.debt_payments | `0 rows` | `0 rows` | **PASS** |
| 5 | 6.2 Debt Summary | GET /debts/summary?view=personal & household | `200/200 + outstanding liabilities & promo deadlines` | `HTTP 200/200` — personalDebt=£3558, householdDebt=£3558, promoDeadlines=0 | **PASS** |
| 6 | 6.2 Negative | GET /debts/summary?view=invalid | `400 Bad Request` | `HTTP 400` | **PASS** |
| 7 | 6.2 Negative | POST /debts invalid debt_type | `400 Bad Request` | `HTTP 400` | **PASS** |
| 8 | 6.2 Debts CRUD | POST /debts (0% promo credit card with required promo payoff computation) | `201 Created + promo payoff > min payment` | `HTTP 201` — id=4cf56171-2860-48eb-b05e-b75ef580b3f7, requiredBeforePromo=£computed | **PASS** |
| 9 | 6.1 RLS Anti-BOLA | Partner cannot view or delete Eduardo personal-scope debt | `hidden=true, preserved=true (200)` | `hidden=true, preserved=true` | **PASS** |
| 10 | 6.2 Debt Payment | POST /debts/:id/payments (£200 overpayment reduces £1,000 -> £800) | `201 + balance=£800.00` | `HTTP 201 + balance=£800.00` | **PASS** |
| 11 | 6.2 Mark Paid Off | POST /debts/:id/mark-paid transitions to paid_off with £0 balance & retained history | `200/201 + status=paid_off, balance=£0` | `HTTP 201 (status=paid_off, balance=£0)` | **PASS** |
| 12 | Cleanup | DELETE /debts/:id | `200 OK` | `HTTP 200` | **PASS** |
| 13 | 6.3 BT Simulator | POST /debts/simulate-balance-transfer (£2,000 @ 3% fee -> £60 fee + unconfirmed approval warning) | `200/201 + fee=6000p + mutatedRealData=false + unconfirmedAssumptions[]` | `HTTP 201 (fee=6000p, mutatedRealData=false, assumptions=4)` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; live overpayment reduced balance `£1,000 -> £800` accurately and `mark-paid` transitioned status cleanly to `paid_off` with `£0` balance and retained history.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaDebts": 0
}
```
