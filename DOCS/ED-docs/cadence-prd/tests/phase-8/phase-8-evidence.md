# Proof-of-Work Evidence — Phase 8 — UK Bank Statement Import & Reconciliation (HSBC, Chase, Revolut)

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 8.1–8.3
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:27:56.090Z`
- **Live Result:** **`13/13` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261204145500_statement_imports_schema.sql`

### Domain Unit Test Suites
- `test/unit/statement-parsers.spec.ts`
- `test/unit/statement-classifier.spec.ts`
- `test/unit/statement-imports.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `public.statement_imports`, `public.statement_import_rows` | **0 rows (RLS enforced)** |
| Partner (Monica) | Blocked (`HTTP 404`) from reading Eduardo private account statement import via `can_access_statement_import()` RLS helper | **Verified live** |
| Local-First Privacy (`Rule F12`) | 100% local Node CSV/PDF parsing (`externalAiCallsMade: 0`), unique fingerprints for identical same-day coffees, `0p` opening/closing balance reconciliation across Chase & Revolut, idempotent `file_hash` re-upload guard | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-8-live-verification.mjs`](./run-phase-8-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-8-live-verification-output.json`](./phase-8-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 8.x Security | Unauthenticated GET /imports | `401` | `HTTP 401` | **PASS** |
| 2 | 8.1 DB RLS Anon | anon SELECT public.statement_imports | `0 rows` | `0 rows` | **PASS** |
| 3 | 8.1 DB RLS Anon | anon SELECT public.statement_import_rows | `0 rows` | `0 rows` | **PASS** |
| 4 | 8.1 Negative | POST /imports/parse invalid institution | `400 Bad Request` | `HTTP 400` | **PASS** |
| 5 | 8.1 HSBC UK CSV | POST /imports/parse (HSBC headerless CSV + same-day coffee fingerprints + salary) | `201 + 3 rows with unique fingerprints` | `HTTP 201 (rows=3)` | **PASS** |
| 6 | 8.1 Idempotency | Re-uploading identical HSBC file_hash enforces idempotency (409 or idempotent reuse) | `409 or idempotent reuse of existing import` | `HTTP 201` | **PASS** |
| 7 | 8.1 Chase UK CSV | POST /imports/parse (Chase UK skips Declined row & reconciles balance diff = 0p) | `201 + 3 rows + reconciled_balance_diff_minor=0` | `HTTP 201 (rows=3, diff=0p)` | **PASS** |
| 8 | 8.1 Revolut UK CSV | POST /imports/parse (Revolut UK accounts for FX fee, skips REVERTED, diff = 0p) | `201 + 3 rows + reconciled_balance_diff_minor=0` | `HTTP 201 (rows=3, diff=0p)` | **PASS** |
| 9 | 8.3 Review & RLS | PATCH /imports/:id/rows/:rowId updates merchant + Partner blocked from private account import | `200 / 200 / 404 (partner blocked)` | `HTTP 200 / 200 / 404` | **PASS** |
| 10 | Cleanup | DELETE /imports/2a83eac8... | `200 OK` | `HTTP 200` | **PASS** |
| 11 | Cleanup | DELETE /imports/efdcf6d2... | `200 OK` | `HTTP 200` | **PASS** |
| 12 | Cleanup | DELETE /imports/f9b4095c... | `200 OK` | `HTTP 200` | **PASS** |
| 13 | Cleanup | DELETE QA import sandbox account | `200 OK` | `HTTP 200` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; all 3 UK bank parsers (HSBC UK, Chase UK, Revolut UK) reconciled to `0p` balance difference live on the first run.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaStatementImports": 0,
  "leftoverQaAccounts": 0,
  "externalAiCallsMade": 0
}
```
