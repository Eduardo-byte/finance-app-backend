# Proof-of-Work Evidence — Phase 3 — Transfers, Settlements, Responsibility Modes & Account Classification

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 3.1–3.3
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:29:27.106Z`
- **Live Result:** **`9/9` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261201114500_transfers_settlements_account_purposes_responsibility.sql`

### Domain Unit Test Suites
- `test/unit/transfers-schema-migration.spec.ts`
- `test/unit/settlements.service.spec.ts`
- `test/unit/transfers-and-joint-topup.spec.ts`
- `test/unit/accounts.service.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| anon | `public.settlements` | **0 rows (RLS enforced)** |
| Primary (Eduardo) | Creates private spending & emergency_fund accounts, internal transfers, settlements, and views `/household/joint-topup` | **Verified live** |
| Rule F3 / F5 Invariant | `agreed_responsibility` adds `£0.00` debt; `reimbursable_split` adds exact `+£10.00` zeroed by `£10` settlement; `type=transfer` adds `£0.00` analytics spend | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-3-live-verification.mjs`](./run-phase-3-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-3-live-verification-output.json`](./phase-3-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 3.2 Security | Unauthenticated GET /settlements | `401` | `HTTP 401` | **PASS** |
| 2 | 3.2 DB RLS Anon | anon SELECT public.settlements | `0 rows` | `0 rows` | **PASS** |
| 3 | 3.1 Account Purposes | Create spending (overdraft £500) + emergency_fund ring-fenced accounts | `201 / 201` | `HTTP 201 / 201` | **PASS** |
| 4 | 3.1 & 3.3 Transfer | POST /transactions type=transfer (£40 A->B) shifts balances with £0 analytics spend delta | `201 + A=£160, B=£140, analyticsSpentDelta=£0` | `HTTP 201 (A=£160, B=£140, delta=£0.00)` | **PASS** |
| 5 | 3.1 Negative | POST /transactions self-transfer rejected | `400 Bad Request` | `HTTP 400` | **PASS** |
| 6 | 3.2 Rule F3 Guard | agreed_responsibility £100 equal_split adds £0.00 to Couple Ledger debt | `netOwedToMe unchanged (£50.00)` | `£50.00` | **PASS** |
| 7 | 3.2 Reimbursable | reimbursable_split £20 equal_split increases netOwedToMe by +£10.00 | `+£10.00` | `+£10.00` | **PASS** |
| 8 | 3.2 Settlements | POST /settlements (£10 Monica->Eduardo) zeroes the +£10 debt back to baseline | `201 + netOwedToMe=£50.00` | `HTTP 201 + £50.00` | **PASS** |
| 9 | 3.3 Joint Top-Up | GET /household/joint-topup returns live joint accounts & contributions | `200 + jointAccounts>=1` | `HTTP 200 (1 accounts)` — totalJointBalance=£1345 | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; verified live DB trigger debit/credit balance symmetry on internal transfer (`£200->£160`, `£100->£140`) with `£0.00` spend inflation.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaAccounts": 0,
  "leftoverQaTransactions": 0,
  "leftoverQaSettlements": 0
}
```
