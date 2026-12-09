# Phase 13, Milestone 13.3 — Backend Proof-of-Work Verification Evidence

- **Milestone:** Part D — Phase 13, Milestone 13.3: On-Device Local Context & Interpretation APIs + Strict Hybrid Segment Routing (`Phone ⇄ Mac → Paid Cloud` / `Local Only`)
- **Date:** 2026-12-09
- **Branch:** `feat/13.3-tier1-on-device-inference-fallback`
- **Database Migration:** None required (`profiles.ai_provider_order`, `profiles.ai_local_only`, `profiles.ai_tier_models`, and `profiles.selected_ai_model_id` already live in Supabase Cloud from Milestone 13.2).

---

## 1. Phase 1 — Automated Static Checks & Unit Tests

| Check | Command | Result |
| :--- | :--- | :--- |
| **ESLint** | `npm run lint` | **PASS** (`0` errors, `0` warnings) |
| **NestJS Build** | `npm run build` | **PASS** (`0` errors) |
| **Jest (UTC)** | `npm test` | **PASS** (`42/42` suites, `311/311` tests, `0` failed, `0` skipped — including new `test/unit/ai-local-context-and-routing.spec.ts`) |
| **Jest (`Europe/London`)** | `TZ=Europe/London npm test` | **PASS** (`42/42` suites, `311/311` tests, `0` failed, `0` skipped) |

---

## 2. Phase 3 — Defects Caught & Fixed During Live Verification

1. **HTTP Status & Plain-English Error Preservation on `Local Only` & Strict Segments (`src/ai/services/ai.service.ts`):**
   - **What Live Verification Caught:** On the initial live run of `run-milestone-13-3-live-verification.mjs`, check #10 returned `HTTP 500 Internal server error` because `AiService` threw raw `new Error(...)` instances instead of a NestJS `HttpException`, masking plain-English `Local Only` and unavailable-provider guidance behind `AllExceptionsFilter`.
   - **Root-Cause Fix:** Switched `AiService` `localOnly` and unavailable-provider throws to `ServiceUnavailableException` (`HTTP 503`), added a regression assertion in `test/unit/ai-local-context-and-routing.spec.ts`, added live check #11 asserting `HTTP 503` + `"Local Only mode is enabled. Paid cloud providers are blocked in your Settings."`, and re-ran full Phase 1 and Phase 2 cleanly.
2. **Teardown Route Verification (`run-milestone-13-3-live-verification.mjs`):**
   - **What Live Teardown Guard Caught:** `TransactionsController` maps `DELETE /transactions?id=<uuid>` rather than `/transactions/:id`; our automated zero-leftover guard immediately flagged `leftoverQaRows: 1` (`LEFTOVER_DETECTED`). Fixed the script to use `DELETE /transactions?id=...`, cleaned the row, and re-verified `leftoverQaRows: 0` (`CLEANED`).

---

## 3. Phase 2 — Live Runtime, `curl`, Draft Parity & Cross-Partner RLS Verification

Executed against compiled local backend (`PORT=3979`, `node dist/main.js`) connected to Supabase Cloud (`your-supabase-project-ref`) with **`0` cloud LLM spend**:

- **Repeatable Script:** [`run-milestone-13-3-live-verification.mjs`](./run-milestone-13-3-live-verification.mjs)
- **Repeatable `curl` Commands:** [`curl-commands.md`](./curl-commands.md)
- **Captured JSON Output:** [`milestone-13-3-live-verification-output.json`](./milestone-13-3-live-verification-output.json)

| # | Area | Verification Case | Result |
| :---: | :--- | :--- | :---: |
| `1` | Security | Unauthenticated `POST /ai/local/context` → `401` | **PASS** |
| `2` | Security | Unauthenticated `POST /ai/local/interpret` → `401` | **PASS** |
| `3` | Validation | Empty `rawResponse` on `POST /ai/local/interpret` → `400` | **PASS** |
| `4` | Validation | Non-boolean `includeDashboardSummary` on `POST /ai/local/context` → `400` | **PASS** |
| `5` | Validation | Non-boolean `strictProviderOrder` on `POST /ai/chat` → `400` | **PASS** |
| `6` | Local Context | `POST /ai/local/context` preloads core + Safe to Spend + `get_debts`, returns UUID-complete prompt (`15,642` chars), ignores injected `delete_account` mutation | **PASS** |
| `7` | Local Interpret | `POST /ai/local/interpret` tolerates key drift (`{"response":"..."}`), strips ghost-confirm text, preserves `providerUsed: "on_device"` & `modelUsed: "Gemini Nano 4 Full [TPU]"` | **PASS** |
| `8` | Read-Tool Loop | `POST /ai/local/interpret` executes `get_debts` and returns `status: "needs_tool_followup"` with refreshed `systemPrompt` | **PASS** |
| `9` | Draft Parity (`Rule F17`) | `POST /ai/local/interpret` intercepts `create_transaction` into editable `AiActionDraft` (`needsConfirmation: true`) with **`0` silent DB writes** | **PASS** |
| `10` | Strict Segment Routing | `POST /ai/chat` with `strictProviderOrder: true` and `providerOrder: ["on_device"]` returns clean `503` with zero paid cloud calls | **PASS** |
| `11` | Local Only Guard | `POST /ai/chat` with `ai_local_only: true` blocks direct OpenAI call with clean `503` `"Local Only mode is enabled. Paid cloud providers are blocked in your Settings."` | **PASS** |
| `12` | Cross-Partner RLS | Eduardo's temporary `scope='private'` transaction appears in Eduardo's `/ai/local/context` (`true`) and **NEVER** in Monica's (`false`) | **PASS** |

- **Live Summary:** **`12/12` PASS · `0` FAILED**
- **Teardown Proof:** `{"status":"CLEANED","deletedPrivateQaTxId":"6418d409-53c2-47d6-b95e-75c9fbc2d4fc","leftoverQaRows":0}`
