# Phase 13, Milestone 13.4 — Backend Proof-of-Work Verification Evidence

- **Milestone:** Part D — Phase 13, Milestone 13.4: Multimodal Receipt Photo Scanner Vision API (`POST /ai/receipt/scan`) Across Mac Ollama Gemma 4, Gemini 3.8 Flash, OpenAI & Zero-Upload On-Device JSON
- **Date:** 2026-12-09
- **Branch:** `feat/13.4-multimodal-receipt-scanner`
- **Database Migration:** None required (`src/main.ts` already supports `15mb` JSON payloads).

---

## 1. Phase 1 — Automated Static Checks & Unit Tests

| Check | Command | Result |
| :--- | :--- | :--- |
| **ESLint** | `npm run lint` | **PASS** (`0` errors, `0` warnings) |
| **NestJS Build** | `npm run build` | **PASS** (`0` errors) |
| **Jest (UTC)** | `npm test` | **PASS** (`43/43` suites, `316/316` tests, `0` failed, `0` skipped — including new `test/unit/ai-receipt-scanner.spec.ts`) |
| **Jest (`Europe/London`)** | `TZ=Europe/London npm test` | **PASS** (`43/43` suites, `316/316` tests, `0` failed, `0` skipped) |

---

## 2. Phase 2 — Live Runtime, Multimodal Vision, Draft Parity & Cross-Partner RLS Verification

Executed against compiled local backend (`PORT=3979`, `node dist/main.js`) connected to Supabase Cloud (`your-supabase-project-ref`) using real generated UK supermarket receipt [`sample-uk-receipt.png`](./sample-uk-receipt.png) with **`0` paid cloud LLM spend**:

- **Repeatable Script:** [`run-milestone-13-4-live-verification.mjs`](./run-milestone-13-4-live-verification.mjs)
- **Repeatable `curl` Commands:** [`curl-commands.md`](./curl-commands.md)
- **Captured JSON Output:** [`milestone-13-4-live-verification-output.json`](./milestone-13-4-live-verification-output.json)

| # | Area | Verification Case | Result |
| :---: | :--- | :--- | :---: |
| `1` | Security | Unauthenticated `POST /ai/receipt/scan` → `401` | **PASS** |
| `2` | Validation | Empty payload (neither `imageBase64` nor `rawExtractionJson`) → `400` | **PASS** |
| `3` | Validation | Unsupported `mimeType` (`application/pdf`) → `400` | **PASS** |
| `4` | On-Device Zero-Upload | `rawExtractionJson` converts UK date (`09/12/2026` → `2026-12-09`) + `"Split 50/50 with Monica"` → editable `TransactionDraft` (`equal_split`, `needsConfirmation: true`, `0` silent DB writes) | **PASS** |
| `5` | Live Local Vision | Real `sample-uk-receipt.png` scanned live via free local Mac Ollama (`gemma4:latest`) vision → `merchant: "Tesco Express"`, `amount: 5.55`, editable `TransactionDraft` (`£0.00` cloud spend) | **PASS** |
| `6` | Local Only Guard | `ai_local_only: true` blocks direct Gemini vision with clean `503` `"Local Only mode is enabled. Paid cloud providers are blocked in your Settings."` | **PASS** |
| `7` | Cross-Partner RLS | Monica's receipt draft editable account options contain **`0`** of Eduardo's personal accounts (`leaked: false`) | **PASS** |

- **Live Summary:** **`7/7` PASS · `0` FAILED**
- **Teardown Proof:** `{"status":"CLEANED","leftoverQaRows":0}`
