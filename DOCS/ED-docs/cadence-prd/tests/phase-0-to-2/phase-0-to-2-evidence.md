# Proof-of-Work Evidence — Part A — Phases 0–2: Foundation, Security Hardening, Keep-Alive, Couples RLS & Atomic Splits

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 0.1–0.6, 1.1–1.3, 2.1–2.3
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:29:19.226Z`
- **Live Result:** **`22/22` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20260531223613_initial_schema.sql through 20260731200000_add_dynamic_account_types.sql (22 base migrations)`
- `20261130164739_couples_rls_and_household_signup_fixes.sql`
- `20261130171406_refund_trigger_and_atomic_allocations_rpc.sql`

### Domain Unit Test Suites
- `test/unit/request-logger.middleware.spec.ts`
- `test/unit/supabase-env.spec.ts`
- `test/unit/health.service.spec.ts`
- `test/unit/couples-rls-migration.spec.ts`
- `test/unit/household.service.spec.ts`
- `test/unit/transactions-splits.spec.ts`
- `test/unit/transactions.service.spec.ts`
- `test/unit/financial-calculations.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `profiles`, `households`, `transactions`, `transaction_allocations` | **0 rows (RLS enforced)** |
| Primary (Eduardo) | Own `scope=private` (`Secret Anniversary Gift`), shared household rows, partner `scope=private` hidden | **Verified live** |
| Partner (Monica) | Own `scope=private` (`Secret Birthday Surprise`), shared household rows, Eduardo `scope=private` hidden | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-0-to-2-live-verification.mjs`](./run-phase-0-to-2-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-0-to-2-live-verification-output.json`](./phase-0-to-2-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 1.2 Health | GET /health (public liveness + 6h DB heartbeat) | `200 + status=ok` | `HTTP 200` — dbStatus=n/a | **PASS** |
| 2 | 1.2 Health | GET /health/db (live Supabase PostgreSQL 17 ping) | `200 + status=ok` | `HTTP 200` — latencyMs=n/a | **PASS** |
| 3 | 1.1 Security | Unauthenticated GET /accounts | `401` | `HTTP 401` | **PASS** |
| 4 | 1.1 Security | Unauthenticated GET /transactions | `401` | `HTTP 401` | **PASS** |
| 5 | 1.1 Security | Unauthenticated GET /household | `401` | `HTTP 401` | **PASS** |
| 6 | 1.1 Security | Unauthenticated GET /analytics | `401` | `HTTP 401` | **PASS** |
| 7 | 1.1 Security | Removed dead GET /all route returns 404 | `404` | `HTTP 404` | **PASS** |
| 8 | 2.1 DB RLS Anon | anon SELECT public.profiles | `0 rows` | `0 rows` | **PASS** |
| 9 | 2.1 DB RLS Anon | anon SELECT public.households | `0 rows` | `0 rows` | **PASS** |
| 10 | 2.1 DB RLS Anon | anon SELECT public.transactions | `0 rows` | `0 rows` | **PASS** |
| 11 | 2.1 DB RLS Anon | anon SELECT public.transaction_allocations | `0 rows` | `0 rows` | **PASS** |
| 12 | 2.2 Household | Eduardo & Monica share identical canonical household ID | `200 + matching householdId` | `HTTP 200/200` — householdId=554fc2dc-3b4f-4a50-abb6-f5b290d83ac8 | **PASS** |
| 13 | 2.1 Couples RLS | Strict scope=private invisibility (Eduardo <-> Monica) | `both see own, neither sees partner private` | `eduOwn=true, monSeesEdu=false, monOwn=true, eduSeesMon=false` | **PASS** |
| 14 | 2.3 Atomic Splits | POST /transactions £10.01 equal_split -> deterministic 501p / 500p | `201 + 501p Eduardo / 500p Monica (sum 1001p)` | `HTTP 201 (501p / 500p)` — txId=34e2c222-281b-4bd2-a6af-4402ae2770bd | **PASS** |
| 15 | 2.3 Refund Trigger | POST /transactions type=refund £10.01 restores exact account balance | `201 + balance=£3876.20` | `HTTP 201 + balance=£3876.20` | **PASS** |
| 16 | 2.3 Negative | POST /transactions invalid type | `400 Bad Request` | `HTTP 400` | **PASS** |
| 17 | 0.5 Analytics | GET /analytics?filter=my_share | `200 OK` | `HTTP 200` — totalExpense=£330.3 | **PASS** |
| 18 | 0.5 Analytics | GET /analytics?filter=household | `200 OK` | `HTTP 200` — totalExpense=£493.01 | **PASS** |
| 19 | 0.5 Analytics | GET /analytics?filter=combined | `200 OK` | `HTTP 200` — totalExpense=£576.8 | **PASS** |
| 20 | Cleanup | DELETE /transactions?id=34e2c222... | `200 OK` | `HTTP 200` | **PASS** |
| 21 | Cleanup | DELETE /transactions?id=00251191... | `200 OK` | `HTTP 200` | **PASS** |
| 22 | Balance Invariant | Eduardo personal account balance unchanged after QA cleanup | `£3876.20` | `£3876.20` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; verified live odd-penny split (`£10.01 -> 501p Eduardo / 500p Monica`) and `type=refund` balance restoration (`£3,876.20` exact before/after).

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaTransactions": 0
}
```
