# Proof-of-Work Evidence — Phase 5 — Financial Calendar & Planned Events Reconciliation Engine

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 5.1–5.3
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:27:48.359Z`
- **Live Result:** **`13/13` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261202114500_planned_events_and_recurring_sharing.sql`

### Domain Unit Test Suites
- `test/unit/calendar-materialization.spec.ts`
- `test/unit/calendar-events.spec.ts`
- `test/unit/calendar.service.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `public.planned_events` | **0 rows (RLS enforced)** |
| Partner (Monica) | Cannot view Eduardo `scope = private` planned event even in `view=household` | **Verified live (`hidden=true`)** |
| Reconciliation Integrity | Creating planned event leaves account balance unchanged (`£3,876.20`); reconciling creates 1-to-1 linked transaction & marks event `paid` | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-5-live-verification.mjs`](./run-phase-5-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-5-live-verification-output.json`](./phase-5-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 5.x Security | Unauthenticated GET /calendar/events | `401` | `HTTP 401` | **PASS** |
| 2 | 5.x Security | Unauthenticated GET /calendar/projection | `401` | `HTTP 401` | **PASS** |
| 3 | 5.1 DB RLS Anon | anon SELECT public.planned_events | `0 rows` | `0 rows` | **PASS** |
| 4 | 5.1 Calendar Events | GET /calendar/events (Dec 2026 materialized recurring + income + debt) | `200 + events array` | `HTTP 200 (11 events)` | **PASS** |
| 5 | 5.2 Negative | POST /calendar/events invalid event_type | `400 Bad Request` | `HTTP 400` | **PASS** |
| 6 | 5.2 Planned Event | POST /calendar/events creates planned event without altering live account balance | `201 + balance unchanged (£3876.20)` | `HTTP 201 + £3876.20` | **PASS** |
| 7 | 5.1 RLS Privacy | Partner cannot view Eduardo scope=private planned event | `hidden=true` | `hidden=true` | **PASS** |
| 8 | 5.2 Reconcile | POST /calendar/events/:id/reconcile marks event paid & links transaction 1-to-1 | `200/201 + status=paid + reconciled_transaction_id` | `HTTP 201 (status=paid, txId=linked)` | **PASS** |
| 9 | 5.3 Daily Projection | GET /calendar/projection (Dec 2026 personal & household — 31 daily points + buffer flags) | `200/200 + 31 days with projectedBalance, belowBuffer, isNegative` | `HTTP 200/200 (31 days)` — opening=£4545.7, lowest=£3896.47 | **PASS** |
| 10 | 5.3 Negative | GET /calendar/projection inverted date range | `400 Bad Request` | `HTTP 400` | **PASS** |
| 11 | Cleanup | DELETE /calendar/events/:id | `200 OK` | `HTTP 200` | **PASS** |
| 12 | Cleanup | DELETE reconciled QA transaction | `200 OK` | `HTTP 200` | **PASS** |
| 13 | Balance Invariant | Account balance restored identically after reconcile cleanup | `£3876.20` | `£3876.20` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; verified 31-day Dec 2026 projection (`opening=£4,545.70`, `lowest=£3,896.47`), inverted date range `400`, and exact balance invariance after cleanup.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaPlannedEvents": 0,
  "leftoverQaTransactions": 0
}
```
