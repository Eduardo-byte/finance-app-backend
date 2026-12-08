# AGENTS.md — Cadence Backend (`finance-app-backend`)

## Stack & Architectural Rules
- **Framework:** NestJS 11 + TypeScript (`5.7.x`) + Supabase PostgreSQL 17 (`@supabase/supabase-js` with user JWT RLS client via `SupabaseService`).
- **Money & Date Integrity:** Integer pence (`bigint` / `*_minor`) for exact penny math; UTC-safe date calculations (`Date.UTC`) for UK BST/GMT payday cycles and calendar windows.
- **Vertical Slice Layering:** Every domain splits cleanly across `src/controllers/<domain>/`, `src/services/<domain>/`, `src/repositories/<domain>/`, `src/mappers/<domain>/`, `src/models/<domain>.dto.ts`, and `src/module/<domain>/`.
- **Global Pipes & Validation:** `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` is registered globally. Never use `'field' in body` on optional DTO fields (use `!== undefined`). Every mutation validates inputs through `class-validator` DTOs.
- **1:1 AI Service Parity:** `src/ai/` executes every read and write through real NestJS domain Services (never raw Supabase SQL bypasses) with 100% Human-in-the-Loop draft confirmation (`POST /ai/confirm-action`).
- **Household & Couples Privacy (`RLS`):** Two linked household actors (**Eduardo** & **Monica**) share household-scoped data while `scope = 'private'` items and non-owner private rows remain strictly isolated by PostgreSQL RLS.
- **Git Workflow:** Branch milestone work off `develop` (`feat/<milestone>-<slug>`), integrate via PR into `develop`, and cut Phase release PRs from `develop` → `main` (Render deploys from `main`).

---

## Mandatory Pre-PR & Per-Milestone Verification and Proof-of-Work Evidence Protocol

Full specification: [`docs/verification-protocol.md`](docs/verification-protocol.md).

No task, milestone, or Pull Request is considered complete until **both** automated checks **and** live end-to-end verification pass and are committed as repeatable evidence under `docs/ED-docs/cadence-prd/tests/<milestone>/`:

1. **Phase 1 — Automated Static Checks & Tests (`finance-app-backend`):**
   - `npm run lint` (`0` errors, `0` warnings)
   - `npm run build` (`nest build` — `0` errors)
   - `npm test && TZ=Europe/London npm test` (Jest — `0` failed, `0` skipped, including negative/invalid-shape tests)
2. **Phase 2 — Live Runtime, `curl`, RLS & Teardown Verification:**
   - Boot local compiled backend (`node dist/main.js` on an isolated verification port, e.g., `PORT=3979`) against Supabase Cloud (`your-supabase-project-ref`).
   - Run repeatable live HTTP verification covering:
     - **Happy paths:** Every new or modified endpoint returns expected HTTP status & JSON contract.
     - **Negative & security paths:** `401` unauthenticated, `400` invalid DTO/query, `409` conflict/business locks, and **cross-partner / anti-BOLA RLS isolation** (Monica cannot view Eduardo's `scope = 'private'` items or mutate Eduardo's private records; `anon` receives `0` rows).
   - **Database / RLS Matrix:** Whenever a migration adds or modifies tables/policies, test direct Supabase/PostgREST access as `anon`, Primary Member, Linked Partner, and (when relevant) an isolated temporary QA user.
   - **Side-Effect Isolation:** Use `showAiInsights=false` by default in automated checks (zero unintended cloud LLM spend, zero external emails).
   - **Zero Leftover Test Data:** Delete every temporary QA record/user created during verification and print/save exact query proof confirming **`0` leftover QA records**.
3. **Phase 3 — Self-Correction Loop:**
   - Fix any defect discovered in Phase 1 or Phase 2 at root cause, add an automated regression test, record what live verification caught in `<milestone>-evidence.md`, and re-run Phases 1 and 2 from the start. Stop and report blockers/logs if unresolved after 3 attempts.
4. **Phase 4 — Evidence Folder & Completed Tasks Logs:**
   - Commit under `docs/ED-docs/cadence-prd/tests/<milestone>/`:
     - `run-<milestone>-live-verification.mjs`
     - `curl-commands.md`
     - `<milestone>-live-verification-output.json`
     - `<milestone>-evidence.md`
   - Update `docs/backend-completed-tasks.md` with exact tests run, live verification results, and a plain-English **"How to Test the Changes on the Frontend as a Software User and Human"** guide.
