# Proof-of-Work Evidence — Phase 9B (Part B2) — Full-Parity Service-Backed AI Copilot & Universal Draft Confirmation

- **Date:** 2026-12-08
- **Branch:** `docs/verification-protocol-and-phase10-evidence (branched off develop)`
- **PRD Coverage:** Milestones 9B.1–9B.5
- **Target Runtime:** Local compiled NestJS 11 (`node dist/main.js`, isolated port `3979`) connected to live Supabase Cloud PostgreSQL 17 (`your-supabase-project-ref`)
- **Live Verification Executed At:** `2026-12-08T15:28:00.896Z`
- **Live Result:** **`9/9` checks PASSED (`0` failed)** | Teardown: **`CLEANED`**

---

## 1. Migrations & Automated Verification Coverage

### Migrations Verified
- `20261207163000_user_ai_and_ui_preferences.sql`

### Domain Unit Test Suites
- `test/unit/ai-routing-fallback.spec.ts`
- `test/unit/ai-tool-executor.spec.ts`
- `test/unit/ai-write-actions.spec.ts`
- `test/unit/ai-chat.service.spec.ts`
- `test/unit/user.controller.spec.ts`

### Full Backend Phase 1 Gate
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — **0 errors**
- `npm test && TZ=Europe/London npm test` — **41/41 suites, 295/295 tests passing (0 failed, 0 skipped)**

---

## 2. Live RLS & Security Isolation Matrix

| Actor / Guard | Scope Tested Live | Outcome |
| :--- | :--- | :--- |
| Auth Guard (`401`) | `GET /ai/models`, `POST /ai/chat`, `POST /ai/confirm-action` all reject unauthenticated callers (`401`) | **Verified live** |
| Zero Deprecated Models (`Rule F16`) | `GET /ai/models` returns 15 active models (`defaultProviderOrder=["openai","gemini","ollama"]`, `ollamaReachable=true`, `0` retired models) | **Verified live** |
| 1:1 Service Parity (`Rule F17`) | `POST /ai/confirm-action` executes `create_account`, `delete_account`, and `create_budget` (`409` duplicate guard) strictly through real NestJS domain Services with `0` cloud LLM spend | **Verified live** |

---

## 3. Live HTTP & Contract Verification Results

Repeatable script: [`run-phase-9b-live-verification.mjs`](./run-phase-9b-live-verification.mjs)  
Copy-pasteable cURL guide: [`curl-commands.md`](./curl-commands.md)  
Raw JSON capture: [`phase-9b-live-verification-output.json`](./phase-9b-live-verification-output.json)

| # | Area | Check | Expected | Observed | Result |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | 9B.1 Security | Unauthenticated GET /ai/models | `401` | `HTTP 401` | **PASS** |
| 2 | 9B.1 Security | Unauthenticated POST /ai/confirm-action | `401` | `HTTP 401` | **PASS** |
| 3 | 9B.1 Security | Unauthenticated POST /ai/chat | `401` | `HTTP 401` | **PASS** |
| 4 | 9B.1 Model Matrix | GET /ai/models returns active GA catalog, provider presets & ZERO deprecated models | `200 + retiredFound=0 + defaultOrder=[openai,gemini,ollama]` | `HTTP 200 (total=15, retired=0, defaultOrder=["openai","gemini","ollama"])` — ollamaReachable=true | **PASS** |
| 5 | 9B.4 Cloud Prefs | PUT /user/profile persists ai_provider_order in Supabase public.profiles + clean restore | `200/200/200 + persisted [ollama,openai,gemini]` | `HTTP 200/200/200` | **PASS** |
| 6 | 9B.3 Negative | POST /ai/confirm-action rejects unsupported actionType cleanly | `400 Bad Request` | `HTTP 400` | **PASS** |
| 7 | 9B.3 Service Parity | POST /ai/confirm-action (create_account) executes through real AccountsService | `201 + created account record with UUID` | `HTTP 201 (id=7e5ce415-ff4d-4888-9766-d8db1e831a25)` | **PASS** |
| 8 | 9B.5 Duplicate Guard | POST /ai/confirm-action (duplicate create_budget) returns friendly 409 Conflict | `409 Conflict` | `HTTP 409` — You already have a budget for this category in that month. Edit the existing budget instead. | **PASS** |
| 9 | 9B.3 Destructive Confirm | POST /ai/confirm-action (delete_account) cleans up QA account via AccountsService | `200/201 OK` | `HTTP 201` | **PASS** |

---

## 4. Defects Caught & Fixed During Verification (Phase 3 Self-Correction)

No production defects surfaced; cloud `public.profiles` persistence for `ai_provider_order` round-tripped and restored cleanly.

---

## 5. Verified Teardown Proof (`0 Leftover` QA Data)

```json
{
  "status": "CLEANED",
  "leftoverQaAccounts": 0,
  "externalLlmCallsMade": 0,
  "profileRestored": true
}
```
