# Phase 11, Milestone 11.1B — Backend Verification & Proof-of-Work Evidence

- **Milestone:** Phase 11, Milestone 11.1B — Local Ollama Chat Reliability, Response Normalization & Honest Model Availability
- **Executed:** 2026-12-08 (`21:19 UTC`)
- **Branch:** `feat/11.1b-local-ollama-reliability` (branched off `develop`)
- **Environment:** Local compiled NestJS (`dist/main.js` on isolated `PORT=3979`) + Live Mac Ollama (`http://127.0.0.1:11434` with installed tags `qwen3.5:4b`, `gemma4:12b`, `gemma4:latest`, `gemma3:1b`) + Supabase Cloud (`your-supabase-project-ref`)

---

## Phase 1 — Automated Static Checks & Unit Tests

| Gate | Command | Result |
| :--- | :--- | :--- |
| Lint | `npm run lint` | **PASS** (`0` errors, `0` warnings) |
| Build | `npm run build` (`nest build`) | **PASS** (`0` errors) |
| Unit Tests (Default TZ) | `npm test` | **PASS** (`41/41` suites, `301/301` tests, `0` skipped) |
| Unit Tests (UK TZ) | `TZ=Europe/London npm test` | **PASS** (`41/41` suites, `301/301` tests, `0` skipped) |

---

## Phase 2 — Live HTTP & Local Ollama Runtime Verification (`10/10 PASS`)

Runner: [`run-milestone-11-1b-live-verification.mjs`](./run-milestone-11-1b-live-verification.mjs)
Raw Output: [`milestone-11-1b-live-verification-output.json`](./milestone-11-1b-live-verification-output.json)
Reproducible Commands: [`curl-commands.md`](./curl-commands.md)

| # | Category | Verification Check | Actual Result | Status |
| :---: | :--- | :--- | :--- | :---: |
| 1 | 11.1B Security | Unauthenticated `GET /ai/models` | `HTTP 401` | PASS |
| 2 | 11.1B Security | Unauthenticated `POST /ai/chat` | `HTTP 401` | PASS |
| 3 | 11.1B Negative DTO | Empty `message` rejected cleanly | `HTTP 400` | PASS |
| 4 | 11.1B Discovery | `GET /ai/models` discovers live Ollama tags & sorts installed models ahead of uninstalled catalog entries | `HTTP 200` (`4` ready: `gemma4:12b`, `qwen3.5:4b`, `gemma4:latest`, `gemma3:1b` before `3` uninstalled: `gemma4:e4b`, `gemma4:e2b`, `llama3.2:3b`) | PASS |
| 5 | 11.1B Honest 503 | Explicit uninstalled model (`gemma4:e4b`) returns clean `503` naming installed models + `ollama pull` command (zero raw `500`) | `HTTP 503` (`Model "gemma4:e4b" is not installed... Installed models: qwen3.5:4b, gemma4:12b, gemma4:latest, gemma3:1b. Run "ollama pull gemma4:e4b"...`) | PASS |
| 6 | 11.1B Local Chat | `POST /ai/chat` (`gemma4:latest`) greeting via `/api/chat` + `think: false` returns populated reply (zero blank bubble) | `HTTP 201` in `17.9s` cold (`replyLen=207`) | PASS |
| 7 | 11.1B Auto Ollama Fallback | `POST /ai/chat` (`provider: "ollama", model: "default"`) gracefully resolves to installed `gemma4:latest` | `HTTP 201` in `2.2s` warm (`replyLen=93`) | PASS |
| 8 | 11.1B Live GBP Query | `POST /ai/chat` (`gemma4:latest`) answers live GBP account balances & net worth accurately | `HTTP 201` in `8.1s` (`£9,618.20`, `Lloyds Joint Bills £1,345.00`, `HSBC Current £3,876.20`, `Chase Everyday £12.00`) | PASS |
| 9 | 11.1B Heavy MLX Model | `POST /ai/chat` (`gemma4:12b`, Apple MLX runner) completes cleanly without `25s` `AbortError` or JSON-grammar deadlock | `HTTP 201` (`replyLen=1020`, `modelUsed=gemma4:12b`) | PASS |
| 10 | 11.1B Local Qwen MLX | `POST /ai/chat` (`qwen3.5:4b`, Apple MLX runner) completes cleanly via `/api/chat` + `think: false` | `HTTP 201` in `20.4s` (`replyLen=354`, `modelUsed=qwen3.5:4b`) | PASS |

---

## Phase 3 — Real Production Defects Caught & Fixed During Live Verification

1. **Ollama 4,096-Token Default Truncation (`num_ctx`):** Live `/api/ps` revealed Ollama defaulted `context_length = 4096` while Cadence's full system prompt + account/category facts spans ~3,500–4,600 tokens, silently truncating account balances off the top. Passing `options: { num_ctx: 8192, num_predict: 1024 }` (configurable via `OLLAMA_NUM_CTX`) fixed financial accuracy immediately (`£9,618.20` exact to the penny).
2. **Apple MLX Runner `format: "json"` Deadlock (`gemma4:12b` & `qwen3.5:4b`):** Live benchmarking revealed Ollama's `runner: "mlx"` hung under grammar-constrained `format: "json"` on large prompts while returning valid JSON cleanly when `format: "json"` was omitted. `OllamaProviderService.discoverStatus()` now reads `details.runner === 'mlx'` from `/api/tags` and omits `format: 'json'` on MLX models while `AiChatService.parseAndNormalizeAgentResponse()` parses fenced/raw JSON and alternate keys cleanly.
3. **Second-by-Second KV Cache Busting in `prompts.ts`:** Line 81 injected `the current time is ${timeStr}` at the very start of the system prompt, invalidating KV prefix caching on every request across Ollama, OpenAI, and Gemini. Removing `timeStr` and moving dynamic `${contextSection}` after the static rules/tool catalog cut warm `gemma4:latest` GBP latency from `23.1s` down to `5.8s–8.1s` (`Auto` down to `2.2s`).
4. **Over-Strict `25s` Timeout (`DEFAULT_REQUEST_TIMEOUT_MS` & `.env`):** Increased default local Ollama request timeout to `120000ms` (2 minutes, matching `.env` and `.env.example`) while preserving the fast `1.5s` offline-host probe and mapping `AbortError` cleanly to HTTP `503`.
5. **Local Tool-Call Shape & Safe-to-Spend Prompt Clarity:** Added `normalizeAgentActions()` (`name`/`arguments`, `tool_calls`, string shorthand) and clearly labeled `get_dashboard_summary` as returning `Safe to Spend Today` with Personal-view default without asking redundant clarification questions.

---

## Teardown & Side-Effect Proof

```json
{
  "status": "CLEANED",
  "databaseMutationsPerformed": 0,
  "externalCloudLlmCallsMade": 0,
  "localOllamaTestedLive": true
}
```
