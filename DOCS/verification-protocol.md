# Cadence — Mandatory Pre-PR & Per-Milestone Verification and Proof-of-Work Evidence Protocol

No task, milestone, or Pull Request across **`finance-app-backend`** (NestJS 11 / Supabase PostgreSQL 17) or **`finance-app`** (Expo 55 / React Native 0.83 / React 19.2) is considered complete until **both** automated checks **and** live end-to-end verification pass and are committed as repeatable proof-of-work evidence.

---

## Project Stack & Test Actors

| Layer | Technology & Runtime | Verification Tooling |
| :--- | :--- | :--- |
| **Backend** | NestJS 11, TypeScript 5.7, `class-validator`, `@supabase/supabase-js` | `npm run lint`, `npm run build`, `npm test && TZ=Europe/London npm test`, isolated live NestJS server (`PORT=3979`) + `curl` / Node runner |
| **Database** | Supabase PostgreSQL 17 (`your-supabase-project-ref`) with strict RLS | Authenticated PostgREST / API matrix checks with verified `0 leftover` teardown |
| **Frontend** | Expo 55, React Native 0.83.6, React 19.2, TypeScript 5.9, Zustand | `npx tsc --noEmit`, `npm test` (`jest-expo`), `npx expo lint`, `npx expo export --platform android`, live Android Emulator (`emulator-5554` / `Pixel_10_Pro` via `adb`) |

### Canonical Verification Actors
1. **Unauthenticated (`anon`)** — must receive `401 Unauthorized` on all protected backend routes and `0` rows on all RLS-protected tables.
2. **Primary Household Member (Eduardo — `primary.member@example.com`)** — tests Personal & Household views, mutations, and own private records.
3. **Linked Household Partner (Monica — `partner.member@example.com`)** — tests symmetrical Couple Ledger, shared budgets/accounts/categories, and strict RLS privacy (cannot read Eduardo's `scope = 'private'` transactions or edit/delete Eduardo's private records).
4. **Isolated Non-Household QA User (Temporary, Torn Down)** — created and cleanly deleted when verifying brand-new tables or RLS migrations for zero cross-household leakage (anti-BOLA).

---

## Phase 1: Automated Static Checks & Test Suite

### Backend (`finance-app-backend`)
1. **Linter:** `npm run lint` → **`0` errors, `0` warnings**
2. **Build:** `npm run build` (`nest build`) → **`0` errors**
3. **Unit & Timezone Tests:** `npm test && TZ=Europe/London npm test` → **`0` failed, `0` skipped** (must include negative/invalid DTO & boundary tests)

### Frontend (`finance-app`)
1. **Typecheck:** `npx tsc --noEmit` → **`0` errors**
2. **Unit & Guard Tests:** `npm test` → **`0` failed, `0` skipped** (must cover new services, utilities, hooks, invalid-shape/nullish inputs, `<500`-line cap per `.tsx`, zero emojis, zero direct `supabase.from()`, and `useRefreshOnAiMutation` wiring)
3. **Linter:** `npx expo lint` → **`0` errors** (`0` new warnings)
4. **Android Production Bundle:** `npx expo export --platform android --output-dir /tmp/cadence-verify-export && rm -rf /tmp/cadence-verify-export` → **`0` bundling errors**

---

## Phase 2: Live Runtime, API (`curl`), Database/RLS & Android UI Verification

1. **Live Backend Endpoints (`curl` + repeatable Node script):**
   - Boot the local compiled backend (`node dist/main.js` on an isolated port such as `PORT=3979`) against Supabase Cloud.
   - Verify **happy paths** (expected HTTP status & real JSON payload for every added/changed endpoint).
   - Verify **negative & security paths**: `401` unauthenticated, `400` invalid DTO / malformed query params, `409` duplicate/business-rule locks, and cross-partner / anti-BOLA isolation.
2. **Live Database / RLS Matrix (whenever a migration adds or modifies tables/policies):**
   - Execute direct PostgREST / Supabase queries as `anon`, Primary Member, Linked Partner, and (where applicable) an isolated temporary QA user to prove row-level enforcement at the database tier.
3. **Side-Effect Isolation:**
   - Pass `showAiInsights=false` on automated dashboard checks to avoid unnecessary cloud LLM calls unless explicitly testing AI routing; emit `0` accidental external emails/notifications.
4. **Live Android Emulator UI Verification (whenever frontend UI or state is touched):**
   - Run Cadence on the live Android Emulator (`emulator-5554` / `Pixel_10_Pro`) connected to Metro + live backend.
   - Exercise all happy paths plus **at least 2 negative/edge cases** (validation errors, empty/filtered states, modal boundaries, Personal ⇄ Household toggle, Light & Dark mode) and verify end-to-end persistence.
   - Audit Android/Metro runtime logs (`adb logcat` / Metro output) for **`0` uncaught JS exceptions / RedBox crashes** and backend logs for **`0` unexpected `4xx`/`5xx`** responses.
   - Visually inspect captured screenshots for zero horizontal overflow, zero clipping/overlap, and accessible touch targets (`>= 44×44dp`).
5. **Zero Leftover Test Data:**
   - Delete every temporary QA user, account, category, budget, transaction, settlement, savings transfer, or alert record created during verification and print/save query proof confirming **`0` leftover QA records**.

---

## Phase 3: Self-Correction Loop

- If Phase 1 or Phase 2 uncovers a real defect (schema mismatch, RLS gap, API/UI bug, RedBox error, visual clipping), fix the root cause, add an automated regression test, document what live verification caught in `<milestone>-evidence.md`, and re-run Phases 1 and 2 from the start.
- Stop and report exact blockers, logs, and screenshots if unresolved after 3 attempts.

---

## Phase 4: Per-Milestone Evidence Folder & Completed Tasks Logs

Commit repeatable proof-of-work evidence for every completed milestone under:

### Backend Evidence (`finance-app-backend/docs/ED-docs/cadence-prd/tests/<milestone>/`)
- `run-<milestone>-live-verification.mjs` — repeatable end-to-end live verification runner with verified teardown.
- `curl-commands.md` — copy-pasteable `curl` reference for humans/QA covering happy and negative/security paths.
- `<milestone>-live-verification-output.json` — machine-readable run summary and `0 leftover` teardown proof.
- `<milestone>-evidence.md` — Proof-of-Work report with date, branch, migration(s), exact commands + pass counts, live RLS matrix table, live HTTP status/payload verification table, bugs caught & fixed, and teardown proof.

### Frontend Evidence (`finance-app/DOCS/ED-docs/cadence-prd/tests/<milestone>/`)
- `<milestone>-evidence.md` — date, branch, exact `tsc`/`jest`/`expo lint`/`expo export` commands + pass counts, `<500`-line guardrail table, step-by-step live Android emulator checks exercised, runtime/network log audit (`0` uncaught errors, `0` unexpected 4xx/5xx), teardown `0 leftover` proof, and links to saved screenshots.
- `screenshots/` — numbered PNG screenshots (`01-...png`, `02-...png`, etc.) covering happy paths, modal/error/edge states, and Light/Dark visual verification.

### Completed Tasks Logs
Append a dated entry to:
- `finance-app-backend/docs/backend-completed-tasks.md`
- `finance-app/DOCS/frontend-completed-tasks.md`
- `finance-app/DOCS/completed-tasks.md`

Every entry **must** include what changed, why, exact tests run, verification results, and a plain-English **"How to Test the Changes on the Frontend as a Software User and Human"** step-by-step guide.
