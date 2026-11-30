# Backend Completed Tasks Log

## 2026-11-30 — Live Supabase Cloud Migration & Backend Environment Configuration Update

### What Was Changed

- **Seed Compatibility for Hosted Supabase**: Updated `supabase/seed.sql` to qualify `extensions.crypt` / `extensions.gen_salt` for hosted Postgres 17 and added idempotent `auth.identities` inserts for both seeded accounts so GoTrue v2 email/password auth works reliably.
- **Live Database Migration & Seeding**: Pushed all 22 SQL migrations (`20260531223613_initial_schema.sql` through `20260731200000_add_dynamic_account_types.sql`) and `supabase/seed.sql` to the linked live Supabase project (`your-supabase-project-ref`).
- **Backend `.env` & `.env.example`**: Updated Supabase variables to the live hosted instance (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`, plus backwards-compatible `SUPABASE_KEY` alias).
- **Backend Supabase Client Key Resolution**: Updated `SupabaseService`, `AuthGuard`, and `createSupabaseClient` to use `SUPABASE_PUBLISHABLE_KEY` for user-JWT RLS-enforced requests/verification and `SUPABASE_SECRET_KEY` for server-level clients, falling back cleanly to `SUPABASE_KEY`.
- **Unit Tests & Architecture Docs**: Added `test/unit/supabase-env.spec.ts` and updated `DOCS/backend_architecture.md`.

### Why It Was Changed

- To migrate the full local `supabase/` project (all tables, functions, triggers, constraints, RLS policies, and seed data) onto live Supabase Cloud and point the NestJS backend to the live environment without breaking RLS or existing scripts.

### How It Works

- All 16 public tables, triggers (`handle_new_user`, `sync_account_balance_minor`, `sync_transaction_amount_minor`, `sync_account_memberships`, `update_account_balance`, `sync_transaction_hidden_and_scope`, `prevent_duplicate_category`, `verify_transaction_allocations_total`), and RLS policies run on `https://your-supabase-project-ref.supabase.co`.
- `SupabaseService` instantiates per-request clients with `SUPABASE_PUBLISHABLE_KEY` and the caller's `Authorization: Bearer` JWT so PostgreSQL RLS policies remain strictly enforced.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/supabase-env.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/seed.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/.env`
- `/Users/eduardobrito/Desktop/finance-app-backend/.env.example`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/db/supabase.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/auth/auth.guard.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/db/supabase.connection.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`

### Tests Added or Updated

- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/supabase-env.spec.ts`

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
supabase db push --include-seed --yes
supabase migration list
npm test && npm run lint && npm run build
```

### Verification Result

- `supabase migration list`: All 22 migrations synced between local and remote.
- Live Cloud Smoke Check: All 16 public tables verified; seeded counts match (`profiles: 2`, `households: 1`, `household_members: 2`, `profile_shares: 2`, `accounts: 3`, `account_members: 4` with 50/50 split on `Lloyds Joint Current`, `categories: 2`, `budgets: 2`, `expense_natures: 12`, `account_types: 12`); live `signInWithPassword`, `AuthGuard.getUser`, RLS-scoped account filtering, and JWKS HTTP 200 all succeeded.
- `npm test`: 8/8 suites passed (51/51 tests).
- `npm run lint`: 0 errors.
- `npm run build`: 0 errors.

### Frontend Impact

- Updated `/Users/eduardobrito/Desktop/finance-app/.env` with public live Supabase variables only (no secret keys exposed) while preserving `EXPO_PUBLIC_BACKEND_URL`. Frontend API contracts are unchanged.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `/Users/eduardobrito/Desktop/finance-app-backend`) so it loads the live Supabase `.env`.
2. Restart the Expo app with a fresh cache (`npx expo start -c` in `/Users/eduardobrito/Desktop/finance-app`).
3. Open the **Login** screen and sign in using one of the seeded accounts; confirm the loading indicator clears and the **Dashboard** loads live balances from Supabase Cloud.
4. Open **Money Hub** → **Accounts** and verify your personal account plus `Lloyds Joint Current` (£3,000) appear while your partner's private account stays hidden by RLS.
5. Open **Money Hub** → **Budgets** and **Categories** to confirm `Groceries` (£400), `Dining Out` (£200), the 6 default **Expense Natures**, and 6 default **Account Types** are displayed.
6. Test an edge case by adding a small expense on a personal account, confirming the balance updates via the live DB trigger, then deleting it and verifying the balance reverts.
7. Test an error state by logging out and attempting to sign in with an invalid password; confirm a clear error message appears without crashing.

### Notes / Limitations

- `supabase/config.toml` was not pushed to remote so live Auth Site URLs remain intact.
- If you want newly signed-up accounts to skip email verification, toggle **Confirm email** off in Supabase Dashboard → Authentication → Providers → Email.


---

## 2026-11-30 — Fix Render Deployment Start Entry Point (`MODULE_NOT_FOUND`)

### What Was Changed

- Updated `package.json` scripts so both `"start"` and `"start:prod"` execute `"node dist/main"`, matching the compiled entry point emitted by `nest build`.
- Updated `tsconfig.build.json` with `"rootDir": "./src"` and `"incremental": false` so `nest build` (with `deleteOutDir: true`) deterministically emits `dist/main.js` on every fresh or cached build without getting tripped by stale `.tsbuildinfo` files.
- Updated `src/main.ts` to bind explicitly on `'0.0.0.0'` (`await app.listen(process.env.PORT ?? 3000, '0.0.0.0')`) per Render Node.js deployment requirements.
- Updated `DOCS/backend_architecture.md` to document the `0.0.0.0` host binding.

### Why It Was Changed

- Render builds succeeded (`nest build`), but failed on boot with `Error: Cannot find module '/opt/render/project/src/src/main'` because `start` pointed to `node src/main` (and locally `node dist/src/main`) instead of the actual compiled file `dist/main.js`.
- Setting `"incremental": false` in `tsconfig.build.json` also prevents a silent empty-`dist/` bug when `nest-cli.json`'s `deleteOutDir: true` clears `dist/` while a stale root `tsconfig.build.tsbuildinfo` remains cached.

### How It Works

- `npm run build` (`nest build`) always emits `dist/main.js` cleanly with all `src/*` aliases rewritten to relative CommonJS requires.
- Both `npm run start` and `npm run start:prod` execute `node dist/main`, binding HTTP on `0.0.0.0:${PORT ?? 3000}` and serving `GET /` (`HTTP 200`) for Render health checks.

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/package.json`
- `/Users/eduardobrito/Desktop/finance-app-backend/tsconfig.build.json`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/main.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`

### Tests Added or Updated

- None required (build/start configuration and bind host fix; verified via repeat build, production boot HTTP 200 smoke test, and full existing unit test suite).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm run build && npm run build && test -f dist/main.js
PORT=3999 npm run start # verified GET http://127.0.0.1:3999/ -> HTTP 200 ("Hello World!")
npm test && npm run lint
```

### Verification Result

- Repeat `npm run build` cleanly emitted `dist/main.js` on consecutive runs.
- `PORT=3999 npm run start` booted cleanly (`Nest application successfully started`) and responded `HTTP 200: Hello World!` on `GET /`.
- `npm test`: Passed (8/8 suites, 51/51 tests).
- `npm run lint`: Passed (0 errors).

### Frontend Impact

- No frontend code changes required; once this commit is pushed and live on Render, setting `EXPO_PUBLIC_BACKEND_URL` in the frontend `.env` / `eas.json` to the Render service URL lets the mobile app connect directly to the live cloud backend.

### How to Test This in the Frontend

1. Commit and push these backend changes to `main` on GitHub and wait for Render to show **Live** (`Nest application successfully started` in Render logs).
2. Open your Render backend URL in a browser (e.g., `https://<your-render-service>.onrender.com/`) and confirm it displays `Hello World!` (`HTTP 200`).
3. Point the frontend (`finance-app/.env` or `eas.json`) `EXPO_PUBLIC_BACKEND_URL` to your Render HTTPS URL and restart Expo with cache cleared (`npx expo start -c`).
4. Open the Finance App on your device or simulator, sign in on the **Login** screen, and confirm the **Dashboard** and **Money Hub** load live accounts, budgets, and categories from Supabase through the Render backend.
5. Test an error/edge case by attempting to log in with an incorrect password and verifying the app surfaces an authentication error cleanly without crashing.

### Notes / Limitations

- You must commit and push these changes to `main` to trigger a new Render deployment.
- Ensure your Render **Environment** tab contains `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_KEY`, `SUPABASE_JWKS_URL`, `GEMINI_API_KEY` / `OPENAI_API_KEY`, and `FRONTEND_URL`.


---

## 2026-11-30 — Document Keep-Alive Architecture Blueprint (`DOCS/keep_alive.md`)

### What Was Changed

- Created `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/keep_alive.md` documenting the full implementation spec for keeping both Render Free Tier (15-min idle spin-down, 750 hrs/month workspace quota) and Supabase Free Tier (7-day inactivity pause) active via a layered `HealthModule` (`GET /health` with 6-hour throttled DB heartbeat + `GET /health/db`) and external monitoring (`cron-job.org` / `UptimeRobot`).

### Why It Was Changed

- To preserve the architectural design, free-tier quota math, GitHub Actions 60-day auto-disable caveat, and exact implementation checklist for a future implementation session without making premature code changes right now.

### How It Works

- Serves as a self-contained blueprint in `DOCS/keep_alive.md` specifying the exact NestJS files (`HealthRepository`, `HealthService`, `HealthController`, `HealthModule`), middleware exclusions, unit test scenarios, verification commands, and external monitor settings.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/keep_alive.md`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`

### Tests Added or Updated

- None required (documentation blueprint only; no application source code modified).

### Tests Run

```bash
# Documentation-only task; no code or config modified.
ls -la /Users/eduardobrito/Desktop/finance-app-backend/DOCS/keep_alive.md
```

### Verification Result

- Confirmed `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/keep_alive.md` exists, contains complete implementation instructions and free-tier caveats, and exposes zero secrets.

### Frontend Impact

- None (documentation-only blueprint).

### How to Test This in the Frontend

1. No UI behavior changed in this step — open the Finance App as usual and confirm existing login, **Dashboard**, and **Money Hub** screens remain unaffected.
2. When you later instruct a future session to implement `DOCS/keep_alive.md`, verify in the frontend by opening the app after 20+ minutes of idle time and confirming the **Login** / **Dashboard** loads immediately without a 30–60s Render cold start or Supabase paused-project error.

### Notes / Limitations

- Implementation is intentionally deferred until requested; read `DOCS/keep_alive.md` when ready to build it.


---

## 2026-11-30 — Rebuild Master PRD (`../finance-app/DOCS/PRD.md`) With Couples & Local-First AI Roadmap

### What Was Changed

- Updated `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` with the full-stack Phase 2 roadmap (`Milestones 9–20`), specifying backend security/keep-alive hardening, `HouseholdModule`, atomic `transaction_allocations`, `SettlementsModule`, `Transfers`, shared budgets/bills/savings, multi-host local Ollama (`gemma4:e4b ⇄ gemma4:e2b`), cloud defaults (`gemini-3.8-flash` & `gpt-5.4-mini`), and Pixel 11 on-device AI integration.

### Why It Was Changed

- To define the full backend, database, AI, and frontend milestone plan in `DOCS/PRD.md` prior to coding.

### How It Works

- Specification-only update; no NestJS or SQL files were modified in this step.

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Tests Added or Updated

- None required (PRD documentation update only).

### Tests Run

```bash
# Specification-only update; no backend source code modified.
```

### Verification Result

- Verified `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` contains complete backend/DB/AI milestone definitions and zero exposed secrets.

### Frontend Impact

- None yet (specification-only).

### How to Test This in the Frontend

1. Review `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` to confirm all desired couples features and AI models match expectations.
2. Confirm existing app screens (**Login**, **Dashboard**, **Money Hub**, **Transactions**, **Analytics**) operate normally with no changes in runtime behavior yet.

### Notes / Limitations

- Ready to start **Milestone 9** (or whichever milestone the user selects first) upon confirmation.


---

## 2026-11-30 — Restructure `../finance-app/DOCS/PRD.md` Into Phased Baby-Steps Format (`Parts A–E`, `Phases 0–9`)

### What Was Changed

- Rewrote `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` matching `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/example-prd.md` (metadata header, ASCII architecture diagram, `Rule F1–F14`, additive SQL DDL, active AI model matrix, vertical slice directory layout, Backend-First `Part B: Phases 1–4`, Frontend Wiring `Part C: Phases 5–6`, Local-First AI & Pixel 11 `Part D: Phases 7–8`, Docs Sync `Part E: Phase 9`, Parity Protocol, and Edge Cases).

### Why It Was Changed

- To structure all upcoming backend, database, AI, and frontend work into clean, sequential baby-step phases modeled on `DOCS/example-prd.md`.

### How It Works

- Specification-only update; no NestJS or SQL files modified in this step.

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Tests Added or Updated

- None required (documentation-only update).

### Tests Run

```bash
# Specification-only update; no backend source code modified.
```

### Verification Result

- Confirmed `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` matches the `example-prd.md` structure with zero exposed secrets.

### Frontend Impact

- None yet (specification-only).

### How to Test This in the Frontend

1. Review `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` to confirm the phased breakdown (`Parts A–E`, `Phases 0–9`).
2. Confirm existing app screens continue working unchanged.

### Notes / Limitations

- Ready to create the implementation plan for **Phase 1 — Milestone 1.1** upon confirmation.


---

## 2026-11-30 — Organize Backend `.env` Multi-Profile Local & Live Cloud Config

### What Was Changed

- Organized `/Users/eduardobrito/Desktop/finance-app-backend/.env` with active live Supabase Cloud credentials, commented local Docker Supabase fallback, explicit default AI models (`gemini-3.8-flash`, `gpt-5.4-mini-2026-03-17`, `gemma4:e4b`), switchable Mac mini / MacBook Pro Ollama host profiles, and local active / live Render commented CORS & redirect URLs.

### Why It Was Changed

- To align backend `.env` cleanly with both local Home/Office hardware profiles and live Render deployment settings.

### How It Works

- Keeps live Supabase Cloud active while preserving commented Home/Office Mac mini, MacBook Pro, local Docker, and live Render entries for quick toggling.

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/.env`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Tests Added or Updated

- None required (`.env` organization only).

### Tests Run

```bash
curl -s -m 2 -w "HTTP %{http_code}\n" http://192.168.1.50:3000/
git -C /Users/eduardobrito/Desktop/finance-app-backend check-ignore .env
```

### Verification Result

- Confirmed backend responds `HTTP 200` on `192.168.1.50:3000` and `.env` is gitignored.

### Frontend Impact

- Paired with the updated `finance-app/.env` (`EXPO_PUBLIC_BACKEND_URL=http://192.168.1.50:3000`), restores mobile connectivity immediately.

### How to Test This in the Frontend

1. Restart the NestJS backend if you want it to pick up the explicit `GEMINI_MODEL` / `OPENAI_MODEL` / `OLLAMA_MODEL` env vars (`npm run start:dev`).
2. Restart Expo with cache cleared (`npx expo start -c`), sign out of any stale local-Docker session, log in fresh, and verify **Dashboard** and **Money Hub** load live data from Supabase Cloud.

### Notes / Limitations

- Never commit `.env` files (verified gitignored in both repos).


---

## 2026-11-30 — Create Developer Command Cheatsheet (`../finance-app/DOCS/COMMANDS.md`) & Diagnose Ollama 10s Timeout

### What Was Changed

- Created `/Users/eduardobrito/Desktop/finance-app/DOCS/COMMANDS.md` with full backend (`npm run start:dev`, `npm test`, `npm run lint`, `npm run build`, `supabase` CLI, `ollama`) and frontend (`expo`, `eas`, `adb`) commands.

### Why It Was Changed

- Requested central cheatsheet and root-cause analysis of the `POST /ai/chat` `AbortError` (`Duration: 11142ms`).

### How It Works

- Documentation-only addition; no NestJS source code modified.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app/DOCS/COMMANDS.md`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Tests Added or Updated

- None required (documentation only).

### Tests Run

```bash
curl -s -m 2 http://localhost:11434/api/tags
ollama list
```

### Verification Result

- Confirmed local Ollama is running (`gemma4:12b`, `gemma4:latest`, `gemma3:1b`) and diagnosed `OllamaProviderService`'s hardcoded 10s timeout (`10000ms`) aborting cold-loaded `gemma3:1b` generation.

### Frontend Impact

- None.

### How to Test This in the Frontend

1. Restart the backend (`npm run start:dev`) if you haven't since `.env` changed, and start Expo (`npx expo start -c`).
2. Verify **Dashboard** loads live balances (`£3,000` / `£2,400` Safe-to-Spend) cleanly.
3. On **AI Assistant**, select **Auto-Fallback** (or run `ollama run gemma3:1b "hi"` first to keep it warm in RAM) and confirm a chat message returns a reply cleanly.

### Notes / Limitations

- Raising Ollama's timeout beyond 10s and adding `gemma4:e4b ⇄ gemma4:e2b` fallback + `Auto (Local-First)` routing is scheduled in PRD **Phase 7 (`Milestone 7.1`)**.


---

## 2026-11-30 — Add Mac mini Wi-Fi (`10.10.10.48`) Ollama Profile to Backend `.env`

### What Was Changed

- Added commented `# OLLAMA_URL=http://10.10.10.48:11434/api/generate` (`en1` Wi-Fi) alongside `en0` Ethernet (`192.168.1.50`) in `/Users/eduardobrito/Desktop/finance-app-backend/.env`, paired with updating `finance-app/.env` to `http://10.10.10.48:3000`.

### Why It Was Changed

- Mac mini Wi-Fi (`en1`) is on `10.10.10.48`, separate from Ethernet (`en0: 192.168.1.50`).

### How It Works

- NestJS already listens on `0.0.0.0:3000`, so `http://10.10.10.48:3000` is immediately reachable from devices on the Wi-Fi subnet.

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/.env`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Tests Added or Updated

- None required (`.env` profile update only).

### Tests Run

```bash
curl -s -m 2 -w " HTTP %{http_code}\n" http://10.10.10.48:3000/
```

### Verification Result

- Confirmed `Hello World! HTTP 200` on `10.10.10.48:3000`.

### Frontend Impact

- Restores local Wi-Fi login from physical mobile phone.

### How to Test This in the Frontend

1. Restart Expo (`REACT_NATIVE_PACKAGER_HOSTNAME=10.10.10.48 npx expo start -c`).
2. Scan QR on phone, sign in on **Login**, and verify **Dashboard** loads live balances (`£3,000` / `£2,400` Safe-to-Spend).

### Notes / Limitations

- No backend restart required since NestJS is already bound to `0.0.0.0:3000`.



---

## 2026-11-30 — Phase 1, Milestone 1.1: Redact Logged Secrets, Stateless Supabase Clients & Remove Dead `GET /all` Route

### What Was Changed

- Added pure redaction helpers (`redactHeaders`, `redactPayload`, `sanitizeBodyForLog`) in `src/middleware/request-logger.middleware.ts` to mask sensitive request/response headers (`authorization`, `proxy-authorization`, `cookie`, `set-cookie`, `x-api-key`, `x-auth-token`, `apikey`) and sensitive request/response payload fields (`password`, `newPassword`, `refresh_token`, `access_token`, `id_token`, `provider_token`, `secret`, `apiKey`, etc., including nested `session` tokens and inline Bearer JWTs) with `"[REDACTED]"` without mutating live request/response payloads.
- Enforced `{ auth: { persistSession: false, autoRefreshToken: false } }` across all server-side Supabase clients: `src/db/supabase.connection.ts`, `src/db/supabase.service.ts`, and `src/auth/auth.guard.ts`.
- Removed the broken template `GET /all` route and dead `users`-table query from `src/controllers/user.controller.ts`, `src/services/user.service.ts`, `src/repositories/user.repository.ts`, and `src/module/user.module.ts`, and updated `test/scripts/test-user.ts` to test `getHello`, `getProfile`, and `updateProfile`.
- Added unit test suites `test/unit/request-logger.middleware.spec.ts` and `test/unit/user.controller.spec.ts`, and updated `test/unit/supabase-env.spec.ts`.

### Why It Was Changed

- Prevent plaintext passwords, Bearer JWTs, cookies, and refresh tokens from leaking into server stdout/Render logs.
- Prevent `/auth/login` and `/auth/refresh` from contaminating the singleton `SUPABASE_CLIENT` session or spawning background GoTrue refresh timers across concurrent household users (Eduardo & Monica).
- Remove a broken template endpoint (`GET /all`) that queried a non-existent `public.users` table via the service-role client.

### How It Works

- `RequestLoggerMiddleware` clones and redacts headers and parsed JSON request/response bodies prior to logging and truncation, while still extracting `email`/`sub` for `userId` tracing and passing unmodified payloads to NestJS handlers and clients.
- All 3 Supabase client factories initialize with `persistSession: false` and `autoRefreshToken: false`, ensuring completely stateless per-request behavior.
- `UserController` continues serving `GET /`, `GET /user/profile`, and `PUT /user/profile` cleanly via RLS-scoped `SupabaseService`, while `GET /all` now returns `HTTP 404`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/request-logger.middleware.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/user.controller.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/middleware/request-logger.middleware.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/db/supabase.connection.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/db/supabase.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/auth/auth.guard.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/user.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/user.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/user.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/user.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/scripts/test-user.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/supabase-env.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/request-logger.middleware.spec.ts` (7 tests covering header/payload redaction, nested JWT redaction, circular references, inline Bearer scrubbing, truncation after redaction, and zero live payload mutation).
- Added `test/unit/user.controller.spec.ts` (2 tests verifying `GET /all` removal and delegation for `getHello`, `getProfile`, and `updateProfile`).
- Updated `test/unit/supabase-env.spec.ts` (asserting `persistSession: false` and `autoRefreshToken: false` on `createSupabaseClient`, `SupabaseService`, and `AuthGuard`).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && npm run lint && npm run build

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: Passed (10/10 suites, 60/60 tests).
- Backend ESLint: Passed (0 errors, 0 warnings).
- Backend Build (`nest build`): Passed (0 errors).
- Live runtime smoke test on built `dist/main` (port `3998`): `GET /` returned `200 Hello World!`, `GET /all` returned `404`, `POST /auth/login` with dummy credentials returned `401`, `LEAKED_PASSWORD: false`, `LEAKED_BEARER_1: false`, `LEAKED_BEARER_2: false`, `HAS_REDACTED: true`.
- Frontend TypeScript, Jest (6/6 suites, 19/19 tests), and Expo ESLint: Passed (0 errors).

### Frontend Impact

- Zero breaking changes; confirmed 0 references to `/all` or `getAllUsers` in `finance-app/src`. Auth and profile endpoints preserve exact request and response contracts.

### How to Test This in the Frontend

1. Keep your NestJS backend (`npm run start:dev`), Expo (`npx expo start --tunnel -c` or `npx expo start -c`), and optional tunnel running, and keep your NestJS terminal visible side-by-side.
2. Open the Finance App on your physical phone (Expo Go) or Android emulator.
3. If already signed in, open **Settings** and tap **Sign Out** so you return to the **Login** screen.
4. Sign in on the **Login** screen with your account email and password.
5. Verify in the **app** that **Dashboard**, **Money Hub** (**Accounts**, **Budgets**, **Categories**), and **Settings** (payday day & safe buffer profile settings) load cleanly with your real data.
6. Verify in the **NestJS backend terminal logs** for `POST /auth/login` and subsequent `GET /dashboard/summary` / `GET /user/profile` calls:
   - `"password":"[REDACTED]"` appears instead of your real password.
   - `"authorization":"[REDACTED]"` appears instead of your Bearer JWT.
   - `"access_token":"[REDACTED]"` and `"refresh_token":"[REDACTED]"` appear in the `/auth/login` response log.
   - `userId` still shows your email for debugging traceability.
7. Test an error state by signing out and attempting a login with an incorrect password: confirm the app displays a friendly login error alert while the backend log still masks the entered password as `"[REDACTED]"`.
8. Test profile update (edge case): sign back in, open **Settings**, update and save your **Payday Day** or **Safe Buffer**, reload the screen, and confirm the saved value persists via `PUT /user/profile` & `GET /user/profile`.

### Notes / Limitations

- Legacy template files `src/mappers/user.mapper.ts`, `src/models/user.dto.ts`, and `src/exceptions/user.exception.ts` were intentionally left untouched per the no-unrelated-refactors rule and have zero active imports.
- Ready for **Phase 1, Milestone 1.2** (`HealthModule` `/health` & `/health/db`) upon user confirmation.



---

## 2026-11-30 — Phase 1, Milestone 1.2: Implement `HealthModule` (`/health` & `/health/db`) Keep-Alive System

### What Was Changed

- Created the `HealthModule` vertical slice (`src/repositories/health.repository.ts`, `src/services/health.service.ts`, `src/controllers/health.controller.ts`, `src/module/health.module.ts`) implementing public `GET /health` and `GET /health/db` endpoints.
- Wired `HealthModule` into `src/app.module.ts` and excluded `'health'` and `'health/*path'` (Express 5 wildcard syntax) from `RequestLoggerMiddleware` so 10–14 minute external keep-alive pings never flood server logs.
- Documented optional `HEALTH_DB_PING_INTERVAL_MS=21600000` in `.env.example`.
- Added comprehensive unit tests in `test/unit/health.service.spec.ts`.

### Why It Was Changed

- Enables a single free external uptime monitor (e.g., `cron-job.org` or `UptimeRobot` running every 10–14 minutes during daytime hours) to keep Render Free Tier awake while sending only ~3–4 tiny `head: true` Supabase queries per day so Supabase Free Tier never auto-pauses after 7 days of inactivity.

### How It Works

- `HealthRepository.pingDatabase()` executes a minimal read-only `select('id', { count: 'exact', head: true }).limit(1)` query on `households` using the stateless `SUPABASE_CLIENT`, returning `true`/`false` and catching any error without exposing raw DB details.
- `HealthService.checkHealth()` (`GET /health`) triggers `pingDatabase()` at most once every 6 hours (or `HEALTH_DB_PING_INTERVAL_MS`), coalesces simultaneous in-flight probes, returns HTTP `200` `connected` / `cached` / `degraded` JSON, and never caches failures so transient DB blips retry on the next ping.
- `HealthService.checkDatabaseHealth()` (`GET /health/db`) always runs an immediate DB readiness probe and throws `ServiceUnavailableException` (`HTTP 503`) if Supabase is unreachable.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/health.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/health.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/health.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/health.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/health.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/.env.example`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/keep_alive.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/health.service.spec.ts` (9 tests covering first-call DB ping, 6-hour throttle caching, post-interval refresh, degraded HTTP 200 retry behavior, `GET /health/db` immediate probe + HTTP 503 error, concurrent probe coalescing, custom/invalid `HEALTH_DB_PING_INTERVAL_MS` handling, `HealthRepository` error safety, and `HealthController` delegation).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && npm run lint && npm run build

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: Passed (11/11 suites, 69/69 tests).
- Backend ESLint: Passed (0 errors, 0 warnings).
- Backend Build (`nest build`): Passed (0 errors).
- Live smoke test on built `dist/main` (port `4099` against live Supabase Cloud):
  - 1st `GET /health` → `200` `{"status":"ok","database":"connected","dbChecked":true,...}`
  - 2nd `GET /health` → `200` `{"status":"ok","database":"cached","dbChecked":false,...}`
  - `GET /health/db` → `200` `{"status":"ok","database":"connected",...}`
  - `GET /` → `200 Hello World!`
  - Verified `REQUEST_BEGIN_COUNT = 1` (for `GET /` only), `HEALTH_LOGGED = false`, `PATH_ERROR_OR_WARN = false`.
- Frontend TypeScript, Jest (6/6 suites, 19/19 tests), and Expo ESLint: Passed (0 errors).

### Frontend Impact

- Additive public backend endpoints only; zero existing API routes or response shapes modified. Mobile app screens continue working identically.

### How to Test This in the Frontend

1. Keep your NestJS backend running (`npm run start:dev`) and Expo open on your physical phone (Expo Go) or Android emulator.
2. Open your backend's `/health` URL in any browser (e.g., `http://127.0.0.1:3000/health` or `https://<your-active-tunnel-or-render-url>/health`) and confirm:
   - First load shows `{"status":"ok","database":"connected","dbChecked":true,...}` (HTTP 200).
   - Refreshing immediately shows `{"status":"ok","database":"cached","dbChecked":false,...}` (HTTP 200).
   - Opening `/health/db` shows `{"status":"ok","database":"connected",...}` (HTTP 200).
3. Check the NestJS terminal logs and confirm no `REQUEST BEGIN` banners were printed for `/health` or `/health/db`.
4. Open the mobile Finance App on your phone/emulator, sign in (or refresh **Dashboard**), and browse **Dashboard**, **Money Hub** (**Accounts**, **Budgets**, **Categories**), and **Transactions** to confirm normal app traffic continues loading cleanly and logging normally with secret redaction intact.

### Notes / Limitations

- Once pushed to `main` and deployed on Render, point a free external uptime monitor (`cron-job.org` or `UptimeRobot`) at `https://<your-render-service>.onrender.com/health` every 10–14 minutes (`07:00–23:59 UTC`) per `DOCS/keep_alive.md`.
- Ready for **Phase 1, Milestone 1.3** (UTC/BST month-boundary & payday `0`-days fix) upon confirmation.



---

## 2026-11-30 — Document Live `cron-job.org` Keep-Alive Setup (`DOCS/CRON_KEEP_ALIVE_SETUP.md`)

### What Was Changed

- Created `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/CRON_KEEP_ALIVE_SETUP.md` recording the `cron-job.org` dashboard URL (`https://console.cron-job.org/jobs`), job title (`wake-up-finance-app`), live Render endpoint (`https://your-backend.onrender.com/health`), daytime crontab (`*/14 7-23 * * *`, `Europe/London`), timeout configuration, ultra-light fallback schedule, and `curl` verification commands.

### Why It Was Changed

- Gives a quick permanent reference for where the keep-alive monitor is hosted and how it is configured.

### How It Works

- Documentation-only reference; no application code modified.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/CRON_KEEP_ALIVE_SETUP.md`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Tests Added or Updated

- None required (documentation-only task).

### Tests Run

- Reviewed markdown formatting, URLs, and zero-secrets compliance.

### Verification Result

- Passed (no application code touched).

### Frontend Impact

- None directly on code; ensures both Render and Supabase stay warm so opening the Finance App in Expo Go / APK is instant during daytime UK hours once pushed to Render.

### How to Test This in the Frontend

1. Push `finance-app-backend` to `main` and wait for Render (`https://your-backend.onrender.com`) to show **Live**.
2. Open https://console.cron-job.org/jobs → `wake-up-finance-app` → click **TEST RUN** and confirm HTTP `200` (`"status":"ok"`).
3. Point `EXPO_PUBLIC_BACKEND_URL` in `/Users/eduardobrito/Desktop/finance-app/.env` to `https://your-backend.onrender.com`, restart Expo (`npx expo start -c`), open the app on your phone, and verify **Dashboard** loads immediately without a 40-second cold-start wait.

### Notes / Limitations

- Remember to push `HealthModule` (`Milestone 1.2`) to `main` before running **TEST RUN** on `cron-job.org`, otherwise Render will return `404` until redeployed.



---

## 2026-11-30 — Phase 1, Milestone 1.3: Fix UTC/BST Month-Boundary Bug, Payday `0`-Days Bug & Unlinked `partnerName`

### What Was Changed

- Added shared UTC month-boundary helper `getUtcMonthBounds(year, month)` in `src/utils/date.util.ts` returning timezone-independent `startIso`, `endIso`, `startDate`, and `endDate` strings.
- Replaced local-timezone `new Date(year, month - 1, 1).toISOString()` month-range calculations with `getUtcMonthBounds` in `src/repositories/transactions.repository.ts`, `src/services/analytics.service.ts`, `src/services/dashboard-summary.service.ts`, and `src/services/dashboard.service.ts`.
- Fixed `calculatePaydayMetrics` in `src/services/dashboard-summary.service.ts` to use pure UTC midnight dates (`Date.UTC`), return `daysUntilPayday = 0` and `paydayProgress = 1` on payday itself (instead of `30`/`31`), and remain immune to UK BST/DST 23h/25h transitions.
- Fixed `partnerName` in `src/services/dashboard-summary.service.ts` to return `null` (instead of `'Partner'`) when no partner is linked in the household.
- Expanded `test/unit/dashboard-summary.service.spec.ts` with 10 new unit tests covering payday day (`0` days left), short-month clamping (Feb 28 for payday 31), year rollovers, UK BST/DST clock changes, unlinked single-user state (`partnerName: null`), and BST month-boundary filtering across `DashboardSummaryService`, `TransactionsRepository`, and `AnalyticsService`.

### Why It Was Changed

- In UK BST (`UTC+1`, April–October), local-timezone `new Date(2026, 6, 1).toISOString()` produced `2026-06-30T23:00:00.000Z`, causing June 30 transactions to bleed into July and July 31 transactions to be dropped, and shifting `nextPaydayDate` back by 1 day.
- On payday itself, `today.getDate() >= nextTargetDay` jumped straight to next month, incorrectly showing `30` or `31 days left` instead of `0 days left`.
- Initializing `partnerName = 'Partner'` forced `DashboardScreen` to show an empty "Couple Ledger" card even when no partner was linked.

### How It Works

- `getUtcMonthBounds` computes exact `Date.UTC` boundaries (`YYYY-MM-01T00:00:00.000Z` to next-month `YYYY-MM-01T00:00:00.000Z`) regardless of the Node process timezone.
- `calculatePaydayMetrics` compares UTC calendar days with `todayDay > nextTargetDay` for next payday and `todayDay <= prevTargetDay` for previous payday, yielding `daysUntilPayday = 0` and `paydayProgress = 1` on payday itself and exact day counts across DST boundaries.
- `partnerDebt.partnerName` stays `null` unless `partnerId` exists in `household_members`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/date.util.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/transactions.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/analytics.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dashboard-summary.service.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Updated `test/unit/dashboard-summary.service.spec.ts` (expanded from 3 tests to 13 tests covering payday day = 0, short-month clamping, Jan/Dec rollovers, UK March/October DST boundaries, unlinked `partnerName: null`, linked `partnerName: 'Monica'`, BST July/June-30 exclusion, `TransactionsRepository.getAll`, and `AnalyticsService.getAnalytics`).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && TZ=America/Los_Angeles npm test && npm run lint && npm run build

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest (default TZ): Passed (11/11 suites, 79/79 tests).
- Backend Jest (`TZ=Europe/London` / BST): Passed (11/11 suites, 79/79 tests).
- Backend Jest (`TZ=America/Los_Angeles` / negative UTC offset): Passed (11/11 suites, 79/79 tests).
- Backend ESLint: Passed (0 errors, 0 warnings).
- Backend Build (`nest build`): Passed (0 errors).
- Frontend TypeScript, Jest (6/6 suites, 19/19 tests), and Expo ESLint: Passed (0 errors).

### Frontend Impact

- `DashboardScreen.tsx` already types `partnerName: string | null`, hides the Couple Ledger card when `partnerName` is `null`, and renders `0 days left` with a full progress bar when `daysUntilPayday === 0` — no frontend edits required.

### How to Test This in the Frontend

1. Keep your NestJS backend running (`npm run start:dev` auto-reloaded with these changes) and open the Finance App on your phone (Expo Go) or Android emulator.
2. **Test Payday `0`-Days Bug Fix:**
   - Open **Settings**, set your **Payday Day** to **today's day of the month** (e.g., `30`), and tap **Save**.
   - Return to **Dashboard** (pull to refresh) and confirm the **Payday countdown** shows **`0 days left`** with a **full (100%) progress bar** (instead of `30`/`31 days left`).
   - Change **Payday Day** back to your normal payday (e.g., `25`), save, return to **Dashboard**, and confirm the countdown accurately shows the days until your next payday.
3. **Test Month-Boundary Accuracy (BST/UTC):**
   - Open **Transactions** and switch month selectors (e.g., July 2026 / June 2026 / current month) and **Analytics** — confirm transactions on the 1st and last day of a month stay strictly inside their own calendar month with no bleeding across months.
4. **Test Couple Ledger Visibility:**
   - On a linked couple account (Eduardo & Monica), confirm the **Couple Ledger** card appears on **Dashboard** showing your partner's name (`Monica`).
   - *(Edge case)* If signed into an unlinked single account (no second household member), confirm the **Couple Ledger** card is cleanly hidden instead of showing a fake `"Partner"` card.

### Notes / Limitations

- Completes **Phase 1** (`Milestones 1.1–1.3`) in `../finance-app/DOCS/PRD.md`.
- Ready for **Phase 2, Milestone 2.1** (Couples RLS & Schema Migration) upon confirmation.



---

## 2026-11-30 — Phase 2, Milestone 2.1: Couples RLS & Household Signup Migration

### What Was Changed

- Created and pushed forward Supabase migration `supabase/migrations/20261130164739_couples_rls_and_household_signup_fixes.sql` to live Supabase Cloud (`your-supabase-project-ref`):
  - Added 4 non-recursive `SECURITY DEFINER SET search_path = public` helper functions: `get_household_member_ids`, `user_has_transaction_allocation`, `is_transaction_visible_to_user`, and `can_manage_transaction_allocations`.
  - Dropped the stale legacy `public.transactions` `SELECT` policy (`"Users can view transactions if they have access to the account"`) that bypassed `account_members` and `scope`, and replaced `public.transactions` `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies to strictly enforce `user_id = auth.uid() OR (is_hidden = false AND scope <> 'private' ...)` including on joint accounts.
  - Replaced `public.transaction_allocations` RLS policies with explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` rules so authenticated household members can write partner split allocations on accessible transactions while blocking reads of private-transaction allocations and blocking allocations outside the household.
  - Fixed `public.account_types` partner `SELECT` policy to match `user_id IN (SELECT public.get_household_member_ids(auth.uid()))` instead of comparing `user_id` against `household_id`.
  - Updated `public.handle_new_user()` to automatically provision a personal `public.households` + `public.household_members` row on signup (plus idempotent backfill for existing profiles).
- Updated `supabase/seed.sql` to clean up auto-provisioned single-user household rows for seeded accounts before assigning the canonical couple household on future `supabase db reset` runs.
- Added unit test suite `test/unit/couples-rls-migration.spec.ts`.

### Why It Was Changed

- Closed two privacy holes where a partner could view `scope = 'private'` transactions on joint accounts or see private transaction allocations.
- Unlocked RLS write permissions needed for Milestone 2.3 (50/50, custom, and partner expense split allocations) without introducing PostgreSQL `42P17` circular RLS recursion.
- Fixed partner visibility of custom account types and ensured new signups always receive a canonical household row.

### How It Works

- `SECURITY DEFINER` helpers break the circular dependency between `public.transactions` and `public.transaction_allocations` while keeping RLS strictly enforced for every user JWT.
- Every partner `SELECT` on `transactions` and `transaction_allocations` enforces `is_hidden = false AND scope <> 'private'`, while owners retain full access to their own private records.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261130164739_couples_rls_and_household_signup_fixes.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/couples-rls-migration.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/seed.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/couples-rls-migration.spec.ts` (5 tests asserting helper definitions, locked `search_path`, legacy leak removal, `scope <> 'private'` shield, partner allocation write policies, `account_types` fix, and `handle_new_user()` household provisioning).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
supabase db push --dry-run && supabase db push --yes && supabase migration list
npm test && npm run lint && npm run build

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Supabase Cloud migration push & sync: `23/23` migrations synced cleanly.
- Live non-destructive RLS verification with Eduardo & Monica's real RLS JWTs:
  - `CHECK_1_ZERO_RECURSION: PASS`
  - `CHECK_2_PRIVATE_SHIELD_ON_JOINT: PASS` (private joint tx & its allocation invisible and undeletable by partner)
  - `CHECK_3_PARTNER_SPLIT_ALLOCATIONS_RLS: PASS` (50/50 Eduardo + Monica allocation insert succeeded under Eduardo's RLS JWT and visible to Monica)
  - `CHECK_4_ACCOUNT_TYPES_PARTNER_SELECT: PASS` (partner custom account type visible via RLS)
  - `CHECK_5_BALANCES_RESTORED: PASS` (all temporary test rows deleted, balances restored identically)
- Backend Jest: Passed (12/12 suites, 84/84 tests); ESLint: 0 errors; Build: 0 errors.
- Frontend TypeScript, Jest (6/6 suites, 19/19 tests), and Expo ESLint: Passed (0 errors).

### Frontend Impact

- Zero breaking changes; partner custom account types are now readable via RLS in **Money Hub → Categories & Types**, and `scope = 'private'` transactions on joint accounts are strictly hidden from partners in **Transactions**, **Dashboard**, and **Analytics**.

### How to Test This in the Frontend

1. Sign in as **Eduardo** in the Finance App (Expo Go or Android emulator).
2. **Verify `scope = 'private'` Shield on a Joint Account:**
   - Open **Transactions** → tap **+** → create a small test expense (e.g., `£1.00`, note `Private Joint Test`) on **Lloyds Joint Current** with **Private** scope enabled.
   - Confirm it appears in Eduardo's **Transactions** list.
   - Sign out via **Settings**, sign in as **Monica**, open **Transactions** and **Dashboard**, and confirm `Private Joint Test` is **completely hidden** from Monica.
3. **Verify Custom Account Type Partner Visibility:**
   - While signed in as **Eduardo**, open **Money Hub** → **Categories & Types** → add a temporary custom account type (e.g., `Holiday Pot`).
   - Switch to **Monica** and open **Money Hub** → **Categories & Types** (or create-account type selector) and confirm Monica can now see Eduardo's custom account type cleanly with no errors.
4. **Clean Up:** Sign back in as **Eduardo**, delete the `£1.00` test transaction and temporary custom account type, and confirm **Lloyds Joint Current** balance restores cleanly.

### Notes / Limitations

- Ready for **Phase 2, Milestone 2.2** (NestJS `HouseholdModule` & unlocking overly restrictive partner repository filters) upon user confirmation.



---

## 2026-11-30 — Phase 2, Milestone 2.2: Implement `HouseholdModule` & Unlock Partner Repository Filters

### What Was Changed

- Created the `HouseholdModule` vertical slice (`Controller → Service → Repository → Module`) and registered it in `src/app.module.ts`:
  - `src/controllers/household.controller.ts`: Auth-guarded `GET /household`, `POST /household/invite`, `POST /household/accept`, `POST /household/cancel`, and `DELETE /household/unlink`.
  - `src/services/household.service.ts`: Enforces email validation, self-invite prevention, duplicate/conflict checks, recipient/sharer authorization, and canonical partner link/unlink synchronization (`Rule F6`).
  - `src/repositories/household.repository.ts`: Atomically coordinates `profile_shares` (bidirectional accepted), `households` + `household_members` merge/separation (ensuring neither user is ever orphaned without a household), and `account_members` 50/50 joint sync & 100% owner restoration on unlink.
  - `src/module/household.module.ts`: Wires `HouseholdController`, `HouseholdService`, and `HouseholdRepository`.
- Unlocked overly restrictive `.eq('user_id', userId)` filters to rely on verified PostgreSQL RLS:
  - `src/repositories/categories.repository.ts` (`getAll`): partners can now view shared household categories.
  - `src/repositories/transactions.repository.ts` (`update` & `delete`): partners can edit and delete non-private transactions on joint accounts, and `delete` throws `404 NotFoundException` when RLS blocks an unauthorized delete.
  - `src/repositories/savings.repository.ts` (`update`): partners can contribute to `is_shared = true` saving goals.
- Added comprehensive unit test suite `test/unit/household.service.spec.ts` (15 tests).

### Why It Was Changed

- Replaces fragile client-side `profile_shares`-only mutations with a centralized, backend-only canonical household sync API (`Rule 8` & `Rule F6`), preventing half-linked states across `profile_shares`, `households`, `household_members`, and `account_members`.
- Removes stale `.eq('user_id', userId)` clauses in NestJS repositories that were blocking valid partner reads/writes already permitted by verified PostgreSQL RLS policies.

### How It Works

- `GET /household` resolves the authenticated user's canonical household ID, linked partner profile (`id`, `email`, `firstName`, `lastName`, `displayName`), and enriched pending `incomingInvites` / `sentInvites`.
- `POST /household/accept` updates `profile_shares` symmetrically, merges `household_members` into a single canonical household (cleaning up empty single-user households), and syncs 50/50 `joint_owner` memberships on both partners' `is_joint = true` accounts.
- `DELETE /household/unlink` removes all shares between the pair, separates them into two personal households, detaches cross-partner `account_members` rows, and restores 100% ownership on each partner's accounts.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/household.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/household.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/household.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/household.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/household.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/categories.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/transactions.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/savings.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/household.service.spec.ts` (15 tests covering `getHouseholdStatus`, `invitePartner`, `acceptInvite`, `cancelInvite`, `unlinkPartner`, `HouseholdController` routing, and unlocked RLS repository filters on `CategoriesRepository`, `TransactionsRepository`, and `SavingsRepository`).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && npm run lint && npm run build

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: Passed (13/13 suites, 99/99 tests).
- Backend ESLint: Passed (0 errors, 0 warnings); Build (`nest build`): Passed (0 errors).
- Live HTTP smoke test on built `dist/main` (port `3997`) against live Supabase Cloud:
  - `GET /household` as Eduardo → `200` (`partner: Monica`, same `householdId` as Monica)
  - `GET /household` as Monica → `200` (`partner: Eduardo`)
  - `GET /categories` as Monica → `200` (now returns Eduardo's shared `Groceries` & `Dining Out` categories)
  - `PUT /transactions` & `DELETE /transactions` as Monica on Eduardo's shared `Lloyds Joint Current` transaction → `200` (and `404` on non-existent/blocked ID)
  - `PUT /savings` as Monica on Eduardo's `is_shared = true` saving goal → `200` (cleaned up afterward)
- Frontend TypeScript, Jest (6/6 suites, 19/19 tests), and Expo ESLint: Passed (0 errors).

### Frontend Impact

- Existing mobile routes (`GET /categories`, `PUT`/`DELETE /transactions`, `PUT /savings`) keep identical shapes while immediately unlocking shared partner categories, joint transaction editing/deletion, and shared saving goal contributions in **Money Hub** and **Transactions**.
- `SettingsScreen.tsx` continues functioning unchanged until wired to `src/services/household.ts` in Phase 5, Milestone 5.2.

### How to Test This in the Frontend

1. Keep your NestJS backend (`npm run start:dev`) running and open the Finance App in Expo Go or the Android emulator.
2. **Verify Shared Partner Categories:** Sign in as **Monica** → open **Money Hub → Categories & Types** (and tap **+** in **Transactions** to check the Category picker) — confirm **Groceries** and **Dining Out** (created by Eduardo) now appear cleanly!
3. **Verify Joint-Account Transaction Co-Editing & Deletion:**
   - Sign in as **Eduardo** → open **Transactions** → add a temporary `£2.00` **Shared** expense on **Lloyds Joint Current** (note: `Joint Co-Edit Test`).
   - Switch to **Monica** (via **Settings → Sign Out**) → open **Transactions**, tap `Joint Co-Edit Test`, edit its note, save, and confirm it updates cleanly; then delete it and confirm deletion succeeds with **Lloyds Joint Current** balance restored.
4. **Verify Shared Saving Goal Contribution:**
   - As **Eduardo**, open **Money Hub → Savings**, create a temporary **Shared** goal (e.g., `Test Holiday`, target `£500`, current `£100`).
   - Switch to **Monica**, open **Money Hub → Savings**, add a contribution (e.g., update to `£150`), and confirm it saves cleanly without a permission error. Then sign back in as Eduardo and delete the temporary goal.

### Notes / Limitations

- Ready for **Phase 2, Milestone 2.3** (Atomic `TransactionsService` Partner Splits, Payer Defaults & Refunds) upon confirmation.



---

## 2026-11-30 — Phase 2, Milestone 2.3: Atomic `TransactionsService` Partner Splits, Payer Defaults & Refunds

### What Was Changed

- Created and pushed forward Supabase migration `supabase/migrations/20261130171406_refund_trigger_and_atomic_allocations_rpc.sql` (`24/24` synced on live Supabase Cloud):
  - Updated `public.update_account_balance()` so `type IN ('income', 'refund')` credits `account_id` on `INSERT` and reverses cleanly on `UPDATE`/`DELETE`.
  - Updated `public.verify_transaction_allocations_total()` to enforce deferred allocation sum conservation on both `'expense'` and `'refund'` (`Rule F2`).
  - Added `public.replace_transaction_allocations(p_transaction_id uuid, p_allocations jsonb)` (`SECURITY INVOKER SET search_path = public`) so allocation replacements execute atomically inside one SQL transaction while fully enforcing caller RLS.
- Added pure split & payer utility `src/utils/transaction-splits.util.ts` (`toPositiveMinorUnits`, `resolvePaidById`, `computeTransactionAllocations`, `scaleExistingAllocations`) supporting `'mine' | 'equal_split' | 'partner' | 'custom'` with deterministic odd-penny assignment (`Rule F2`), joint vs personal `paid_by_id` defaults (`Rule F3`), and strict rejection of partner splits on `scope = 'private'` items (`Rule F5`).
- Upgraded `TransactionsRepository`, `TransactionsService`, and `TransactionsModule` so `POST /transactions` and `PUT /transactions` always set `created_by_id`, resolve `paid_by_id`, atomically write/replace/scale `transaction_allocations` (rolling back on error), and strip non-column split parameters before DB writes.
- Added `type = 'refund'` netting (and `'transfer'` exclusion) in `DashboardSummaryService` (monthly expenses, per-category budget spend, and symmetric Couple Ledger debt) and `AnalyticsService` (`my_share`, `household`, and `combined`, clamping net expenses `>= 0` and dropping zero/negative chart slices).
- Added unit tests in `test/unit/transactions-splits.spec.ts` (9 tests) and updated `test/unit/transactions.service.spec.ts`.

### Why It Was Changed

- Previously `POST /transactions` never created `transaction_allocations` rows or set `created_by_id`/`paid_by_id`, meaning new expenses could fail `NOT NULL` constraints or appear as `£0` in Dashboard Safe-to-Spend, Analytics `my_share`, and Couple Ledger debt.
- Previously `update_account_balance()` treated refunds as expenses (subtracting instead of crediting), and `PUT /transactions` could not atomically replace split allocations without triggering the deferred sum constraint mid-delete.

### How It Works

- On `POST /transactions`: validates account access and split math first, inserts the transaction with `created_by_id` & resolved `paid_by_id` (`null` on `is_joint = true`, owner on personal accounts), and atomically writes `transaction_allocations` via `replace_transaction_allocations` (deleting the created transaction if allocation persistence fails).
- On `PUT /transactions`: preserves allocations on metadata-only edits (`note`, `category_id`, `date`), proportionally scales existing splits when only `amount` changes, and atomically replaces splits via `replace_transaction_allocations` when `allocation_mode`, `allocations`, `type`, or `scope` change.
- On `type = 'refund'`: credits the bank account via DB trigger and subtracts the allocated refund from monthly spend, category budgets, Couple Ledger debt, and Analytics charts instead of counting as income.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261130171406_refund_trigger_and_atomic_allocations_rpc.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/transaction-splits.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/transactions-splits.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/transactions.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/transactions.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/transactions.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/analytics.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/transactions.service.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/transactions-splits.spec.ts` (9 comprehensive tests covering payer defaults, `mine`/`equal_split` odd penny/`partner`/`custom`, private-split rejection, proportional amount scaling, rollback on RPC failure, metadata-only update preservation, and refund netting in Dashboard & Analytics).
- Updated `test/unit/transactions.service.spec.ts` to match `UserRepository` injection and atomic allocation persistence.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
supabase db push --dry-run && supabase db push --yes && supabase migration list
npm test && npm run lint && npm run build

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Supabase Cloud migration push & sync: `24/24` migrations synced cleanly.
- Backend Jest: Passed (14/14 suites, 108/108 tests); ESLint: 0 errors; Build: 0 errors.
- Live built-server HTTP smoke test (`PORT=3996` against live Supabase Cloud):
  - `CHECK_1_ODD_PENNY_SPLIT: PASS` (`£10.01` `equal_split` → `501p` Eduardo + `500p` Monica, Couple Ledger `+£5.00`)
  - `CHECK_2_ATOMIC_PUT_PARTNER: PASS` (`PUT` to `£20.00` `partner` atomically replaced allocations via RPC, Couple Ledger `+£20.00`)
  - `CHECK_3_REFUND_CREDIT_AND_DEBT_NET: PASS` (`£4.00` `refund` `equal_split` credited `HSBC Main` `+£4.00` and netted Couple Ledger `-£2.00` → `+£18.00`)
  - `CHECK_4_BALANCE_RESTORED: PASS` (cleaned up temp rows, exact balance restored)
- Frontend TypeScript, Jest (6/6 suites, 19/19 tests), and Expo ESLint: Passed (0 errors).

### Frontend Impact

- Existing `TransactionForm.tsx` calls stay 100% backwards compatible and now automatically create proper `transaction_allocations` rows:
  - Creating an expense on **Lloyds Joint Current** automatically sets `paid_by_id = null` and splits 50/50 between Eduardo & Monica (with zero personal Couple Ledger debt!).
  - Creating an expense on **HSBC Main** automatically sets `paid_by_id = Eduardo` and 100% Eduardo allocation.
  - Phase 6 (`Milestone 6.1`) will add the interactive Split/Payer/Refund UI controls directly onto `TransactionForm.tsx`.

### How to Test This in the Frontend

1. Open the Finance App on your phone (Expo Go) or Android emulator (`npm run start:dev` already auto-reloaded).
2. **Verify Joint Account Automatic 50/50 Split:**
   - Sign in as **Eduardo** → open **Transactions** → tap **+** → add a temporary `£10.01` expense on **Lloyds Joint Current** under **Groceries**.
   - Open **Dashboard**: confirm **Expenses** increased by **`£5.01`** (Eduardo's deterministic odd-penny share!) while **Couple Ledger** stayed **`£0.00`** (funded from joint pool!).
   - Open **Analytics**: switch between **My Share** (`£5.01`) and **Household / Combined** (`£10.01`) to confirm split allocations appear cleanly.
3. **Verify Amount Edit Scaling:**
   - Return to **Transactions**, edit that `£10.01` expense to `£20.00`, and save — confirm it saves cleanly without any database constraint error and **Dashboard** / **Analytics** update immediately (`£10.00` My Share, `£20.00` Combined).
4. **Clean Up:** Delete the temporary test transaction and confirm **Lloyds Joint Current** balance and **Dashboard** expenses return to normal.

### Notes / Limitations

- Completes all of **Phase 2** (`Milestones 2.1–2.3`) in `../finance-app/DOCS/PRD.md`.
- Ready for **Phase 3, Milestone 3.1** (Database Migration for Transfers & Settlement Account Links) upon confirmation.
