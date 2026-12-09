# Phase 13, Milestone 13.2 — Backend & Supabase Cloud Proof-of-Work Evidence

- **Milestone:** Part D — Phase 13, Milestone 13.2: 4-Provider AI Settings (`Phone` vs `Mac`), Local Only Switch & Per-Tier Model Overrides
- **Date:** 2026-12-09
- **Branch:** `feat/13.2-on-device-ai-settings-downloader`
- **Supabase Cloud Project:** `your-supabase-project-ref` (`20261209110000_on_device_ai_provider_settings.sql` pushed cleanly via `supabase db push --remote --yes`)

---

## 1. Phase 1 — Automated Static Checks & Unit Tests

| Check | Command | Result |
| :--- | :--- | :--- |
| **Supabase Migration Push** | `supabase db push --remote --yes` | **PASS** — `20261209110000_on_device_ai_provider_settings.sql` applied cleanly (4-tier `ai_provider_order` backfill + check constraint, `ai_local_only`, `ai_tier_models` JSONB) |
| **ESLint** | `npm run lint` | **PASS** (`0` errors, `0` warnings) |
| **Build** | `npm run build` | **PASS** (`nest build`, `0` errors) |
| **Unit Tests (UTC)** | `npm test` | **PASS** (`41/41` suites, `304/304` tests, `0` skipped) |
| **Unit Tests (UK BST/GMT)** | `TZ=Europe/London npm test` | **PASS** (`41/41` suites, `304/304` tests, `0` skipped) |

---

## 2. Phase 2 — Live HTTP, Validation & Cross-Partner RLS Matrix

- **Runner:** [`run-milestone-13-2-live-verification.mjs`](./run-milestone-13-2-live-verification.mjs)
- **Raw Output:** [`milestone-13-2-live-verification-output.json`](./milestone-13-2-live-verification-output.json)
- **Repeatable `curl` Reference:** [`curl-commands.md`](./curl-commands.md)
- **Summary:** **`13/13` PASS, `0` failed**
  - Unauthenticated guards (`GET /user/profile`, `PUT /user/profile`, `GET /ai/models`): `3/3` returned `HTTP 401`.
  - `GET /ai/models`: returned 4 presets (`phone_first`, `mac_first`, `openai_first`, `gemini_first`) and 4-tier `defaultProviderOrder` (`["openai","gemini","ollama","on_device"]`).
  - `PUT /user/profile` + `GET /user/profile` cloud persistence: persisted **Phone First**, `ai_local_only: true`, all 4 `ai_tier_models` entries, then **Mac First** + custom model `qwen3:8b-custom` + clearing omitted/null tiers.
  - Negative DTO validation (`4/4` returned `HTTP 400`): rejected unknown provider `"anthropic"`, unknown tier key `"unknown_tier"`, >120-char custom model name, and non-boolean `ai_local_only`.
  - **Partner Independence & Anti-BOLA RLS (`3/3` PASS):** Eduardo's edits left Monica's Pixel 9a profile completely unchanged; Monica's direct PostgREST `PATCH` on Eduardo's `public.profiles` row mutated **`0` rows**; unauthenticated `anon` PostgREST `SELECT` returned **`0` rows**.
- **Teardown Proof:** `TEARDOWN_PROOF: {"status":"CLEANED","eduardoProfileRestored":true,"leftoverQaRows":0}`
