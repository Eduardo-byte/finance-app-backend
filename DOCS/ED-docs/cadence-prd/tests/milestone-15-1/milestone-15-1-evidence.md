# Milestone 15.1 — Backend Verification Evidence (`Mac Local Ollama gemma4:latest Alignment`)

**Date:** 2026-12-10
**Branch:** `feat/15.1-mac-ollama-gemma4-latest` (integrated into `develop`)
**Scope:** Align Mac Local Ollama default model, `.env`/`.env.example`, `AI_MODELS.ollama`, `AI_MODEL_CATALOG`, and `resolveOllamaFallbackModels()` from `gemma4:e4b` to `gemma4:latest` while preserving explicit `gemma4:e4b <-> gemma4:e2b` fallback compatibility.

---

## Phase 1 — Automated Static Checks & Unit Tests

| Check | Result |
|---|---|
| `npm run lint` | **PASS** — `0` errors, `0` warnings |
| `npm run build` (`nest build`) | **PASS** — `0` errors |
| `npm test` | **PASS** — `45/45` suites, `331/331` tests passed, `0` skipped |
| `TZ=Europe/London npm test` | **PASS** — `45/45` suites, `331/331` tests passed, `0` skipped |

---

## Phase 2 — Live Runtime, HTTP & Teardown Verification

- **Isolated Verification Server:** `PORT=3979 node dist/main.js` against live Supabase Cloud + live local Mac Ollama (`http://127.0.0.1:11434`).
- **Script:** [`run-milestone-15-1-live-verification.mjs`](./run-milestone-15-1-live-verification.mjs)
- **Raw Output:** [`milestone-15-1-live-verification-output.json`](./milestone-15-1-live-verification-output.json)

| Live Check | Result | Key Evidence |
|---|---|---|
| `GET /health` | **PASS (`200`)** | Backend healthy on isolated port `3979` |
| Unauthenticated `GET /ai/models` & `POST /ai/chat` | **PASS (`401` / `401`)** | Unauthorized requests rejected cleanly |
| `GET /ai/models` (`super_admin` QA user) | **PASS (`200`)** | `providers.ollama.defaultModel === "gemma4:latest"`, `reachable === true`, `installedModelsCount: 4` (`qwen3.5:4b`, `gemma4:12b`, `gemma4:latest`, `gemma3:1b`), `firstOllamaOption: "ollama-gemma4-latest"` |
| Live `POST /ai/chat` (`provider: "ollama"`, default model) | **PASS (`201`)** | `providerUsed: "ollama"`, `modelUsed: "gemma4:latest"`, completed in `13,020ms` |
| Negative missing model (`nonexistent-model:99b`) | **PASS (`503`)** | Honest `503` listing all 4 installed Mac Ollama models |
| Teardown Proof | **PASS (`0` leftover)** | `qaUserDeleted: true`, `qaProfilesLeft: 0` |

---

## Phase 3 — Self-Corrections Caught During Verification

1. **Catalog Ordering Regression Test (`ai-routing-fallback.spec.ts`):** Making `gemma4:latest` the first catalog Ollama entry moved it ahead of `gemma4:12b` in `GET /ai/models` sorted available models (`['gemma4:latest', 'gemma4:12b', 'gemma3:1b']`). Updated assertion and cleared `process.env.OLLAMA_MODEL` inside the discovery unit test for deterministic CI behaviour.
2. **BYOK Security Boundary Confirmed Live:** During initial live script run, before elevating the temporary QA user profile to `super_admin`, `GET /ai/models` properly withheld server-managed Ollama discovery (`hostsChecked: 0`), confirming Phase 13.5 multi-user isolation holds live.
