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

## 2026-11-30 — Add Mac mini Wi-Fi (`192.168.1.50`) Ollama Profile to Backend `.env`

### What Was Changed

- Added commented `# OLLAMA_URL=http://192.168.1.50:11434/api/generate` (`en1` Wi-Fi) alongside `en0` Ethernet (`192.168.1.50`) in `/Users/eduardobrito/Desktop/finance-app-backend/.env`, paired with updating `finance-app/.env` to `http://192.168.1.50:3000`.

### Why It Was Changed

- Mac mini Wi-Fi (`en1`) is on `192.168.1.50`, separate from Ethernet (`en0: 192.168.1.50`).

### How It Works

- NestJS already listens on `0.0.0.0:3000`, so `http://192.168.1.50:3000` is immediately reachable from devices on the Wi-Fi subnet.

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/.env`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`

### Tests Added or Updated

- None required (`.env` profile update only).

### Tests Run

```bash
curl -s -m 2 -w " HTTP %{http_code}\n" http://192.168.1.50:3000/
```

### Verification Result

- Confirmed `Hello World! HTTP 200` on `192.168.1.50:3000`.

### Frontend Impact

- Restores local Wi-Fi login from physical mobile phone.

### How to Test This in the Frontend

1. Restart Expo (`REACT_NATIVE_PACKAGER_HOSTNAME=192.168.1.50 npx expo start -c`).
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



---

## 2026-12-01 — Audit Both Repos & Merge Forward-Looking Financial Planning, Forecasting & Debt Management Spec Into Unified Master PRD (`../finance-app/DOCS/PRD.md`)

### What Was Changed

- Audited both `finance-app-backend` and `finance-app` against all 20 sections of the Financial Planning, Cash Flow Forecasting, Debt Management, Balance Transfer Simulator, Financial Calendar, Temporary Holiday Budgets, UK Bank Statement Import (HSBC/Chase/Revolut), What-If Simulator, Calm Alerts, and AI Planning Copilot specification.
- Merged all 10 required audit deliverables (implemented state assessment, gap analysis, existing financial math & architecture risks, conflict resolution against the prior PRD, additive SQL schema extensions, REST API contract proposal, 5-tab frontend integration plan, unified Phases 0–14 roadmap preserving completed Phases 0–2 `[x]`, effort estimates, and Section 19 exact-penny acceptance test fixtures) into `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`.
- No application source code was modified (awaiting user approval before starting Phase 3).

### Why It Was Changed

- Establishes a single unified, conflict-free roadmap combining the completed Couples + Local-First AI foundation with forward-looking deterministic financial planning, forecasting, debt management, and UK bank statement imports.

### How It Works

- Specification & architecture audit update only; preserves all completed Phases 0–2 work and Local-First AI hardware targets while resolving prior conflicts (replacing the arbitrary 0–100 `Budget Health Score`, separating `agreed_responsibility` from `reimbursable_split` partner debt, adding Payday-Cycle mode alongside Calendar Month, and eliminating LLM dependency from core Dashboard loading).

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- None required (documentation & audit deliverable only; zero source files modified).

### Tests Run

- Verified exact integer-pence arithmetic for all 8 Section 19 acceptance assertions (`£866.73`, `£1,573.27`, `£873.27`, `£373.27`, `+£127.23` Personal / `+£227.23` Household Aug 2027, `£1,213.27`, and `£613.27` holiday budget).

### Verification Result

- Confirmed `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` merges all 20 sections + all 10 audit deliverables cleanly with zero competing plans and zero exposed secrets.

### Frontend Impact

- None yet (specification-only; existing 5-tab navigation shell is explicitly preserved).

### How to Test This in the Frontend

1. Open and review `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md` — verify Sections 2 (Audit, Gap Analysis & Conflicts), 4 (Schema & Active AI Models), 5 (API & 5-Tab Frontend Mapping), 6 (Unified Phases 0–14 Roadmap with Effort Estimates), and 7.2 (Section 19 Acceptance Scenario numbers).
2. Confirm existing mobile screens (**Dashboard**, **Money Hub**, **Transactions**, **Analytics**, **Settings**) continue running unchanged while awaiting approval to begin **Phase 3, Milestone 3.1**.

### Notes / Limitations

- Per Section 20, no source code will be modified until you approve the merged PRD / roadmap and confirm starting **Phase 3, Milestone 3.1**.


---

## 2026-12-01 — Phase 3, Milestone 3.1: Schema Migration for Transfers, Settlements, Account Purposes & Responsibility Modes

### What Was Changed

- Created forward migration `supabase/migrations/20261201114500_transfers_settlements_account_purposes_responsibility.sql` (applied live on Supabase Cloud `your-supabase-project-ref`):
  - Extended `public.accounts` with `account_purpose` (`spending | savings | emergency_fund | credit_card | investment`), `credit_limit_minor`, `overdraft_limit_minor`, and `institution` (`hsbc | chase | revolut | lloyds | monzo | other`), plus CHECK constraints and legacy `type` backfill.
  - Extended `public.transactions` with `transfer_to_account_id`, `linked_recurring_id`, `responsibility_type` (`personal | agreed_responsibility | reimbursable_split`), `status` (`pending | posted`), `merchant_normalized`, and `import_fingerprint`, plus self-transfer guard, partial unique fingerprint index, supporting partial indexes, and backwards-compatible backfill of pre-existing cross-partner split transactions to `reimbursable_split`.
  - Extended `public.settlements` with `to_account_id` and `note`, distinct accounts CHECK constraint, household-scoped INSERT RLS policy, and DELETE RLS policy.
  - Added `SECURITY DEFINER` helper `public.can_access_account(target_account_id uuid, usr_id uuid)` and updated `transactions` INSERT/UPDATE `WITH CHECK` policies to block transfers targeting unauthorized accounts.
  - Upgraded `public.update_account_balance()` so only `status = 'posted'` transactions adjust balances, `type = 'transfer'` debits `account_id` and credits `transfer_to_account_id` (reversing cleanly on `UPDATE`/`DELETE` and `pending ↔ posted` flips), and `type IN ('income', 'refund')` continues crediting `account_id`.
- Disambiguated PostgREST `transactions → accounts` FK embeds (`accounts!account_id(name)` + `transfer_to_account:accounts!transfer_to_account_id(name)`) in `src/repositories/transactions.repository.ts` and `src/services/dashboard.service.ts` to prevent `PGRST201` ambiguity.
- Added transfer destination, `responsibility_type`, and `status` validation to `src/services/transactions.service.ts`.
- Updated `supabase/config.toml` (`[inbucket]` → `[local_smtp]`) for Supabase CLI v3 compatibility.

### Why It Was Changed

- To provide the database and trigger foundation for internal account transfers, account purpose classification, pending vs posted transactions, agreed-responsibility vs reimbursable-split couples accounting (`Rule F3`), and idempotent UK bank statement imports (`Rule F12`) without breaking any existing PostgREST queries.

### How It Works

- `update_account_balance()` evaluates `status = 'posted'` on `INSERT`, `UPDATE`, and `DELETE`; posted transfers atomically debit `account_id` and credit `transfer_to_account_id` while `sync_account_balance_minor_trigger` keeps `balance_minor` synchronized on both accounts.
- `TransactionsService` validates `responsibility_type`, `status`, distinct transfer source/destination accounts, and accessible destination accounts before writing; `can_access_account()` enforces the same guard in PostgreSQL RLS.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261201114500_transfers_settlements_account_purposes_responsibility.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/transfers-schema-migration.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/transactions.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/transactions.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/config.toml`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/transactions.service.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/transfers-schema-migration.spec.ts` (5 migration assertions).
- Expanded `test/unit/transactions.service.spec.ts` (+7 tests covering valid transfers, self-transfer rejection, inaccessible destination rejection, non-transfer destination rejection, invalid `responsibility_type`/`status`, transfer→expense clearing, and destination-only updates).

### Tests Run

```bash
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 7 live HTTP/DB smoke checks on port 3995 against Supabase Cloud (your-supabase-project-ref)
```

### Verification Result

- Backend Jest: **15/15 suites, 120/120 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud smoke checks: **7/7 PASS** (`GET /transactions` & `/dashboard/summary` HTTP 200 with zero `PGRST201`, new `accounts` columns live, transfer INSERT `-£25`/`+£25`, UPDATE `£25→£40` exact net `-£40`/`+£40`, `posted→pending` reversal, partner-private destination blocked HTTP 404, exact balance restoration).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **6/6 suites / 19 tests passed**, `expo lint` **0 errors**.

### Frontend Impact

- Fully backwards compatible: existing `GET /accounts`, `GET /transactions`, and `GET /dashboard/summary` responses preserve exact existing keys (`accounts: { name }`, balances, totals) while returning new additive fields ready for Phases 10–11 UI controls.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`) and open the Expo Finance App signed in as **Eduardo**.
2. Open the **Dashboard** tab and confirm your account balances, Safe-to-Spend figure, and **Recent Transactions** (including account names like `HSBC Main` and `Lloyds Joint Current`) load cleanly with no error banner.
3. Open the **Transactions** tab and scroll through your transaction list — confirm every row still displays its account name and category icon (verifying the PostgREST FK disambiguation works end-to-end).
4. Open **Money Hub → Accounts** and verify all personal and joint accounts render with accurate `£` balances.
5. Add a small test expense (e.g., `£5.00`) from `HSBC Main`, confirm the balance drops by `£5.00` immediately, then delete that test expense and confirm the balance restores to the exact starting amount.
6. Test an edge case by verifying that private accounts owned by your partner do not appear as available transfer targets or in your account list.

### Notes / Limitations

- Dedicated UI controls for internal transfers, account purposes, pending status toggles, and responsibility modes will be wired in **Phase 10–11** once the Phase 3–9 backend engines are complete.


---

## 2026-12-01 — Phase 3, Milestone 3.2: `SettlementsModule` & Agreed-Responsibility Debt Guard (`Rule F3`)

### What Was Changed

- Built the `SettlementsModule` vertical slice (`src/repositories/settlements.repository.ts`, `src/services/settlements.service.ts`, `src/controllers/settlements.controller.ts`, `src/module/settlements.module.ts`) and registered it in `src/app.module.ts`:
  - `GET /settlements`: returns caller's visible household settlements ordered by `settled_at DESC`, enriched with decimal `amount` (`amount_minor / 100`).
  - `POST /settlements`: records a full or partial Couple Ledger settlement between linked household partners with strict household/participant validation, positive integer-pence enforcement (`amount` or `amount_minor`), optional verified `from_account_id` → `to_account_id` bank balance transfer, and full compensating rollback if a transfer write fails.
  - `DELETE /settlements?id=`: deletes an authorized settlement under PostgreSQL RLS (`404` if missing/unauthorized) and reverses any linked `from_account_id` / `to_account_id` balance changes.
- Enforced **Rule F3** in `src/services/dashboard-summary.service.ts`: ONLY `responsibility_type === 'reimbursable_split'` expenses/refunds accrue or net Couple Ledger debt (`agreed_responsibility` bills like rent/utilities/groceries and `personal` expenses accrue `£0.00` partner debt).
- Added backwards-compatible `responsibility_type` defaulting in `src/services/transactions.service.ts`: when callers omit `responsibility_type` on personal-paid partner splits (`paid_by_id !== null` with a non-zero partner allocation), it defaults to `'reimbursable_split'` while ALWAYS preserving explicit `'agreed_responsibility'` or `'personal'`.

### Why It Was Changed

- Couples who divide household bills by agreed responsibility (e.g., one partner pays rent while the other pays council tax, utilities, and groceries) must never accrue fake partner debt (`Rule F3`), while explicit reimbursable splits need a clean, auditable `Settlements` API that can optionally move money between bank accounts and reverse cleanly if deleted.

### How It Works

- `SettlementsRepository` performs all `settlements` reads/inserts/deletes through the request-scoped RLS client (`SupabaseService`) and verifies account ownership/co-ownership (`accounts.user_id` or `account_members`) before adjusting integer-pence balances (`sync_account_balance_minor_trigger` keeps `balance_minor` synchronized automatically).
- `DashboardSummaryService` filters Couple Ledger accruals strictly to `tx.responsibility_type === 'reimbursable_split'` and nets recorded `settlements` symmetrically.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/settlements.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/settlements.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/settlements.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/settlements.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/settlements.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/transactions.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/transactions-splits.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Created `test/unit/settlements.service.spec.ts` (8 tests covering `GET/POST/DELETE`, bank transfer + rollback, validation rejections, and Rule F3 `£0` debt guard for partner `£1,200` rent + user `£710.73` bills vs `£50` reimbursable dinner cleared by settlement).
- Updated `test/unit/transactions-splits.spec.ts` (+1 test verifying omitted `responsibility_type` auto-defaulting vs explicit `agreed_responsibility` preservation, plus `responsibility_type: 'reimbursable_split'` on the split refund fixture).

### Tests Run

```bash
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live HTTP/DB smoke checks on port 3994 against Supabase Cloud (your-supabase-project-ref)
```

### Verification Result

- Backend Jest: **16/16 suites, 129/129 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud smoke checks: **4/4 PASS** (agreed-responsibility bill adds `£0` debt, reimbursable 50/50 `£30` split adds `+£15` debt, `POST` & `GET /settlements` transfers `£15` `Monzo Private → HSBC Main` and clears debt, `DELETE /settlements?id=` reverses both balances and restores exact baseline).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **6/6 suites / 19 tests passed**, `expo lint` **0 errors**.

### Frontend Impact

- Strictly additive backend API (`GET/POST/DELETE /settlements`) + accurate `partnerDebt.netOwedToMe` on `GET /dashboard/summary`; zero breaking changes to existing Expo screens. `SettleUpModal.tsx` will wire directly to `/settlements` in Phase 10, Milestone 10.1.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`) and open the Expo Finance App signed in as **Eduardo**.
2. Open the **Dashboard** tab and inspect the **Partner / Couple Ledger** card — confirm it loads cleanly with Monica's name and shows no unexpected debt from personal or agreed household bills.
3. Add a normal personal expense (e.g., `£10.00` from `HSBC Main`) on the **Transactions** tab and return to **Dashboard** — verify `partnerDebt` does not increase (`£0.00` change) and delete the test expense afterward.
4. Check **Money Hub → Accounts** and verify `HSBC Main` and `Lloyds Joint Current` balances remain accurate and unaffected.
5. *(Optional API check before Phase 10 UI)* While logged in, test recording and deleting a `£15.00` settlement via `POST /settlements` and `DELETE /settlements?id=` and pull-to-refresh the **Dashboard** to see the Couple Ledger balance update and restore immediately.

### Notes / Limitations

- The dedicated **Settle Up** modal (`SettleUpModal.tsx`) and `Responsibility` selector (`Personal | Agreed Responsibility | Reimbursable Split`) in `TransactionForm.tsx` will be added in **Phase 10–11**.


---

## 2026-12-01 — Phase 3, Milestone 3.3: Transfers Exclusion, Non-Spendable Account Protection & Optional `GET /household/joint-topup`

### What Was Changed

- Created shared deterministic utility `src/utils/account-eligibility.util.ts` implementing:
  - `isAccountEligibleForSafeToSpend()`: strictly excludes `emergency_fund`, `credit_card`, `investment`, `savings`, legacy `credit`/`credit_card`/`savings`/`investment`/`isa` types, and `included_in_safe_to_spend === false` from disposable Safe-to-Spend cash (`Rules F5 & F8`).
  - `getAllocatedAccountBalanceMinor()`: scales actual cash `balance_minor` in integer pence without ever counting `credit_limit_minor` or `overdraft_limit_minor` headroom as disposable cash (while preserving negative overdrawn balances accurately).
  - `normalizeRecurringToMonthlyMinor()` and `calculateJointTopUpSplit()`: exact integer-pence normalization and `equal` / `percentage` / `fixed` (`£`) couple contribution split calculations.
- Updated `src/repositories/accounts.repository.ts` to select `account_purpose`, `credit_limit_minor`, `overdraft_limit_minor`, `institution`, and `is_joint`, and updated `src/services/accounts.service.ts` to validate those fields and automatically set `included_in_safe_to_spend: false` for non-spending account purposes when omitted.
- Updated `src/services/dashboard-summary.service.ts` and `src/services/dashboard.service.ts` to use `isAccountEligibleForSafeToSpend`, return non-breaking `excludedNonSpendableBalance`, and label `transfer` / `settlement` transactions accurately in AI prompts while excluding them from income/expenses (`Rule F5`).
- Updated `src/services/analytics.service.ts` to keep `transfer` & `settlement` strictly excluded while adding a personal `income` fallback in `my_share` mode (since income rows carry empty allocations).
- Added optional `GET /household/joint-topup` across `src/repositories/household.repository.ts`, `src/services/household.service.ts`, and `src/controllers/household.controller.ts` supporting `mode=equal|percentage|fixed`, `myPercentage`, `myFixedAmount`, `partnerFixedAmount`, `month`, `year`, and `includeExistingBalance=true|false`, while enforcing `Rule F6` (`scope <> 'private' AND is_hidden = false`) on joint transactions and excluding non-spendable joint emergency pots.

### Why It Was Changed

- Moving money between current/savings accounts must never inflate income or expenses (`Rule F5`); emergency savings, credit limits, and overdraft headroom must never appear as Safe-to-Spend cash (`Rule F8`); and couples who use a joint spending account need a deterministic calculator supporting equal, percentage, and fixed-amount contributions.

### How It Works

- `DashboardSummaryService` and `DashboardService` route every account through `isAccountEligibleForSafeToSpend` and `getAllocatedAccountBalanceMinor`, separating spendable balances from protected/non-spendable balances.
- `HouseholdService.getJointTopUp` sums spendable joint balances, normalizes active joint recurring bills into monthly integer pence, computes visible current-month joint spend (netting refunds), and splits recommended top-ups without floating-point drift.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/account-eligibility.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/transfers-and-joint-topup.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/accounts.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/accounts.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/analytics.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/household.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/household.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/household.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/transfers-and-joint-topup.spec.ts` (11 unit tests covering account eligibility, credit/overdraft limit protection, recurring frequency normalization, equal/percentage/fixed joint splits, `AccountsService` guardrails, `DashboardSummaryService` & `AnalyticsService` transfer/emergency exclusions, and `HouseholdService.getJointTopUp`).

### Tests Run

```bash
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 3 live HTTP/DB smoke checks on port 3993 against Supabase Cloud (your-supabase-project-ref)
```

### Verification Result

- Backend Jest: **17/17 suites, 140/140 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud smoke checks: **3/3 PASS** (`GET /household/joint-topup` equal/percentage/fixed live with Monica & `Lloyds Joint Current`, temporary `emergency_fund` + `£100` transfer excluded across Dashboard & Analytics with `safeToSpendBalance` accurately reduced by `-£100` when cash moves into emergency savings, and exact restoration after cleanup).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **6/6 suites / 19 tests passed**, `expo lint` **0 errors**.

### Frontend Impact

- Strictly backwards compatible: existing `Dashboard`, `Analytics`, and `Money Hub → Accounts` screens automatically benefit from protected Safe-to-Spend balances (excluding savings/credit/emergency accounts) and accurate `my_share` income in Analytics. Optional `JointTopUpCard.tsx` will consume `GET /household/joint-topup` in Phase 10, Milestone 10.1.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`) and open the Expo Finance App signed in as **Eduardo**.
2. Open **Money Hub → Accounts**, tap **+ Add Account**, and create a test account with type **savings** (e.g., `£500.00` balance).
3. Switch to the **Dashboard** tab and pull-to-refresh — verify that **Total Balance** reflects your new savings balance (`+£500.00`), while **Safe to Spend** does **NOT** increase by `£500.00` (proving savings/emergency pots are protected from disposable cash).
4. Delete the temporary test savings account in **Money Hub → Accounts** and verify **Dashboard** balances return to normal.
5. Open the **Analytics** tab, switch between **My Share**, **Household**, and **Combined**, and verify that income and spending charts load cleanly without error banners and never inflate totals from internal transfers.

### Notes / Limitations

- Dedicated UI controls for account purposes (`Spending | Savings | Emergency Fund | Credit Card`), `JointTopUpCard.tsx`, and transfer creation are scheduled for **Phases 10–11**.


---

## 2026-12-01 — Phase 4, Milestone 4.1: `income_sources` Schema & UK Weekend/Bank-Holiday-Aware Payday-Cycle Calculator

### What Was Changed

- Created forward migration `supabase/migrations/20261201143500_income_sources_and_payday_cycle_preferences.sql` (applied live on Supabase Cloud `your-supabase-project-ref`):
  - Extended `public.profiles` with `payday_weekend_adjustment` (`none | previous_working_day | next_working_day`) and `reporting_cycle_mode` (`payday | calendar`) with CHECK constraints.
  - Created `public.income_sources` (`expected_amount_minor BIGINT > 0`, `frequency`, `payday_day 1..31`, `weekend_adjustment`, `next_expected_date`, `is_primary`, `is_household_visible DEFAULT false`, `is_active`) with strict PostgreSQL RLS keeping partner salaries private unless explicitly opted in (`Rule F4`) and guarding `account_id` via `can_access_account()`.
- Created deterministic `src/utils/payday-cycle.util.ts` (`Rule F9`):
  - Algorithmic England & Wales UK Bank Holidays for any year (`getUkBankHolidays(year)` — New Year's Day + substitute, Good Friday & Easter Monday via Gregorian Computus, Early May, Spring, Summer, Christmas & Boxing Day UK weekend substitutes).
  - Working-day shift (`previous_working_day` / `next_working_day`), dual-mode cycle bounds (`payday` e.g. `4th → 4th` vs `calendar` `1st → 1st`), manual `next_expected_date` override support, and `daysUntilPayday = 0` / `paydayProgress = 1.0` on payday itself.
- Built the `IncomeSourcesModule` vertical slice (`src/repositories/income-sources.repository.ts`, `src/services/income-sources.service.ts`, `src/controllers/income-sources.controller.ts`, `src/module/income-sources.module.ts`, wired in `src/app.module.ts`):
  - `GET /income-sources` (personal-only by default; optional `?includeHousehold=true`), `GET /income-sources/cycle` (optional `?mode=payday|calendar&date=YYYY-MM-DD`), `POST /income-sources`, `PUT /income-sources?id=`, and `DELETE /income-sources?id=`.
- Extended `UserRepository`, `UserService`, and `UserController` (`PUT /user/profile`) to validate and persist `payday_day`, `minimum_safe_buffer`, `payday_weekend_adjustment`, and `reporting_cycle_mode`.
- Refactored `DashboardSummaryService.calculatePaydayMetrics` to delegate cleanly to `PaydayCycleUtil`, honoring `profile.payday_weekend_adjustment`.

### Why It Was Changed

- Enables UK payday-based spending cycles (e.g., `4th → 4th` shifted cleanly around weekends and Easter/May/August/Christmas Bank Holidays), multiple configurable income sources with manual expected-date overrides, and strict partner-salary privacy (`Rule F4` & `Rule F9`).

### How It Works

- `PaydayCycleUtil` computes all dates purely in `Date.UTC` (zero BST/GMT drift), checking England & Wales bank holidays dynamically across year boundaries.
- `IncomeSourcesService` enriches every source with decimal `expected_amount` and normalized `monthly_equivalent`, demotes any prior primary source when a new primary is set, and powers `GET /income-sources/cycle` with automatic fallback to `profiles.payday_day`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261201143500_income_sources_and_payday_cycle_preferences.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/payday-cycle.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/income-sources.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/income-sources.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/income-sources.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/income-sources.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/payday-cycle.util.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/income-sources.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/user.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/user.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/user.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/payday-cycle.util.spec.ts` (8 tests covering 2026/2027 UK Bank Holidays, Easter weekend `4 April 2026 → 2 April / 7 April` shifts, Early May Bank Holiday shifts, `4th → 4th` payday cycles, manual overrides, calendar-month mode, and frequency next-date computation).
- Added `test/unit/income-sources.service.spec.ts` (6 tests covering SQL migration assertions, CRUD, primary demotion, manual override cycle preview, and `UserService.updateProfile` validation).

### Tests Run

```bash
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live HTTP/RLS smoke checks on port 3992 against Supabase Cloud (your-supabase-project-ref)
```

### Verification Result

- Backend Jest: **19/19 suites, 154/154 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud smoke checks: **5/5 PASS** (`PUT /user/profile` cycle preferences, `POST /income-sources` `£2,440` salary, Monica RLS privacy block when `is_household_visible=false`, manual `next_expected_date` override + payday/calendar cycle previews + Personal isolation + partner DELETE block, and clean profile restoration).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **6/6 suites / 19 tests passed**, `expo lint` **0 errors**.

### Frontend Impact

- Strictly additive REST endpoints (`GET/POST/PUT/DELETE /income-sources`, `GET /income-sources/cycle`) and additive optional fields on `GET/PUT /user/profile`; zero breaking changes to existing Expo screens. Settings (`Milestone 10.2`) and Calendar (`Milestone 11.1`) will wire directly into these endpoints.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`) and launch the Expo Finance App signed in as **Eduardo**.
2. Tap the **Settings** icon in the header, verify your existing **Payday Day** and **Minimum Safe Buffer** still load and save cleanly (`PUT /user/profile`), and test saving a payday day like `4` (then restore your preferred day).
3. Return to the **Dashboard** tab and pull-to-refresh — confirm the **Days Until Payday** countdown and progress bar update immediately and accurately match your saved payday day with no error banners.
4. Test an edge case by entering an invalid payday day (or restoring your payday to today's day of the month) and confirming the **Dashboard** displays `0` days remaining on payday itself.

### Notes / Limitations

- UI controls for selecting `Weekend Adjustment` (`None | Previous Working Day | Next Working Day`), `Reporting Cycle Mode` (`Payday | Calendar`), and managing multiple **Income Sources** will be added in **Phase 10.2** & **Phase 11.1**.


---

## 2026-12-01 — Phase 4, Milestone 4.2: Shared Budgets & Temporary Holiday Monthly Budget Overrides (`temporary_budget_plans`)

### What Was Changed

- Created forward migration `supabase/migrations/20261201163500_shared_budgets_and_temporary_budget_plans.sql` (applied live on Supabase Cloud `your-supabase-project-ref`):
  - Extended `public.budgets` with `is_shared BOOLEAN NOT NULL DEFAULT false` and `expense_kind TEXT NOT NULL DEFAULT 'variable' CHECK (expense_kind IN ('fixed', 'variable'))`, replacing the legacy owner-only RLS policy with household shared-budget SELECT/UPDATE RLS while keeping personal budgets private and deletes owner-only.
  - Created `public.temporary_budget_plans` and `public.temporary_budget_items` with non-recursive `SECURITY DEFINER` RLS helper `public.can_access_temporary_budget_plan()` and strict date/amount CHECK constraints.
- Upgraded `BudgetsModule` (`src/repositories/budgets.repository.ts`, `src/services/budgets.service.ts`, `src/controllers/budgets.controller.ts`):
  - Removed redundant `.eq('user_id', userId)` filters on `getAll` / `update` so PostgreSQL RLS governs shared partner budgets, added optional `?month=&year=` filtering, validated `is_shared` & `expense_kind`, and extended `fetchActiveBudgets()` for Milestone 4.3 Safe-to-Spend v2.
- Built deterministic integer-pence holiday affordability engine `src/utils/temporary-budget.util.ts` (`calculateTemporaryBudgetAffordability`) and the `TemporaryBudgetsModule` vertical slice (`src/repositories/temporary-budgets.repository.ts`, `src/services/temporary-budgets.service.ts`, `src/controllers/temporary-budgets.controller.ts`, `src/module/temporary-budgets.module.ts`, registered in `src/app.module.ts`):
  - `GET/POST/PUT/DELETE /temporary-budgets` (atomic plan + items creation with rollback on item failure, GBP decimal + minor-unit support).
  - `GET /temporary-budgets/:id/affordability` (derives live expected income, fixed commitments without double-counting overlapping recurring categories, unreplaced standard variable budgets, temporary overrides, protected savings & safety buffer, expandable `breakdown[]`, and `standardBudgetsModified: false` per `Rule F11`).

### Why It Was Changed

- Allows couples to share monthly category budgets (`is_shared = true`) while keeping personal budgets private, and lets users plan abnormal/holiday months (e.g., overriding UK groceries/fuel while travelling abroad) and calculate exact affordable holiday budgets without altering standard monthly budgets (`Rule F11`).

### How It Works

- `calculateTemporaryBudgetAffordability()` executes strictly in integer pence (`bigint` minor units), excluding replaced standard variable categories (`replaces_standard_category = true`), subtracting fixed commitments + travel bills + temporary overrides to yield `availableBeforeSavingsAndHoliday`, then subtracting savings & safety buffer to yield `availableHolidayBudget` and `remainingHolidayHeadroom` against `holiday_expense` items.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261201163500_shared_budgets_and_temporary_budget_plans.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/temporary-budget.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/temporary-budgets.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/temporary-budgets.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/temporary-budgets.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/temporary-budgets.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/temporary-budgets.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/budgets.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/budgets.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/budgets.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/temporary-budgets.service.spec.ts` (8 tests covering SQL migration assertions, **Section 19 Exact-Penny Holiday Acceptance Checks 7 & 8** [`£1,213.27` before savings/holiday and `£613.27` available holiday budget], affordable vs over-budget holiday expenses, item rollback on failure, live derivation without double-counting, and `BudgetsService` validation).

### Tests Run

```bash
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live HTTP/RLS smoke checks on port 3991 against Supabase Cloud (your-supabase-project-ref)
```

### Verification Result

- Backend Jest: **20/20 suites, 162/162 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud smoke checks: **4/4 PASS** (shared budget RLS private hidden / shared visible & editable by Monica, Section 19 live Holiday Affordability `£1,213.27` & `£613.27` + private plan RLS, shared holiday plan + `£98.27` headroom after `£515` planned holiday spend, and `Rule F11` confirming standard `GET /budgets` remained 100% untouched).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **6/6 suites / 19 tests passed**, `expo lint` **0 errors**.

### Frontend Impact

- Strictly backwards compatible: existing `GET/POST/PUT /budgets` calls continue working seamlessly on `BudgetsTab.tsx` while returning additive `is_shared` and `expense_kind` fields, and `TemporaryBudgetsModule` endpoints are ready for Phase 10, Milestone 10.4 (`BudgetsTab` Shared toggle & Holiday Override Planner).

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`) and launch the Expo Finance App signed in as **Eduardo**.
2. Open **Money Hub → Budgets** and confirm your existing monthly category budgets (e.g., Groceries, Dining Out) load cleanly with no error banner.
3. Tap to edit a budget amount (e.g., temporarily adjust Groceries by `£10`, save, then restore the original value) and confirm the update persists smoothly through the upgraded `PUT /budgets` endpoint.
4. Sign in as **Monica** and open **Money Hub → Budgets** — confirm Eduardo's personal budgets (`is_shared = false`) do **not** appear in her list, while any budget marked `is_shared = true` appears cleanly in both partners' budget views.

### Notes / Limitations

- Dedicated UI controls for the `Shared` budget toggle, `Fixed | Variable` expense kind selector, and interactive **Holiday / Temporary Month Override Planner** will be wired into `BudgetsTab.tsx` in **Phase 10, Milestone 10.4**.


---

## 2026-12-01 — Phase 4, Milestone 4.3: Accurate Safe-to-Spend v2 (`Personal` vs `Household` Views, 5 Metrics, Expandable Breakdown & Section 19 Acceptance Suite)

### What Was Changed

- Created deterministic integer-pence Safe-to-Spend v2 engine `src/utils/safe-to-spend.util.ts` (`calculateSafeToSpendV2`):
  - Enforces strict **Personal vs Household** isolation (`Rule F4`): Personal view scales joint accounts by ownership % and strictly excludes partner-only accounts, partner salary, and partner bills (e.g., partner's £1,200 rent); Household view combines accessible household accounts once at 100% plus opt-in household income/bills.
  - Enforces **zero double-counting (`Rule F8`)**: skips already-paid recurring bills (`linked_recurring_id` matched in current cycle) and future-cycle bills (`next_run_date >= cycleEndDate`), deduplicates unpaid recurring bills against overlapping category budgets, deducts `status = 'pending'` outflows cleanly without double-subtracting posted balances, nets completed savings transfers off planned monthly savings targets, and excludes emergency funds, credit limits, overdraft limits, and expected future income from cash available today.
  - Returns **5 distinct metrics**: `availableCashToday`, `committedBeforePayday`, `safeToSpendToday`, `projectedBeforePayday`, and `projectedAfterPayday`, plus an expandable line-by-line `safeToSpendBreakdown[]` array and factual `liquidityMetrics` replacing the arbitrary `budgetHealth` score.
- Upgraded `src/controllers/dashboard.controller.ts` (`GET /dashboard/summary?view=personal|household&cycle=payday|calendar&showAiInsights=true|false`), `src/module/dashboard.module.ts` (imports `IncomeSourcesModule`), and `src/services/dashboard-summary.service.ts`:
  - Uses `PaydayCycleUtil` (`payday` vs `calendar` cycle bounds) + `IncomeSourcesRepository` (optional injection for test compatibility) + `calculateSafeToSpendV2`.
  - Switches dashboard insights to 100% deterministic, calm, factual insights by default (zero LLM blocking on Dashboard load; AI insights run only if `showAiInsights=true`).
  - Removes arbitrary `budgetHealth` while preserving all backwards-compatible fields (`totalBalance`, `safeToSpendBalance`, `safeToSpend`, `monthlyIncome`, `monthlyExpenses`, `daysUntilPayday`, `paydayProgress`, `nextPaydayDate`, `partnerDebt`, `upcomingBills`, `recentTransactions`).

### Why It Was Changed

- Resolves the core planning requirement of answering *"How much money do I actually have available today?"* and *"How much can I safely spend before my next payday?"* deterministically without double-counting bills/budgets, mixing partner finances into personal cash flow, or relying on arbitrary health scores.

### How It Works

- Every monetary sum executes in integer pence (`bigint` minor units) via `calculateSafeToSpendV2()` inside `DashboardSummaryService`, outputting both the 5 distinct metrics and the exact expandable `safeToSpendBreakdown[]` steps explaining how every pound and penny was derived.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/safe-to-spend.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/safe-to-spend-acceptance.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/dashboard.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/dashboard.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/safe-to-spend-acceptance.spec.ts` (5 comprehensive tests passing **Section 19 Acceptance Checks 1–4 & 7–8** to the exact penny: `£866.73` fixed commitments, `£1,573.27` before groceries/fuel, `£873.27` after groceries/fuel, `£373.27` after savings target, `£0.00` partner debt on agreed responsibilities, `£1,213.27` holiday pre-savings, `£613.27` available holiday budget, plus zero double-counting, pending transactions, Personal vs Household isolation, and controller query validation).

### Tests Run

```bash
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live HTTP smoke checks on port 3990 against Supabase Cloud (your-supabase-project-ref)
```

### Verification Result

- Backend Jest: **21/21 suites, 167/167 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud smoke checks: **5/5 PASS** (Personal Payday v2 5 metrics + breakdown + no `budgetHealth`, Personal Calendar `cycleWindow`, Household vs Personal view isolation `£4,200` vs `£2,700`, pending `£35` outflow deducting `availableCashToday` without mutating posted balance, invalid query `400` + exact restoration).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **6/6 suites / 19 tests passed**, `expo lint` **0 errors**.

### Frontend Impact

- 100% backwards compatible with existing `DashboardScreen.tsx` (which now loads faster with instant deterministic insights and accurate deduplicated Safe-to-Spend), while exposing all v2 fields (`availableCashToday`, `committedBeforePayday`, `safeToSpendToday`, `projectedBeforePayday`, `projectedAfterPayday`, `safeToSpendBreakdown[]`, `cycleWindow`, `viewMode`, `liquidityMetrics`) for **Phase 10, Milestone 10.1**.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`) and open the Expo Finance App signed in as **Eduardo**.
2. Open the **Dashboard** tab and pull-to-refresh — notice how quickly it loads (deterministic insights no longer block on an LLM round-trip) and confirm your **Safe to Spend**, **Total Balance**, **Monthly Income/Expenses**, and **Days Until Payday** display accurately without error banners.
3. Read the **Insights** cards on the **Dashboard** and verify they display calm, factual, emoji-free £ figures describing your available Safe to Spend, budget pacing, and excluded protected savings.
4. Open **Money Hub → Bills** and verify that if a recurring bill shares a category with a monthly budget, your **Dashboard** Safe to Spend does **not** double-subtract the same commitment.
5. Add and delete a small `£10.00` test expense on **Transactions**, pull-to-refresh **Dashboard**, and confirm **Safe to Spend** updates and restores cleanly.

### Notes / Limitations

- The interactive **Personal ⇄ Household** switcher, 5-metric hero strip, and tap-to-expand **Safe to Spend Breakdown** drawer will be built in **Phase 10, Milestone 10.1** (`SafeToSpendHeroCard.tsx`).


---

## 2026-12-02 — Senior-Grade GitHub `README.md` for `finance-app-backend` (Cadence Financial Engine & REST API)

### What Was Changed

- Replaced the stock NestJS boilerplate `/Users/eduardobrito/Desktop/finance-app-backend/README.md` with a portfolio-ready, senior-engineer technical presentation for the **Cadence** NestJS 11 Financial Engine & REST API.
- Documented the request-scoped RLS Mermaid architecture diagram, integer-pence (`bigint`) accounting principles, PostgreSQL 17 Row-Level Security boundaries, Safe-to-Spend v2 engine, UK Bank Holiday payday shifting, Couples Ledger & non-destructive temporary budgets, full REST API domain summary table, repository structure, local setup & placeholder env reference, and dual-timezone (`UTC` + `Europe/London`) testing gates.
- Verified strictly zero personal names, zero live Supabase project IDs, zero live Render URLs, and zero secrets appear in `README.md`.

### Why It Was Changed

- Gives the backend repository a crisp, accurate, senior-developer landing page on GitHub when opened by reviewers or open-source contributors, replacing the unmodified NestJS starter template.

### How It Works

- Documentation-only change in `finance-app-backend`; zero runtime API or database behavior changed.

### Files Created

- None

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/README.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Verified all existing backend unit and acceptance tests continue passing unmodified.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
```

### Verification Result

- Backend Jest: **21/21 suites, 167/167 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**.
- `nest build`: **0 errors**.
- Privacy/secret scan on `README.md`: **CLEAN**.

### Frontend Impact

- None (documentation-only update on backend; paired with the new `Cadence` mobile branding and `finance-app/README.md`).

### How to Test This in the Frontend

1. Confirm your local or hosted NestJS backend (`npm run start:dev` or live Render) still responds cleanly to the mobile app: open **Cadence** on your phone (or Expo Go), sign in, and confirm **Dashboard**, **Transactions**, and **Money Hub** load with zero errors.
2. Push `finance-app-backend` to GitHub and open the repository page in your browser — verify the badges, Mermaid layered architecture diagram, API domain table, and local setup instructions render cleanly with zero personal information or secrets exposed.

### Notes / Limitations

- Remember to revoke the old API keys from historical commit `e791345` in Google AI Studio & OpenAI Platform and scrub `.env` from Git history before ever switching `finance-app-backend` back to public.


---

## 2026-12-02 — Phase 5, Milestone 5.1: `planned_events` Migration, UTC Materialization Engine & Recurring Bill Update/Pay Endpoints

### What Was Changed

- Created and applied additive forward migration `supabase/migrations/20261202114500_planned_events_and_recurring_sharing.sql` on Supabase Cloud:
  - Created `public.planned_events` supporting all 13 calendar event types (`income`, `direct_debit`, `standing_order`, `bill`, `credit_card_payment`, `loan_repayment`, `planned_shopping`, `fuel`, `holiday`, `one_off`, `savings_contribution`, `promo_expiry`, `loan_completion`), `direction`, `amount_minor >= 0`, `due_date`, `status`, `responsibility_type`, `scope`, unique partial idempotency indexes on `(recurring_id, due_date)` and `(income_source_id, due_date)`, and strict `scope <> 'private'` household RLS (`Rule F6`).
  - Extended `public.transactions` with `linked_planned_event_id UUID REFERENCES public.planned_events(id) ON DELETE SET NULL` + partial index for 1-to-1 reconciliation audit trails.
  - Extended `public.recurring_transactions` with `is_shared`, `responsibility_type`, and `event_type` + upgraded household partner RLS so `is_shared = true` bills are visible/updatable by partners while personal bills stay owner-only.
- Built deterministic UTC calendar materialization utility `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/calendar-materialization.util.ts` (`advanceRecurringDate` with month-end anchor clamping, `resolveEffectiveEventStatus`, `materializeRecurringBillsInRange`, `materializeIncomeSourcesInRange` honoring UK Bank Holidays and manual `next_expected_date` overrides while skipping persisted occurrences per `Rule F8`).
- Upgraded `TransactionsRepository`, `TransactionsService`, and `TransactionsController`:
  - Unlocked `getRecurring` from redundant `.eq('user_id', userId)` so PostgreSQL RLS returns own + partner shared bills.
  - Added `PUT /transactions/recurring` with full validation of `frequency`, `amount > 0`, `next_run_date`, `event_type`, `responsibility_type`, `is_shared`, `is_active`, and account access.
  - Added `POST /transactions/recurring/:id/pay` which creates a real posted linked transaction (`linked_recurring_id`), advances `next_run_date` (with compensating transaction rollback if advancing fails), reconciles any matching `planned_events` row 1-to-1 to `status = 'paid'`, and stamps `transactions.linked_planned_event_id`.
- Added unit test suite `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/calendar-materialization.spec.ts` (13 tests) and checked off **Milestone 5.1** in `DOCS/PRD.md`.

### Why It Was Changed

- Establishes the database schema, RLS boundaries, recurring/income materialization engine, and 1-to-1 bill payment reconciliation foundation required by `CalendarModule` (Milestones 5.2 & 5.3) and future Bills & Calendar UI (Milestone 11.1) while preventing any double-counting between planned bills and posted transactions (`Rule F8`).

### How It Works

- When a recurring bill is paid via `POST /transactions/recurring/:id/pay`, `TransactionsService` posts the real transaction with `linked_recurring_id`, advances `next_run_date` deterministically in UTC, reconciles any persisted `planned_events` occurrence for that `(recurring_id, due_date)` to `paid`, and links `transactions.linked_planned_event_id`. Safe-to-Spend v2 automatically skips the paid occurrence so commitments are never double-subtracted.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261202114500_planned_events_and_recurring_sharing.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/calendar-materialization.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/calendar-materialization.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/transactions.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/transactions.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/transactions.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/calendar-materialization.spec.ts` (13 tests verifying SQL migration integrity & RLS, UTC `advanceRecurringDate` month-end & leap-year clamping, `resolveEffectiveEventStatus`, `materializeRecurringBillsInRange`, `materializeIncomeSourcesInRange` UK Bank Holiday & manual override handling, and `TransactionsService.updateRecurring` & `payRecurring` with compensating rollback).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live HTTP/RLS smoke checks on port 3989 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **22/22 suites, 180/180 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks: **5/5 PASS** (`planned_events` private/shared RLS, `POST/PUT /transactions/recurring` + shared recurring RLS, `POST /transactions/recurring/:id/pay` creating linked posted transaction + `-£30.00` debit + `next_run_date` advance + 1-to-1 `planned_events` reconciliation, Safe-to-Spend paid-bill dedup, and exact balance restoration on cleanup).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- 100% additive and backwards compatible with existing `BillsTab.tsx` (`GET/POST/DELETE /transactions/recurring`), which now returns bills sorted cleanly by `next_run_date` and automatically shows shared partner bills (`is_shared = true`). Edit and one-tap **Mark Paid** UI controls will wire into `PUT /transactions/recurring` and `POST /transactions/recurring/:id/pay` in **Phase 11, Milestone 11.1**.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or push to Render) and open **Cadence** on your phone or Expo Go signed in with your account.
2. Open **Money Hub → Bills** — verify your existing recurring bills load cleanly ordered by upcoming due date without errors.
3. Tap **+** to create a small temporary recurring bill (e.g., `£5.00`, monthly, due in 3 days), verify it appears in **Money Hub → Bills** and updates **Dashboard** Safe-to-Spend commitments, then delete the temporary bill and confirm your list and **Dashboard** return to normal.
4. Sign in with your partner's account and open **Money Hub → Bills** — confirm your private recurring bills (`is_shared = false`) do **not** appear in their view.

### Notes / Limitations

- `CalendarModule` CRUD endpoints (`GET/POST/PUT/DELETE /calendar/events`, `POST /calendar/events/:id/reconcile`) and the daily projected balance engine (`GET /calendar/projection`) will be implemented next in **Milestones 5.2 & 5.3**.


---

## 2026-12-02 — Phase 5, Milestone 5.2: `CalendarModule` CRUD, Status Lifecycle & 1-to-1 Transaction Reconciliation

### What Was Changed

- Built the full `CalendarModule` vertical slice (`CalendarRepository`, `CalendarService`, `CalendarController`, `CalendarModule`) and wired it into `AppModule`:
  - `GET /calendar/events?from=&to=&view=personal|household&status=&event_type=&include_materialized=`: merges persisted `planned_events` with virtual recurring bill and UK Bank Holiday income projections (`materializeRecurringBillsInRange`, `materializeIncomeSourcesInRange`), deterministically resolves live statuses (`planned` → `due` / `overdue`), skips already-persisted occurrences (`Rule F8`), and enforces strict Personal vs Household isolation (`Rules F4 & F6`).
  - `POST /calendar/events`: creates future planned expenses, income expectations, transfers, or milestones (`promo_expiry`, `loan_completion`) across all 13 event types **without prematurely creating posted transactions or mutating account balances**.
  - `PUT /calendar/events` & `PUT /calendar/events/:id`: supports full status lifecycle updates (`planned | due | paid | overdue | cancelled | skipped`) and automatically unlinks `reconciled_transaction_id` & `transactions.linked_planned_event_id` when a paid event is reverted.
  - `DELETE /calendar/events` & `DELETE /calendar/events/:id`: owner-enforced deletion that clears any linked transaction pointer.
  - `POST /calendar/events/:id/reconcile`: enforces strict **1-to-1** planned-event ↔ posted-transaction reconciliation in two modes:
    - **Mode A (`transaction_id`):** links an existing posted transaction (`400` on pending/cancelled, `409` on cross-reconciliation conflict, idempotent `alreadyReconciled: true` on duplicate same-tx call), marks event `paid`, stamps `transactions.linked_planned_event_id`, and advances any matching recurring bill's `next_run_date`.
    - **Mode B (`create_transaction: true`):** creates the real posted transaction via `TransactionsService.create(...)`, marks the event `paid`, and links both 1-to-1 with compensating rollback on error.
- Added comprehensive unit test suite `test/unit/calendar-events.spec.ts` (10 tests) and checked off **Milestone 5.2** in `DOCS/PRD.md`.

### Why It Was Changed

- Provides the complete Financial Calendar event management and 1-to-1 reconciliation API required by Milestone 5.3's daily projected balance engine and Phase 11's `BillsAndCalendarTab.tsx` UI, ensuring future planned expenses never distort real balances and paid events are never double-counted.

### How It Works

- Persisted `planned_events` rows live alongside dynamically projected virtual occurrences from active recurring bills and income sources; reconciling an event binds `planned_events.reconciled_transaction_id` and `transactions.linked_planned_event_id` 1-to-1 so both Safe-to-Spend and Calendar views treat the obligation as settled cleanly.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/calendar.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/calendar.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/calendar.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/calendar.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/calendar-events.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/calendar-events.spec.ts` (10 tests covering `createEvent` zero-balance-mutation & smart defaults, merged `getEvents` deduplication & Personal view isolation, `updateEvent` unlinking on status revert, `deleteEvent`, Mode A & Mode B 1-to-1 `reconcileEvent`, idempotency, `400`/`409` guards, and compensating rollback).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live HTTP/RLS smoke checks on port 3988 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **23/23 suites, 190/190 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks: **5/5 PASS** (`POST /calendar/events` with `£0.00` premature balance impact, Personal vs Household `scope <> 'private'` RLS, `PUT /calendar/events/:id` status transitions, Mode A 1-to-1 link + idempotency + `409` duplicate protection, Mode B one-tap reconcile `-£120.00` + exact penny balance restoration on cleanup).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive `/calendar/*` routes; zero breaking changes to existing screens. **Phase 11, Milestone 11.1** (`BillsAndCalendarTab.tsx`) will consume `GET/POST/PUT/DELETE /calendar/events` and `POST /calendar/events/:id/reconcile`.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or push to Render) and open **Cadence** signed in with your account.
2. Open **Dashboard**, **Money Hub → Bills**, and **Transactions** — verify all existing views load cleanly with zero API errors and unchanged balances after `CalendarModule` was added to `AppModule`.
3. Add and delete a quick `£5.00` test transaction in **Transactions** and verify **Dashboard** updates and restores accurately (confirming existing transaction flows remain unaffected by `linked_planned_event_id` and `CalendarModule`).

### Notes / Limitations

- Next milestone (**Phase 5, Milestone 5.3**) adds `GET /calendar/projection?from=&to=&view=personal|household` computing day-by-day projected balances and `belowBuffer` / `isNegative` warning flags.


---

## 2026-12-02 — Phase 5, Milestone 5.3: Daily Projected Balance Engine & Low/Negative Buffer Highlights (Completes Phase 5)

### What Was Changed

- Extracted shared `computeAvailableSpendableCashMinor()` in `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/safe-to-spend.util.ts` so `DashboardSummaryService` and `CalendarService` share a single source of truth for spendable cash (excluding savings/emergency/credit/investment accounts, respecting Personal 50/50 joint splits vs Household totals, and deducting pending outflows).
- Built pure deterministic UTC integer-pence daily projection engine `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/calendar-projection.util.ts` (`calculateDailyCalendarProjection`, `getEventCashflowDeltaMinor`, `MAX_CALENDAR_PROJECTION_DAYS = 366`):
  - Walks every UTC date in `[from, to]` carrying forward open pre-window cashflows in `[today, from)` when `from > today`.
  - Contributes `0` additional cashflow for `paid`, `cancelled`, `skipped`, `milestone`, and `transfer` events so settled bills are never double-counted (`Rule F8`).
  - Flags `belowBuffer` (`projectedBalanceMinor < minimumSafeBufferMinor`) and `isNegative` (`projectedBalanceMinor < 0`) per day and reports `lowestBalance`/`lowestBalanceDate`, `firstBelowBufferDate`, `firstNegativeBalanceDate`, `overdueUnpaidMinor`/`overdueUnpaidCount`, and scheduled inflow/outflow totals.
- Wired `GET /calendar/projection?from=&to=&view=personal|household` into `CalendarModule` (importing `AccountsModule` & `UserModule`), `CalendarService.getProjection`, and `CalendarController`.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/calendar.service.spec.ts` (4 comprehensive tests) and checked off **Milestone 5.3** (completing all of **Phase 5**) in `DOCS/PRD.md`.

### Why It Was Changed

- Gives users forward day-by-day visibility into upcoming cash crunches, low-buffer warnings, and negative-balance risks before payday, while keeping projected balances anchored to the exact same spendable cash number shown on the Dashboard.

### How It Works

- `CalendarService.getProjection()` computes starting spendable cash via `computeAvailableSpendableCashMinor()`, loads the user's `minimum_safe_buffer`, merges persisted and materialized recurring/income events across `[min(from, today), to]`, and delegates to `calculateDailyCalendarProjection()` to produce exact integer-pence daily balances and warning flags.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/calendar-projection.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/calendar.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/safe-to-spend.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/calendar.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/calendar.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/calendar.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/calendar.service.spec.ts` verifying daily running balances, low-buffer/negative threshold flags, payday recovery, zero double-counting on paid/skipped/milestone events, pre-window carry-forward, overdue tracking, non-spendable account exclusion, pending outflow deduction, Personal vs Household parity, and query validation.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live HTTP smoke checks on port 3987 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **24/24 suites, 194/194 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP smoke checks: **4/4 PASS** (Personal & Household `startingBalance` matched Dashboard `availableCashToday` to the exact penny, large future outflow triggered exact `belowBuffer` + `isNegative` flags on `2026-12-08+`, invalid query params returned `400`, and cleanup restored baseline cleanly).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive `GET /calendar/projection` endpoint; zero breaking changes to existing screens. **Phase 11, Milestone 11.1** (`BillsAndCalendarTab.tsx`) will render this day-by-day balance timeline and low-buffer alerts.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or push to Render) and launch **Cadence** signed into your account.
2. Open **Dashboard** and pull-to-refresh — verify **Safe to Spend** and **Total Balance** remain exact and load cleanly after extracting the shared `computeAvailableSpendableCashMinor()` helper.
3. Open **Money Hub → Accounts** and **Money Hub → Bills** — confirm spendable vs savings/emergency accounts and recurring bills continue displaying cleanly with zero errors.

### Notes / Limitations

- **Phase 5 is 100% complete.** Next roadmap milestone is **Phase 6, Milestone 6.1** (`debts` & `debt_payments` schema migration & RLS).


---

## 2026-12-02 — Phase 6, Milestone 6.1: `debts` & `debt_payments` Schema Migration, RLS & Shared Validation Constants

### What Was Changed

- Created and applied additive forward migration `supabase/migrations/20261202143000_debts_and_debt_payments.sql` on Supabase Cloud:
  - Created `public.debts` supporting revolving (`credit_card`, `overdraft`) and fixed-term (`personal_loan`, `vehicle_finance`, `interest_free_instalment`, `bnpl`, `family_loan`, `other`) liabilities, `owner_scope` (`personal | household`), integer-pence balances (`original_amount_minor`, `outstanding_balance_minor`, `credit_limit_minor`, `min_monthly_payment_minor`, `agreed_monthly_payment_minor`, `early_settlement_minor`), basis-point rates (`apr_bps`, `promo_apr_bps`, `transfer_fee_bps`), `promo_expiry_date`, `expected_completion_date`, and `status` (`active | paid_off | transferred | closed`).
  - Added non-recursive `SECURITY DEFINER` helper `public.can_access_debt(p_debt_id, p_user_id)` and enabled strict PostgreSQL RLS on `public.debts` (`personal` debts strictly hidden from partners; `household` debts visible/updatable by household partners; `DELETE` owner-only).
  - Created `public.debt_payments` with exact-penny CHECK invariant `principal_minor + interest_minor + fee_minor = total_minor`, `payment_kind` (`scheduled | overpayment | partial | settlement | balance_transfer`), optional `transaction_id` link, and RLS gated via `can_access_debt()`.
  - Attached deferred FK `planned_events_debt_id_fkey` (`public.planned_events.debt_id → public.debts(id) ON DELETE SET NULL`) + partial index.
- Created `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/debt-schema.util.ts` with typed enums/sets, `defaultRepaymentStructureForDebtType()`, and `resolveDebtPaymentBreakdown()`.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/debts-schema-migration.spec.ts` (4 tests) and checked off **Milestone 6.1** in `DOCS/PRD.md`.

### Why It Was Changed

- Establishes the exact-penny, RLS-protected liability and repayment persistence layer required by **Milestone 6.2** (`DebtsModule`), **Milestone 6.3** (0% Balance Transfer Simulator), and **Phase 7** (24-month cashflow forecasting where fixed-term loans automatically stop after completion date).

### How It Works

- Personal liabilities stay isolated from linked household partners via PostgreSQL RLS (`owner_scope = 'personal'`), while `debt_payments` inherits access control through `can_access_debt()` and guarantees at the database level that principal + interest + fees always sum exactly to `total_minor`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261202143000_debts_and_debt_payments.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/debt-schema.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/debts-schema-migration.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/debts-schema-migration.spec.ts` validating all SQL schema constraints, RLS policies, `can_access_debt()`, deferred `planned_events.debt_id` FK, revolving vs fixed-term inference, and integer-pence payment breakdown resolution.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live Supabase Cloud RLS & constraint smoke checks
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **25/25 suites, 198/198 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud RLS & constraint checks: **5/5 PASS** (personal debt hidden from partner, household debt visible while DELETE stays owner-only, partner payment blocked on personal debt & permitted on household debt, Postgres CHECK rejected mismatched payment sums, `planned_events.debt_id` FK `ON DELETE SET NULL` + `debt_payments` cascade verified, zero leftover rows).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive database schema (`public.debts`, `public.debt_payments`) and FK; zero changes to any existing API route or mobile screen.

### How to Test This in the Frontend

1. Launch **Cadence** signed into your account against your live backend (or local `npm run start:dev`).
2. Pull-to-refresh **Dashboard**, **Money Hub → Accounts**, **Money Hub → Bills**, and **Transactions** — confirm all existing balances, bills, and transactions load cleanly with zero errors after applying the new `debts` migration on Supabase Cloud.

### Notes / Limitations

- Next milestone (**Phase 6, Milestone 6.2**) builds `DebtsModule` (`GET/POST/PUT/DELETE /debts`, `POST /debts/:id/payments`, `POST /debts/:id/mark-paid`, promo payoff calculations, monthly recovered disposable income, and Safe-to-Spend/Calendar integration).


---

## 2026-12-03 — Phase 6, Milestone 6.2: `DebtsModule` Calculations, Payoff Milestones, Repayment Recording & Dashboard/Calendar Integration

### What Was Changed

- Built pure deterministic integer-pence debt calculation & materialization engine `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/debt-calculations.util.ts`:
  - `calculateDebtMetrics()`: computes 0%/promotional payoff requirements (`requiredMonthlyToClearPromoMinor`, `remainingBalanceAtPromoExpiryMinor`, `willClearBeforePromoExpiry`, `90d/60d/30d/7d` warning windows — never assuming minimum payments clear promo balances), month-by-month amortization across promo-to-standard APR transitions with under-interest trap detection (`isPaymentInsufficientForInterest`), credit utilization, remaining months, projected payoff dates, estimated total interest, and `monthlyDisposableRecoveredMinor`.
  - `calculateDebtPortfolioSummary()`: computes Personal vs Household isolated totals (`totalOutstanding`, `revolvingOutstanding`, `fixedTermOutstanding`, `monthlyDebtCommitments`, `totalEstimatedInterest`), sorted `upcomingPromoDeadlines[]`, and sorted `upcomingPayoffMilestones[]`.
  - `calculateUpcomingDebtPaymentsBeforePaydayMinor()`: sums unpaid active debt commitments due before payday while skipping debts already paid in the current cycle (`Rule F8`).
  - `materializeDebtEventsInRange()`: projects monthly `credit_card_payment`/`loan_repayment` outflows (automatically stopping fixed-term loans after `expected_completion_date`), `promo_expiry` milestones, and `loan_completion` milestones into Financial Calendar without duplicating persisted `planned_events`.
- Built the complete `DebtsModule` vertical slice (`DebtsRepository`, `DebtsService`, `DebtsController`, `DebtsModule`, wired into `AppModule`):
  - `GET /debts?view=personal|household&status=`, `GET /debts/summary?view=personal|household`, `GET /debts/:id` (with full `payments[]` history), `POST /debts`, `PUT /debts` / `PUT /debts/:id`, `DELETE /debts` / `DELETE /debts/:id`.
  - `POST /debts/:id/payments`: records partial, scheduled, overpayment, settlement, or balance_transfer payments with exact-penny `resolveDebtPaymentBreakdown()`, optionally debits a bank account as a posted `type: 'transfer'` transaction (so principal repayments never inflate consumption spending or analytics), updates `outstanding_balance_minor` / auto-marks `paid_off`, and performs compensating rollback on error.
  - `POST /debts/:id/mark-paid`: sets `status = 'paid_off'` and `outstanding_balance_minor = 0` while strictly preserving the full historical debt and `debt_payments` trail.
- Wired `DebtsModule` into `DashboardModule` / `DashboardSummaryService` (auto-computing unpaid `upcomingDebtPaymentsMinor` for Safe-to-Spend v2 and returning `debtSummary`) and `CalendarModule` / `CalendarService` (materializing debt payments, promo expiries, and loan completions into `/calendar/events` and `/calendar/projection`).
- Added unit test suite `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/debts.service.spec.ts` (8 tests) and checked off **Milestone 6.2** in `DOCS/PRD.md`.

### Why It Was Changed

- Gives users honest visibility into total debt, 0% promotional cliff risks, exact payoff dates, monthly cashflow recovered as loans finish, and accurate Safe-to-Spend / Financial Calendar projections without distorting consumption spending metrics.

### How It Works

- Debt repayments linked to a bank account post a `type: 'transfer'` transaction so checking cash decreases accurately while consumption spending stays untouched; Dashboard Safe-to-Spend deducts only unpaid debts due before next payday, and Calendar automatically projects repayments until each fixed-term loan's `expected_completion_date`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/debt-calculations.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/debts.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/debts.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/debts.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/debts.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/debts.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/dashboard.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/calendar.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/calendar.service.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/debts.service.spec.ts` covering 0% promo cliff math (`£1,200` balance, `£200/mo` required, `£1,020` left under `£30/mo` min, `90/60/30/7`-day warning windows), under-interest revolving trap detection, Section 19 Personal (`+£127.23/mo`) vs Household (`+£227.23/mo`) payoff recovery, Safe-to-Spend cycle deduplication, Calendar debt/promo/completion materialization with fixed-term cutoff, non-consumption `type: 'transfer'` payment recording with rollback, and `markPaidOff` history retention.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live HTTP/RLS smoke checks on port 3986 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **26/26 suites, 206/206 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks: **5/5 PASS** (`POST /debts` + 0% promo payoff calculator + Personal/Household RLS, `POST /debts/:id/payments` reducing balance `£1,200 → £1,100` & debiting checking `-£100` with `£0.00` consumption inflation, Calendar `promo_expiry`/`loan_completion` materialization + Dashboard `debtSummary`, `POST /debts/:id/mark-paid` preserving full payment history, and exact penny restoration on cleanup).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Backwards-compatible additive `debtSummary` field on `/dashboard/summary` and new `/debts/*` routes; zero breaking changes to existing screens. **Phase 11, Milestone 11.2** (`DebtsTab.tsx`) will render the full Debts UI.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or push to Render) and launch **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard** — verify **Safe to Spend**, **Total Balance**, **Monthly Expenses**, and **Insights** load cleanly with zero error banners after wiring `DebtsRepository` into `DashboardSummaryService`.
3. Browse **Money Hub → Accounts**, **Money Hub → Bills**, and **Transactions** — confirm all accounts, recurring bills, and transactions load cleanly without regressions.

### Notes / Limitations

- Next milestone (**Phase 6, Milestone 6.3**) builds the deterministic **0% Balance Transfer Simulator** (`POST /debts/simulate-balance-transfer`) and `test/unit/debts-and-transfer.spec.ts` to complete all of **Phase 6**.


---

## 2026-12-03 — Phase 6, Milestone 6.3: Deterministic 0% Balance Transfer Simulator (`POST /debts/simulate-balance-transfer`) (Completes Phase 6)

### What Was Changed

- Built pure deterministic integer-pence & basis-point 0% balance transfer simulator `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/balance-transfer-simulator.util.ts` (`simulateBalanceTransfer`):
  - Computes exact transfer fee (`Math.round(balance * feeBps / 10000)`), new outstanding balance, UTC `newPromoExpiryDate`, exact `requiredMonthlyToClearPromoMinor` (ceiling integer pence), post-promo residual balance & standard-APR interest when underpaying, total estimated cost, `monthlyCashflowDelta`, and `savingsImpact` (`0`).
  - Produces a complete 4-path side-by-side comparison (`keepCurrentPath`, `balanceTransfer`, `payOffFromSavings` with protected emergency-fund shortfall detection, and `payOffFromMonthlyIncome` over the same target horizon).
  - Explicitly returns `mutatedRealData: false` and `unconfirmedAssumptions[]` (always warning that new credit card approval and credit limit are not guaranteed per PRD Section 8).
- Wired `POST /debts/simulate-balance-transfer` into `DebtsModule` (importing `AccountsModule` for read-only live savings/emergency-fund hydration), `DebtsService.simulateBalanceTransfer`, and `DebtsController` — supporting both RLS-guarded `debt_id` hydration and standalone hypothetical simulations with zero DB mutations.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/debts-and-transfer.spec.ts` (4 comprehensive unit/service tests) and checked off **Milestone 6.3** (completing all of **Phase 6**) in `DOCS/PRD.md`.

### Why It Was Changed

- Enables users to compare 0% balance transfer offers honestly against keeping their current repayment path, paying off from savings (without blindly raiding emergency reserves), or accelerating payments from monthly income — without ever mutating real balances or assuming lender approval.

### How It Works

- `POST /debts/simulate-balance-transfer` loads the RLS-accessible debt (if `debt_id` is passed) and the user's savings/emergency account snapshot read-only, runs `simulateBalanceTransfer()` strictly in integer pence, and returns all four comparison paths alongside explicit `unconfirmedAssumptions[]`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/balance-transfer-simulator.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/debts-and-transfer.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/debts.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/debts.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/debts.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/debts-and-transfer.spec.ts` verifying exact-penny fee/payoff (`£3,000 × 2.9% = £87.00` → `£3,087.00` over `18` months = `£171.50/mo`), 4-way comparison including protected emergency-fund shortfall detection, post-promo cliff exposure when underpaying, mandatory `unconfirmedAssumptions`, `mutatedRealData === false`, read-only `debt_id` hydration, standalone hypothetical mode, `404` RLS isolation, and `400` validation guards.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live HTTP/RLS smoke checks on port 3985 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **27/27 suites, 210/210 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks: **4/4 PASS** (live `debt_id` simulation computed exact `£87.00` fee / `£3,087.00` balance / `£171.50/mo` with `unconfirmedAssumptions` and zero DB mutation, partner blocked with `404` on personal `debt_id`, standalone mode & `400` guards verified, clean teardown).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive `POST /debts/simulate-balance-transfer` route; zero changes to existing screens. **Phase 11, Milestone 11.2** (`DebtsTab.tsx` Balance Transfer modal) will invoke this endpoint directly.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or push to Render) and launch **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard**, **Money Hub → Accounts**, **Money Hub → Bills**, and **Transactions** — confirm everything loads cleanly with zero error banners after adding `AccountsModule` into `DebtsModule`.

### Notes / Limitations

- **Phase 6 is 100% complete.** Next roadmap milestone is **Phase 7, Milestone 7.1** (`Savings & Emergency Fund Resilience` migration + `SavingsModule` v2).



---

## 2026-12-03 — Phase 7, Milestone 7.1: Savings & Emergency Fund Resilience (`SavingsModule` v2)

### What Was Changed

- Created and applied forward Supabase migration `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261203191500_savings_resilience_and_contributions.sql` on live Supabase Cloud (`your-supabase-project-ref`):
  - Extended `public.saving_goals` with `goal_type` (`emergency_fund | holiday | general | vehicle | annual_mot | christmas | house_deposit | custom`), `monthly_contribution_minor` (`BIGINT >= 0`), `priority` (`INT 1..5`), `linked_account_id`, and `is_protected`, plus safe backfill tagging existing `'Emergency Fund%'` goals as protected emergency funds.
  - Upgraded `public.saving_goals` partner `SELECT`/`UPDATE` policies to recognize canonical `public.get_household_member_ids(auth.uid())` alongside legacy `are_users_partners(...)`.
  - Added non-recursive `SECURITY DEFINER` helper `public.can_access_saving_goal(p_goal_id, p_user_id)` and created `public.saving_goal_contributions` (`amount_minor <> 0`, `reason_kind IN ('goal_transfer', 'emergency_use', 'ordinary_spending_cover')`, linked `account_id`/`transaction_id`, indexes, and strict RLS).
- Built pure UTC integer-pence resilience engine `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/savings-resilience.util.ts` (`calculateSavingsResilience`):
  - Enforces the exact 3-bucket partition (`protectedSavingsMinor + allocatedSavingsMinor + unallocatedSavingsMinor === totalSavingsMinor`) cleanly across `personal` vs `household` views (`Rule F4`) without double-counting linked accounts.
  - Computes **Emergency Fund Coverage (months)** and total savings coverage against essential monthly expenses (normalized active recurring expenses, active monthly debt commitments, and non-overlapping essential monthly budgets), plus 3-month and 6-month target & gap amounts.
  - Compares planned monthly savings contributions vs actual month-to-date net contributions (`contributions - withdrawals`) and detects repeated 90-day emergency or `ordinary_spending_cover` withdrawals (`>= 2` occurrences) with calm, factual, emoji-free `resilienceNotice` copy.
- Upgraded `SavingsRepository`, `SavingsService`, `SavingsController`, and `SavingsModule`:
  - Preserved 100% backwards compatibility with existing `GET/POST/PUT/DELETE /savings` payloads while validating new v2 fields and auto-protecting `goal_type = 'emergency_fund'` goals when `is_protected` is omitted.
  - Added `POST /savings/:id/contribute` and `POST /savings/:id/withdraw` moving cash strictly via internal `type: 'transfer'` transactions (zero consumption expense or fake income inflation) with full compensating rollback on error and over-withdrawal `400` validation.
  - Added `GET /savings/resilience?view=personal|household` and `GET /savings/:id/contributions`.
- Wired `@Optional() SavingsRepository` into `DashboardModule` and `DashboardSummaryService` so `GET /dashboard/summary` now returns `emergencyFundMonths` and `savingsResilienceSummary`.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/savings-resilience.spec.ts` (5 comprehensive tests) and checked off **Milestone 7.1** in `DOCS/PRD.md`.

### Why It Was Changed

- Separates protected emergency reserves from allocated goals and unallocated savings cash, measures true months of essential runway, logs savings deposits/withdrawals as non-consumption transfers so expense and income charts stay accurate, and surfaces early factual signals when emergency savings are repeatedly tapped to cover ordinary spending.

### How It Works

- `POST /savings/:id/contribute` and `POST /savings/:id/withdraw` write a posted `type: 'transfer'` bank movement when accounts are supplied, log a signed `saving_goal_contributions` audit row, and atomically update `saving_goals.current_amount` (rolling back cleanly if any step fails).
- `GET /savings/resilience` and `GET /dashboard/summary` evaluate `calculateSavingsResilience()` purely in UTC integer pence from live RLS-scoped accounts, goals, 90-day contribution ledger rows, recurring bills, essential budgets, and active debts.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261203191500_savings_resilience_and_contributions.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/savings-resilience.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/savings-resilience.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/savings.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/savings.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/savings.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/savings.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/dashboard.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/dashboard-summary.service.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/savings-resilience.spec.ts` (5 tests covering SQL migration schema/RLS definitions, exact 3-bucket Protected + Allocated + Unallocated sum identity, Emergency Fund Coverage months, Personal vs Household isolation, planned vs actual net monthly savings, 90-day repeated emergency-withdrawal detection, internal `type: 'transfer'` contribute/withdraw movements, over-withdrawal `400` guard, and compensating rollback).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live HTTP/RLS smoke checks on port 3984 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **28/28 suites, 215/215 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks (port `3984`): **5/5 PASS** (private `emergency_fund` goal auto-protected and hidden from partner with `404` on `/contributions`; `POST /savings/:id/contribute` moved `£100` via internal `type: 'transfer'` with `£0.00` expense inflation on Dashboard; two `ordinary_spending_cover` withdrawals via `POST /savings/:id/withdraw` moved cash with `£0.00` fake income, triggered `repeatedEmergencyWithdrawalDetected: true` on `/savings/resilience` and `/dashboard/summary`, and held exact 3-bucket identity; `£10,000` over-withdrawal rejected with `400`; full teardown restored checking balance to the exact penny `0.00` drift).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive v2 fields on `saving_goals` and `GET /dashboard/summary` (`emergencyFundMonths`, `savingsResilienceSummary`), plus new `/savings/:id/contribute`, `/savings/:id/withdraw`, `/savings/:id/contributions`, and `/savings/resilience` endpoints. Existing **Money Hub → Savings** (`SavingsTab.tsx`) and **Dashboard** screens stay 100% compatible with zero breaking changes; dedicated Emergency Fund runway cards and Contribute/Withdraw modals will be surfaced in **Phase 11, Milestone 11.1**.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or push to Render) and launch **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard** — verify balances, **Safe to Spend**, **Monthly Expenses**, and **Monthly Income** load cleanly with zero error banners after wiring `SavingsRepository` into `DashboardSummaryService`.
3. Open **Money Hub → Savings** and create a temporary saving goal (e.g., `Emergency Buffer Test`, target `£1,000`), edit its saved amount, and confirm it renders and persists cleanly with the new database columns live on Supabase Cloud.
4. *(Optional cleanup)* Delete the temporary test goal and verify **Money Hub → Savings** and **Dashboard** refresh cleanly with your original balances untouched.

### Notes / Limitations

- Next roadmap milestone is **Phase 7, Milestone 7.2**: 24-Month Deterministic Cash Flow Forecasting Engine (`ForecastModule` + `test/unit/forecast.service.spec.ts` passing Section 19 Acceptance Checks 5 & 6).



---

## 2026-12-04 — Phase 7, Milestone 7.2: 24-Month Deterministic Cash Flow Forecasting Engine (`ForecastModule`)

### What Was Changed

- Built pure UTC integer-pence forecasting engine `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/forecast.util.ts` (`calculateCashflowForecast`):
  - Supports **1–36 month** (default **24 months**) monthly and daily projections across explicit `optimistic` (`90%` variable baseline), `expected` (`100%`), and `conservative` (`115%`) assumption modes, plus `assumptionsOverride` hooks prepared for Milestone 7.3 What-If simulations.
  - Enforces strict **Personal vs Household isolation (`Rule F4` & `Rule F6`)**: Personal view strictly excludes partner salary, partner-paid `agreed_responsibility` rent, and partner-owned debts.
  - Incorporates exact starting balances (spendable cash via `computeAvailableSpendableCashMinor`, non-double-counted savings balance, and active debt balance), materialized `income_sources`, recurring & planned fixed expenses (including daily recurring bills cleanly beyond 400 occurrences), non-overlapping variable spending baselines (with 90-day historical variable fallback), non-destructive temporary holiday budget overrides (`Rule F11`), internal-transfer savings contributions (`Rule F5`), revolving 0% promo cliffs, and **automatic fixed-term loan repayment stop after `expected_completion_date` (`Rule F10`)**.
  - Guarantees **0p drift** between daily projections and monthly `closingSpendableBalanceMinor`, emits per-month `milestones[]` (`loan_completion`, `promo_expiry`, `savings_goal_reached`, `cash_shortage`, `below_buffer`), `cashShortages[]`, and an inspectable per-month `derivation[]` ledger.
- Created `ForecastModule` vertical slice (`src/services/forecast.service.ts`, `src/controllers/forecast.controller.ts`, `src/module/forecast.module.ts`) and registered it in `src/app.module.ts`:
  - Exposes Auth-guarded `GET /forecast?months=24&view=personal|household&mode=optimistic|expected|conservative&start_date=YYYY-MM-DD&include_daily=true|false&daily_days=N`.
  - Exports `ForecastService` (including `buildForecastInput`) for upcoming **Milestone 7.3 (`ScenariosModule`)** and **Phase 12 (`AiChatService`)**.
- Added TDD test suite `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/forecast.service.spec.ts` (6 comprehensive tests verifying **PRD Section 19 Acceptance Checks 5 & 6**) and checked off **Milestone 7.2** in `DOCS/PRD.md`.

### Why It Was Changed

- Gives users a transparent, deterministic, exact-penny 24-month trajectory of spendable cash, savings, debt balances, net financial position, upcoming cash shortages, 0% promo cliffs, and post-loan disposable income recovery without black-box scores or AI arithmetic (`Rule F14`).

### How It Works

- `ForecastService` hydrates live RLS-scoped accounts, memberships, transactions, income sources, recurring bills, planned events, latest-month standard budgets, active temporary budget plans, saving goals, active debts, and profile preferences in parallel, then runs `calculateCashflowForecast()` strictly in UTC integer pence.
- Fixed-term debt ledgers automatically zero out monthly payments after `expected_completion_date`, surfacing exact disposable-income recovery (`+£127.23` Personal vs `+£227.23` Household in Section 19 Acceptance Checks 5 & 6).

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/forecast.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/forecast.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/forecast.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/forecast.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/forecast.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/forecast.service.spec.ts` (6 tests proving PRD Section 19 Acceptance Checks 5 & 6 — standard month `£866.73` / `£1,573.27` / `£873.27` / `£373.27` and August 2027 disposable jump of `+£127.23` Personal vs `+£227.23` Household — plus 24-month balance continuity, `0p` daily/monthly drift, `optimistic | expected | conservative` mode scaling, revolving 0% promo cliffs, temporary holiday overrides, cash shortages, `400` validation guards, and historical variable-spend fallback).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live HTTP/RLS smoke checks + teardown on port 3983 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **29/29 suites, 221/221 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks (port `3983`): **4/4 checks + clean teardown PASS** (24-month Personal forecast matched `GET /dashboard/summary` `availableCashToday` to the exact penny with `0p` daily/monthly drift; `optimistic <= expected <= conservative` ordering verified on Household view; live temporary fixed-term debts produced exact `12,723p` Personal vs `22,723p` Household debt drop in August 2027 under RLS; `months=0`, `months=60`, `mode=invalid` rejected with `400`; all temporary debts deleted cleanly).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive `GET /forecast` endpoint; zero breaking changes to any existing mobile screen or store. The interactive **24-Month Forecast** tab (`ForecastView.tsx` inside `AnalyticsScreen.tsx`) will consume `GET /forecast` in **Phase 11, Milestone 11.6**.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or deploy to Render) and open **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard**, **Money Hub** (`Accounts`, `Budgets`, `Bills`, `Savings`), **Transactions**, and **Analytics** — confirm all screens load cleanly with zero error banners after registering `ForecastModule` in `AppModule`.
3. *(Optional quick API spot-check)* While signed into the backend, confirm `GET /forecast?months=24&view=personal&mode=expected` returns 24 months with exact starting cash matching your **Dashboard** `Safe to Spend` spendable cash balance. *(Full visual 24-month trajectory & tap-to-inspect monthly derivation UI ships in Phase 11, Milestone 11.6.)*

### Notes / Limitations

- Next roadmap milestone is **Phase 7, Milestone 7.3**: Isolated What-If Scenario Simulator (`public.financial_scenarios` migration + `ScenariosModule` supporting all 13 templates).



---

## 2026-12-04 — Phase 7, Milestone 7.3: Isolated What-If Scenario Simulator (`ScenariosModule`) (Completes Phase 7)

### What Was Changed

- Created and applied forward Supabase migration `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261204131500_financial_scenarios.sql` on live Supabase Cloud (`your-supabase-project-ref`):
  - Added `public.financial_scenarios` with `CHECK` constraints across all 13 scenario templates + `composite` (`purchase`, `vehicle`, `phone_finance`, `personal_loan`, `credit_payoff`, `balance_transfer`, `asset_sale`, `savings_change`, `holiday`, `salary_change`, `income_loss`, `unexpected_repair`, `debt_consolidation`, `composite`), `assumptions_mode` (`optimistic | expected | conservative`), `owner_scope` (`personal | household`), `parameters_json`, `converted_at`, `updated_at` trigger, indexes, and strict personal vs household RLS (`Rule F4` & `Rule F6`, owner-only `DELETE`).
- Extended `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/forecast.util.ts` with backwards-compatible per-month `monthlyOverrides` (`incomeDeltaMinor`, `fixedExpenseDeltaMinor`, `variableExpenseDeltaMinor`, `savingsDeltaMinor`, `savingsDirectDeltaMinor`) and optional future `start_date` on `ForecastDebtInput` so hypothetical future financed debts activate cleanly on their start month.
- Built pure isolated What-If simulator `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/scenario-simulator.util.ts` (`simulateWhatIfScenario`):
  - Deep-clones the 24-month `ForecastInput` so caller data and real tables remain strictly untouched (`mutatedRealData: false`, `Rule F11`).
  - Supports all **13 templates + `composite`**, computes full side-by-side baseline vs scenario comparisons (ending spendable/savings/debt/net-position deltas, interest delta, first-month & average monthly disposable deltas, lowest balance delta, cash shortage introduction/resolution, and per-month `monthlyDeltas[]`), surfaces explicit `unconfirmedAssumptions[]`, and generates a `convertibleActionsPreview[]`.
- Created `ScenariosModule` vertical slice (`src/repositories/scenarios.repository.ts`, `src/services/scenarios.service.ts`, `src/controllers/scenarios.controller.ts`, `src/module/scenarios.module.ts`) and registered it in `src/app.module.ts`:
  - Auth-guarded routes: `GET /scenarios`, `GET /scenarios/:id`, `POST /scenarios`, `PUT /scenarios/:id`, `DELETE /scenarios/:id`, `POST /scenarios/simulate` (supports ad-hoc inline payloads or saved `scenario_id`), and `POST /scenarios/:id/convert`.
  - `POST /scenarios/:id/convert` enforces an explicit `{ confirm: true }` safety gate (`400` otherwise), `409 ConflictException` idempotency guard when `converted_at` is already stamped, and full compensating rollback if any downstream insert fails.
- Added TDD test suite `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/scenarios.service.spec.ts` covering the SQL migration, all 14 scenario types, and service conversion guards, and checked off **Milestone 7.3** (completing all of **Phase 7**) in `DOCS/PRD.md`.

### Why It Was Changed

- Lets users safely test major financial decisions (sofa/car/phone finance, loans, 0% transfers, payoffs, asset sales, holidays, raises, income loss, unexpected repairs, consolidation, or combined plans) side-by-side against their real 24-month forecast without polluting real records unless explicitly confirmed.

### How It Works

- `ScenariosService.simulate` hydrates the caller's RLS-scoped `ForecastInput` via `ForecastService.buildForecastInput()` and executes `simulateWhatIfScenario()` strictly in memory.
- Only when the user calls `POST /scenarios/:id/convert` with `{ confirm: true }` does the service materialize concrete `planned_events` and/or `debts` and stamp `converted_at` (with full rollback on error).

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261204131500_financial_scenarios.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/scenario-simulator.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/scenarios.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/scenarios.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/scenarios.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/scenarios.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/scenarios.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/forecast.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/scenarios.service.spec.ts` (5 comprehensive tests verifying SQL migration constraints/RLS, all 13 individual scenario templates + `composite` exact-penny deltas, `mutatedRealData: false`, baseline immutability, `Rule F11` temporary holiday isolation, `{ confirm: true }` `400` gate, `409` idempotency, and compensating rollback).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live HTTP/RLS smoke checks + clean teardown on port 3982 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **30/30 suites, 226/226 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks (port `3982`): **4/4 checks + clean teardown PASS** (personal scenario hidden from partner with `404`, household scenario readable by partner with owner-only `DELETE` `404`; `POST /scenarios/simulate` returned `mutatedRealData: false`, exact `-170,000p` ending spendable delta, `2` convertible actions previewed, and zero real DB mutation; `POST /scenarios/:id/convert` rejected missing `confirm: true` with `400`, converted cleanly on `{ confirm: true }` creating 1 real planned event + 1 real debt, blocked duplicate conversion with `409`, and deleted all temporary records cleanly).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive `/scenarios` API and `financial_scenarios` table; zero breaking changes to any existing mobile screen. The interactive **What-If Simulator** screen (`WhatIfSimulatorView.tsx` inside `AnalyticsScreen.tsx`) will consume these endpoints in **Phase 11, Milestone 11.6**.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or deploy to Render) and launch **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard**, **Money Hub** (`Accounts`, `Budgets`, `Bills`, `Savings`), **Transactions**, and **Analytics** — confirm everything loads cleanly with live Supabase Cloud balances and zero error banners after registering `ScenariosModule`.
3. *(Interactive What-If scenario builder, 13 preset templates, side-by-side comparison cards, and `"Convert to Planned Events"` confirmation dialog will be wired in Phase 11, Milestone 11.6.)*

### Notes / Limitations

- **Phase 7 is 100% complete (`27/54` PRD milestones complete — halfway through the master roadmap!).**
- Next roadmap milestone is **Phase 8, Milestone 8.1**: `statement_imports` & `statement_import_rows` Schema + Extensible Parser Registry (HSBC UK, Chase UK, Revolut UK local CSV/PDF extraction).



---

## 2026-12-04 — Phase 8, Milestone 8.1: `statement_imports` & `statement_import_rows` Schema + Extensible Local UK Bank Parser Registry

### What Was Changed

- Created and applied forward Supabase migration `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261204145500_statement_imports_schema.sql` on live Supabase Cloud (`your-supabase-project-ref`):
  - Idempotently ensured `public.transactions.import_fingerprint` and partial unique index `idx_transactions_account_import_fingerprint` (`UNIQUE (account_id, import_fingerprint) WHERE import_fingerprint IS NOT NULL`).
  - Created `public.statement_imports` (`UNIQUE (account_id, file_hash)` for 100% file-level idempotency, `institution` check across `'hsbc' | 'chase' | 'revolut' | 'generic_csv'`, `file_format` check `'csv' | 'pdf'`, `status` check `'review' | 'confirmed' | 'cancelled'`, reconciliation balance columns, zero raw file storage).
  - Created non-recursive `SECURITY DEFINER` helper `public.can_access_statement_import(p_import_id, p_user_id)` and `public.statement_import_rows` (signed integer-pence `amount_minor`, `balance_after_minor`, `suggested_type`, `confidence_score 0..100`, `row_status`, deterministic `fingerprint`, and `UNIQUE (import_id, row_index)`) with strict PostgreSQL RLS (`Rule F4`, `Rule F6`, `Rule F12`).
- Added pure-JS CommonJS `pdf-parse@1.1.4` (`package.json`, zero native binaries, Render Free Tier compatible) wrapped cleanly in `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/pdf-text-extractor.util.ts` (`extractPdfTextLocally`) with Y-coordinate visual table-row reconstruction and uncompressed PDF stream fallback — **100% local in Node.js with zero external AI or third-party upload (`Rule F12`)**.
- Built extensible `StatementParserRegistry` and concrete UK bank adapters under `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/`:
  - `statement-parser.types.ts`: `StatementParserAdapter` interface, SHA-256 `computeFileHash()`, occurrence-indexed `computeRowImportFingerprint()` (preserving twin same-day identical charges while colliding 100% on statement re-upload), RFC-4180 `parseCsvRows()`, exact integer-pence `parseUkMoneyToMinor()`, and UTC `parseUkDateToIso()`.
  - `hsbc-uk.parser.ts`: HSBC UK CSV (headerless 3-column & 4/5-column) and PDF (`BALANCE BROUGHT/CARRIED FORWARD`, date-carried multi-row transactions, `VIS`/`DD`/`SO`/`CR`/`BP`/`ATM`/`)))` codes).
  - `chase-uk.parser.ts`: Chase UK CSV & PDF (skips `Declined`/`Failed`/`Reverted` rows, reconciles balances).
  - `revolut-uk.parser.ts`: Revolut UK CSV & PDF (skips `REVERTED`/`FAILED`/`PENDING`, deducts `Fee` into net integer pence for exact `0p` reconciliation, flags non-GBP rows).
  - `generic-csv.parser.ts`: Generic UK CSV fallback adapter.
  - `statement-parser.registry.ts` & `index.ts`: Pluggable registry supporting explicit `institution` selection or automatic bank format auto-detection plus exact opening/closing balance reconciliation diff.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/statement-parsers.spec.ts` (6 tests with anonymized HSBC, Chase, Revolut, and Generic CSV & synthetic PDF fixtures) and checked off **Milestone 8.1** in `DOCS/PRD.md`.

### Why It Was Changed

- Establishes a privacy-preserving, idempotent UK bank statement import schema and local parser registry ready for **Milestone 8.2** (deterministic classifier, transfer & credit-card repayment deduplication) and **Milestone 8.3** (`ImportsModule` review queue & atomic confirmation API) without ever uploading raw bank statements to external AI providers.

### How It Works

- `StatementParserRegistry.parseStatement()` hashes the raw uploaded buffer (`SHA-256`), extracts text locally in Node (`pdf-parse` for PDFs, RFC-4180 CSV parser for CSVs), selects or auto-detects the bank adapter (`HSBC`, `Chase`, `Revolut`, or `Generic CSV`), parses all amounts in exact integer pence and UTC dates, assigns occurrence-indexed row fingerprints, and reconciles opening vs closing balances.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261204145500_statement_imports_schema.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/statement-parser.types.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/pdf-text-extractor.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/hsbc-uk.parser.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/chase-uk.parser.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/revolut-uk.parser.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/generic-csv.parser.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/statement-parser.registry.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/index.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/statement-parsers.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/package.json`
- `/Users/eduardobrito/Desktop/finance-app-backend/package-lock.json`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/statement-parsers.spec.ts` (6 tests covering SQL migration constraints/RLS, UK money/date/CSV utilities, HSBC UK headerless CSV & date-carried PDF `0p` reconciliation, Chase UK CSV & PDF declined-row skipping, Revolut UK CSV fee accounting & PDF parsing, Generic UK CSV fallback, twin same-day fingerprint uniqueness, and invalid PDF rejection).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live Supabase Cloud RLS & constraint smoke checks + clean teardown
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **31/31 suites, 232/232 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud RLS & constraint smoke checks: **4/4 checks + clean teardown PASS** (personal import & rows hidden from partner under RLS; `UNIQUE (account_id, file_hash)` rejected duplicate upload with PostgreSQL `23505`; joint account import & rows visible to partner via `can_access_statement_import()` with owner-only `DELETE` enforced; invalid institution & out-of-range confidence score rejected with `23514`; clean teardown left 0 smoke rows).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive database tables and local backend parser utilities; zero breaking changes to any existing mobile screen. The mobile statement import & reconciliation modal (`StatementImportModal.tsx`) will consume the review queue API in **Phase 11, Milestone 11.4** after Milestones 8.2 & 8.3 complete the backend pipeline.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or deploy to Render) and launch **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard**, **Money Hub** (`Accounts`, `Budgets`, `Bills`, `Savings`), **Transactions**, and **Analytics** — confirm all screens load cleanly with your live balances and zero error banners after applying the `statement_imports` migration on Supabase Cloud.
3. *(Interactive CSV/PDF bank statement upload & review queue UI wires into `TransactionsScreen` and `AccountsTab` in Phase 11, Milestone 11.4 once Milestones 8.2–8.3 expose the `/imports` API.)*

### Notes / Limitations

- Next roadmap milestone is **Phase 8, Milestone 8.2**: Deterministic Classifier, Transfer/Debt Deduplication & Reconciliation Engine.



---

## 2026-12-04 — Phase 8, Milestone 8.2: Deterministic Statement Classifier, Transfer/Debt Deduplication & Reconciliation Engine

### What Was Changed

- Built pure deterministic UK merchant normalizer & category matcher `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/merchant-normalizer.util.ts`:
  - `normalizeUkMerchantName()` strips HSBC/Chase/Revolut payment prefixes (`VIS`, `)))`, `DD`, `SO`, `BP`, `CR`, `TFR`, `CARD PAYMENT TO`, `DIRECT DEBIT TO`), card numbers, store/branch IDs, references, and trailing country codes into clean human-readable UK merchant names.
  - `suggestCategoryForMerchant()` deterministically maps normalized UK merchants and keywords onto the caller's actual `categories` UUIDs with zero hardcoded IDs.
- Built pure 7-stage deterministic classifier, deduplicator & balance reconciler `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/statement-classifier.util.ts` (`classifyAndReconcileStatement`):
  1. **Duplicate & Mirror Deduplication (`Rule F5` & `Rule F12`):** Detects exact `import_fingerprint` collisions (`confidenceScore: 100`), manual same-account duplicates (`±1` day), cross-account **HSBC ↔ Chase ↔ Revolut** internal transfer mirrors (`±2` days, preventing double transfers & fake income), and credit-card statement repayment mirrors (`±3` days, preventing card + checking double-counting).
  2. **Debt & Credit Card Repayment Detection:** Links card/loan repayments to active `debts` (`suggested_type = 'debt_payment'`, `suggested_debt_id`).
  3. **Internal Transfer Detection:** Links transfers across HSBC, Chase, Revolut, Lloyds, Monzo, and Savings accounts (`suggested_type = 'transfer'`, `suggested_transfer_account_id`).
  4. **Refund Detection (`Rule F5`):** Flags merchant refunds (`suggested_type = 'refund'`) and inherits the matching expense category rather than inflating Income.
  5. **Salary & Income Detection:** Matches active `income_sources` and UK salary/interest/cashback cues (`suggested_type = 'income'`).
  6. **Recurring Bill, Planned Event & Historical Category Matching:** Links active recurring bills (`matchedRecurringId`), matches open planned events 1-to-1 (`matchedPlannedEventId` ready for Milestone 8.3 confirmation), and reuses historical merchant-to-category memory before falling back to UK keyword rules.
  7. **Confidence Thresholding (`review_required`) & Balance Reconciliation:** Automatically flags low-confidence (`< 75`), non-GBP, ambiguous transfer/debt, or uncategorized expense rows as `review_required` with plain-English `reviewReasons[]`, and computes exact opening-vs-closing reconciliation (`reconciled | mismatch | unavailable`, `reconciledBalanceDiffMinor`, and per-status/per-type counts).
- Exported both modules from `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/index.ts`, added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/statement-classifier.spec.ts`, and checked off **Milestone 8.2** in `DOCS/PRD.md`.

### Why It Was Changed

- Guarantees bank statement imports never inflate expenses/income with internal transfers, never double-count credit card repayments or previously imported statements, match recurring bills & planned events cleanly, and require human review whenever confidence is low — all 100% locally in Node with zero external AI upload (`Rule F12`).

### How It Works

- `classifyAndReconcileStatement()` takes a `ParsedStatementResult` from Milestone 8.1 plus RLS-scoped accounts, categories, debts, income sources, recurring bills, open planned events, and existing transactions, and produces review-queue-ready `ClassifiedStatementRow[]` and `StatementReconciliationSummary` strictly in integer pence.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/merchant-normalizer.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/statement-classifier.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/statement-classifier.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/statement-parsers/index.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/statement-classifier.spec.ts` (4 comprehensive end-to-end tests verifying UK merchant normalization, full HSBC statement classification with recurring/planned-event/refund/transfer/debt/salary matching & `0p` reconciliation, cross-account HSBC↔Chase transfer & Barclaycard repayment mirror deduplication + exact fingerprint collision, and `review_required` flagging for unknown merchants, ambiguous transfers, non-GBP Revolut rows, and balance mismatches).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **32/32 suites, 236/236 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Pure backend classification engine consumed next by **Milestone 8.3 (`ImportsModule` REST API)** and surfaced in the mobile app in **Phase 11, Milestone 11.4** (`StatementImportModal.tsx`); zero breaking changes to any existing screen.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or deploy to Render) and launch **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard**, **Money Hub** (`Accounts`, `Budgets`, `Bills`, `Savings`), **Transactions**, and **Analytics** — confirm all screens load cleanly with live balances and zero error banners.
3. *(Interactive row-by-row review queue, duplicate badges, `review_required` filter, and confirm button wire into `StatementImportModal.tsx` in Phase 11, Milestone 11.4 right after Milestone 8.3 exposes the `/imports` endpoints.)*

### Notes / Limitations

- Next roadmap milestone is **Phase 8, Milestone 8.3**: Review Queue & Idempotent Confirmation API (`ImportsModule` — `POST /imports/parse`, `GET /imports/:id`, `PATCH /imports/:id/rows/:rowId`, `POST /imports/:id/confirm`, completing all of Phase 8).



---

## 2026-12-07 — Phase 8, Milestone 8.3: Review Queue & Idempotent Confirmation API (`ImportsModule`) (Completes Phase 8)

### What Was Changed

- Raised Express JSON/urlencoded body limits to `15mb` in `/Users/eduardobrito/Desktop/finance-app-backend/src/main.ts` so up to `10 MB` base64-encoded UK bank PDF statements upload cleanly.
- Hardened `/Users/eduardobrito/Desktop/finance-app-backend/src/middleware/request-logger.middleware.ts` to redact `file_content_base64`, `csv_text`, `raw_statement`, `raw_content`, and `statement_text` keys so raw bank statements are never logged (`Rule F18`).
- Created `ImportsModule` vertical slice (`src/repositories/imports.repository.ts`, `src/services/imports.service.ts`, `src/controllers/imports.controller.ts`, `src/module/imports.module.ts`) and registered it in `src/app.module.ts`:
  - `POST /imports/parse`: parses uploaded HSBC UK, Chase UK, Revolut UK, or Generic CSV/PDF statements 100% locally in Node (zero external AI upload, `Rule F12`), checks `UNIQUE (account_id, file_hash)` for idempotent re-uploads (`alreadyImported: true`), classifies & deduplicates via Milestone 8.2, and persists the review queue (`statement_imports` + `statement_import_rows`) with rollback on error.
  - `GET /imports` & `GET /imports/:id`: returns import metadata, ordered review-queue rows, and live balance reconciliation summary.
  - `PATCH /imports/:id/rows/:rowId`: lets users override merchant, `suggested_type`, category, transfer account, debt link, or `row_status`, automatically promoting reviewed `review_required` rows to `ready` and blocking edits on confirmed imports with `409 Conflict`.
  - `POST /imports/:id/confirm`: enforces the `review_required` gate (`400` until resolved/skipped or explicitly overridden), commits approved expenses/income/refunds/transfers/debt payments with `import_fingerprint` stamped, reconciles matching open `planned_events` 1-to-1 (`Rule F8`), guarantees `alreadyConfirmed: true` idempotency on replay, and executes full compensating rollback (reverting transactions, debt payments, debt balances, planned events, and row statuses) if any step fails mid-batch.
  - `DELETE /imports/:id`: removes unconfirmed imports cleanly (blocks deleting confirmed audit records with `409`).
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/statement-imports.spec.ts` (4 comprehensive end-to-end tests with anonymized HSBC CSV & PDF, Chase CSV, and Revolut CSV fixtures) and checked off **Milestone 8.3** (completing all of **Phase 8**) in `DOCS/PRD.md`.

### Why It Was Changed

- Completes the end-to-end backend UK bank statement import workflow with strict human-in-the-loop review, 100% file & row idempotency, zero double-counting of transfers/repayments/planned bills, zero raw statement logging, and atomic rollback safety (`Rules F5, F8, F12, F18`).

### How It Works

- Uploaded base64 PDFs or CSVs are decoded in memory, hashed (`SHA-256`), parsed locally via `StatementParserRegistry`, classified via `classifyAndReconcileStatement()`, stored in the RLS-protected review queue, edited via `PATCH`, and atomically committed via `POST /imports/:id/confirm` into `TransactionsService`, `DebtsService`, and `CalendarService.reconcileEvent()`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/imports.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/imports.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/imports.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/imports.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/statement-imports.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/main.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/middleware/request-logger.middleware.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/statement-imports.spec.ts` verifying raw-statement log redaction (`Rule F18`), anonymized HSBC CSV/PDF + Chase CSV + Revolut CSV local parsing & file-hash idempotency, `review_required` `400` gate, `PATCH` row override & `409` confirmed guard, atomic commit + 1-to-1 planned-event reconciliation + idempotent replay, and full compensating rollback on mid-batch DB failure.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 5 live HTTP/RLS smoke checks + exact 0p balance restoration on port 3981 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **33/33 suites, 240/240 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks (port `3981`): **5/5 PASS** (`POST /imports/parse` base64 HSBC CSV + `alreadyImported: true` on re-upload; partner blocked with `404` on personal import; `400` review gate + `PATCH` row skip; `POST /imports/:id/confirm` committed 2 rows, reconciled temporary Octopus planned event 1-to-1, replayed with `alreadyConfirmed: true` & `0` duplicates, blocked post-confirm `PATCH` with `409`; full teardown restored checking balance with exact `0p` drift).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive `/imports` REST API; zero breaking changes to any existing mobile screen. **Phase 11, Milestone 11.4** (`StatementImportModal.tsx`) will consume `POST /imports/parse`, `GET /imports/:id`, `PATCH /imports/:id/rows/:rowId`, and `POST /imports/:id/confirm` directly.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or deploy to Render) and launch **Cadence** signed into your account.
2. Pull-to-refresh **Dashboard**, **Money Hub** (`Accounts`, `Budgets`, `Bills`, `Savings`), **Transactions**, and **Analytics** — confirm all screens load cleanly with your live balances and zero error banners after registering `ImportsModule` and updating Express payload limits.
3. *(Interactive CSV/PDF bank statement picker, opening/closing balance reconciliation banner, duplicate/review filters, and confirm button will be wired in Phase 11, Milestone 11.4.)*

### Notes / Limitations

- **Phase 8 is 100% complete (`30/54` PRD milestones complete!).**
- Next roadmap milestone is **Phase 9, Milestone 9.1**: Upgrade `AnalyticsService` With Cash-Flow Breakdowns & Factual Insights.



---

## 2026-12-07 — Phase 9, Milestone 9.1: Upgrade `AnalyticsService` With Cash-Flow Breakdowns & Factual Insights

### What Was Changed

- Built pure deterministic Analytics v2 & Factual Insights engine `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/analytics-v2.util.ts` (`calculateAnalyticsV2`):
  - Preserved 100% backwards compatibility with existing `byCategory`, `byNature`, and `summary` fields (excluding transfers/settlements and netting refunds per `Rule F5`).
  - Added all **9 cash-flow breakdowns** in exact integer pence + major `£`:
    1. `fixedVsVariable` (Fixed vs Variable spend & shares)
    2. `essentialVsDiscretionary` (Essential vs Discretionary spend & shares)
    3. `topMerchants` (Top 10 refund-netted merchants using `merchant_normalized` / `normalizeUkMerchantName`)
    4. `averageMonthlySpend` + `spendVsAverageDelta` / `spendVsAveragePercent` (vs trailing 3-month average)
    5. `monthlyDebtRepayments` (from `debt_payments`, strictly separated from consumption spend)
    6. `actualNetSavings` vs `plannedMonthlySavings` (from `saving_goal_contributions` / net savings transfers)
    7. `netCashFlow` (`income - expense - debtRepayments`)
    8. `netFinancialPosition` (`liquidSpendable + totalSavings - totalDebt`)
    9. `recurringTrend` (current recurring spend vs trailing 3-month average with `rising | stable | falling` direction)
  - Generated all **7 factual, explainable, non-judgmental, emoji-free insights (`Rule F13`, zero arbitrary health score)**: `pre_payday_low_balance`, `overdraft_usage`, `repeated_emergency_withdrawal`, `rising_recurring_commitments`, `upcoming_promo_expiry` (never alarming on healthy on-track 0% instalment plans), `category_spike` (`>= +30%` and `>= £30` vs trailing average), and `savings_shortfall_risk`.
- Upgraded `/Users/eduardobrito/Desktop/finance-app-backend/src/services/analytics.service.ts`, `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/analytics.controller.ts`, and `/Users/eduardobrito/Desktop/finance-app-backend/src/module/analytics.module.ts`:
  - Added optional `cycle_mode=calendar|payday` query support on `GET /analytics` alongside `month`, `year`, and `filter` (`my_share | household | combined`).
  - Wired `@Optional()` `AccountsRepository`, `DebtsRepository`, `SavingsRepository`, and `BudgetsRepository` in parallel under RLS and exported `AnalyticsService` for Phase 12 AI tools.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/analytics-v2.spec.ts` (4 tests) and checked off **Milestone 9.1** in `DOCS/PRD.md`.

### Why It Was Changed

- Replaces shallow pie-only summaries with true Fixed/Variable, Essential/Discretionary, Top Merchants, Debt Repayments, Actual Net Savings, Net Cash Flow, Net Financial Position, Recurring Trend, and calm factual anomaly insights without arbitrary financial health scores (`Rule F13`).

### How It Works

- `GET /analytics` computes the requested UTC calendar month or payday cycle window, fetches active-period + trailing 3-month historical transactions alongside RLS-scoped accounts, debts, debt payments, saving goals/contributions, recurring bills, and budgets in parallel, and delegates all arithmetic and insight generation to `calculateAnalyticsV2()`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/analytics-v2.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/analytics-v2.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/analytics.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/analytics.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/analytics.module.ts`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/analytics-v2.spec.ts` verifying all 9 cash-flow breakdowns with refund netting & transfer exclusion, all 7 factual insights with zero emojis and zero health score, non-alarm behavior for healthy on-track 0% instalment plans, `cycle_mode=payday` bounds, and `400` validation guards.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test
TZ=Europe/London npm test
npm run lint
npm run build
# Plus 4 live HTTP/RLS smoke checks on port 3980 against Supabase Cloud
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **34/34 suites, 244/244 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP/RLS smoke checks (port `3980`): **4/4 PASS** (`my_share`, `household`, `combined`, and `cycle_mode=payday` returned complete v2 payloads with zero `healthScore`; Eduardo & Monica `my_share` `netFinancialPosition.liquidSpendableMinor` matched each user's Personal Dashboard `availableCashToday` to `0p` drift; invalid `filter`/`cycle_mode` rejected with `400`).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- 100% backwards compatible with existing `AnalyticsScreen.tsx` (`byCategory`, `byNature`, `summary` preserved identically); **Phase 11, Milestone 11.5** (`SpendingAnalyticsView.tsx`) will render all new v2 cash-flow breakdowns, Top Merchants, Payday vs Calendar toggle, and factual insight cards.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `finance-app-backend`, or deploy to Render) and launch **Cadence** signed into your account.
2. Open the **Analytics** tab — verify the Category & Nature charts, Income/Expense/Net totals, month selector (`<` / `>`), and **Combined / My Share / Household** filter buttons all load smoothly with zero error banners.
3. Pull-to-refresh **Dashboard** and **Transactions** to confirm zero regressions across the app. *(The full Fixed/Variable, Essential/Discretionary, Top Merchants, Net Financial Position, and Factual Insights cards wire directly into this upgraded payload in Phase 11, Milestone 11.5.)*

### Notes / Limitations

- Next roadmap milestone is **Phase 9, Milestone 9.2**: Configurable Calm `AlertsModule` (`alert_preferences` & `financial_alerts` migration + deterministic `90/60/30/7`-day promo & cash-flow alert engine — completes all of Phase 9).



---

## 2026-12-07 — Reorganize Backend & Frontend Into Option A Domain Subfolders + Dedicated `src/ai/` Main Folder

### What Was Changed

- **Backend (`finance-app-backend/src/`) — 115 files reorganized with zero runtime/API behavior changes:**
  - **Dedicated `src/ai/` main folder** isolating 100% of backend AI logic:
    - `src/ai/controllers/ai-chat.controller.ts`
    - `src/ai/services/{ai.service.ts, ai-chat.service.ts, action-router.service.ts, tool-registry.service.ts}`
    - `src/ai/providers/{gemini-provider.service.ts, ollama-provider.service.ts, openai-provider.service.ts}`
    - `src/ai/repositories/ai-chat.repository.ts`
    - `src/ai/core/{actions.ts, models.ts, prompts.ts, types.ts}`
    - `src/ai/module/{ai.module.ts, ai-chat.module.ts}`
  - **Option A (`ed-project-backend`) one-subfolder-per-domain convention** across all remaining backend layers:
    - `src/controllers/<domain>/<domain>.controller.ts` (22 domain subfolders)
    - `src/services/<domain>/<domain>.service.ts` (22 domain subfolders, including `dashboard/` and `dashboard-summary/`)
    - `src/repositories/<domain>/<domain>.repository.ts` (17 domain subfolders)
    - `src/module/<domain>/<domain>.module.ts` (21 domain subfolders, including `supabase/`)
    - `src/mappers/user/user.mapper.ts`, `src/exceptions/user/user.exception.ts`, `src/models/user.dto.ts`
    - `src/utils/{accounts, analytics, budgets, calendar, common, dashboard, debts, forecast, savings, statement-parsers, transactions}/...`
  - Updated all imports across `src/`, `test/unit/`, `test/scripts/`, and `test/*.e2e-spec.ts`, removed legacy `src/services/ai/`, and preserved `src/main.ts` / `src/app.module.ts` so `nest build` still emits `dist/main.js` identically for Render.
  - Updated `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md` to document the canonical Option A + `src/ai/` layout.
- **Frontend (`finance-app/src/`) — 29 files reorganized with zero runtime/UI behavior changes:**
  - Created matching dedicated `src/ai/` main folder (`components/`, `screens/`, `services/`, `types/`), domain-grouped `src/screens/<area>/` and `src/services/<domain>/`, and kept `src/components/ui/` strictly for pure design-system primitives.

### Why It Was Changed

- Aligns `finance-app-backend` with the scalable one-subfolder-per-domain structure (`ed-project-backend` Option A) while isolating all existing and upcoming Phase 12–13 Local-First AI code inside a single `src/ai/` main folder on both backend and frontend.

### How It Works

- Pure structural file move and TypeScript import rewrite — zero database migrations, zero endpoint URL changes, zero JSON contract changes, and zero native mobile config changes (`App.tsx`, `app.config.js`, `app.json`, and `assets/` untouched).

### Files Created

- New Option A domain subfolders across `finance-app-backend/src/{ai, controllers, services, repositories, module, mappers, exceptions, utils}/` and `finance-app/src/{ai, screens, services}/`.

### Files Modified

- Rewrote relative/root imports across `finance-app-backend/{src, test}/` and `finance-app/{App.tsx, src}/`.
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Updated import paths across all 34 backend unit test suites (`test/unit/*.spec.ts`), `test/scripts/`, and `test/app.e2e-spec.ts` as well as frontend Jest specs (`src/tests/*.spec.ts`).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus live built dist/main.js boot smoke check on port 3979 against Supabase Cloud

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **34/34 suites, 244/244 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors** (`dist/main.js` emitted cleanly).
- Live Supabase Cloud boot smoke check (`PORT=3979`): **PASS** (`GET /` HTTP `200`, `GET /health` HTTP `200` `database: 'connected'`, plus authenticated `/dashboard/summary`, `/analytics`, and `/forecast` HTTP `200`).
- Frontend: `npx tsc --noEmit` **0 errors**, Jest **8/8 suites (29/29 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Zero UX or visual regressions; Metro resolves all reorganized frontend imports cleanly (`npx expo start -c` recommended once to flush Metro's file-path cache after moving files).

### How to Test This in the Frontend

1. Restart the NestJS backend (`cd /Users/eduardobrito/Desktop/finance-app-backend && npm run start:dev`) and confirm it boots with zero module-not-found errors.
2. Start Expo with a cleared Metro cache (`cd /Users/eduardobrito/Desktop/finance-app && npx expo start -c`) so Metro indexes the new `src/ai/`, `src/screens/<area>/`, and `src/services/<domain>/` file paths cleanly.
3. Open **Cadence** on your Android phone or emulator, sign in (if prompted), and verify all 5 bottom tabs load cleanly with live data and zero red-screen import errors:
   - **Dashboard**: balances, Safe-to-Spend, payday countdown, and Couple Ledger load normally; pull-to-refresh works cleanly.
   - **Money Hub**: tap through **Accounts**, **Budgets**, **Bills**, **Categories**, and **Savings** segments and confirm each tab renders cleanly.
   - **Transactions**: verify the transaction ledger loads, tap **+** to open `TransactionForm`, and confirm accounts/categories populate.
   - **Analytics**: switch between **Combined**, **My Share**, and **Household** and confirm charts render cleanly.
   - **Settings**: confirm profile preferences and theme switcher load cleanly.
4. **Verify Dedicated `src/ai/` Flow**: tap the **AI Assistant** button/floating icon (from header or floating CTA) to open `AppAiChatModal` / `AiChatScreen`, send a quick prompt (e.g., `"What is my balance?"`), and confirm the AI modal, draft cards, and backend `src/ai/` pipeline respond normally.

### Notes / Limitations

- All future backend modules (starting with **Phase 9, Milestone 9.2 `AlertsModule`**) will be created directly inside this canonical Option A layout, and all Phase 12–13 Local-First AI work will live inside `src/ai/` in both repos.



---

## 2026-12-07 — Bulletproof DTOs & Pure Mappers (Batch 1 of 3: Global `ValidationPipe` + 9 Core Domains)

### What Was Changed

- **Validation Foundation:**
  - Installed `class-validator` (`^0.15.1`) and `class-transformer` (`^0.5.1`) in `/Users/eduardobrito/Desktop/finance-app-backend/package.json`.
  - Enabled global `ValidationPipe({ whitelist: true, transform: true })` in `/Users/eduardobrito/Desktop/finance-app-backend/src/main.ts` so every DTO-typed endpoint validates input types at runtime and strips unexpected/injected fields before hitting services or Supabase.
- **9 Core Domain DTOs (`src/models/*.dto.ts`) & Pure Mappers (`src/mappers/<domain>/<domain>.mapper.ts`):**
  1. **`auth`**: `auth.dto.ts` (`LoginDto`, `SignUpDto`, `UpdatePasswordDto`, `RefreshTokenDto`) + `mappers/auth/auth.mapper.ts` (`AuthMapper`), wired into `AuthController`, `AuthService`, and `AuthModule`.
  2. **`user`**: Upgraded `user.dto.ts` (`UpdateUserProfileDto`, `UserProfileResponseDto`) + `mappers/user/user.mapper.ts` (`UserMapper.toProfileResponse`, `toUpdatePersistence`), wired into `UserController`, `UserService`, `UserRepository`, and `UserModule`.
  3. **`household`**: `household.dto.ts` (`InvitePartnerDto`, `InviteActionDto`, `JointTopUpQueryDto`) + `mappers/household/household.mapper.ts` (`HouseholdMapper` extracting partner, invite, joint account, and recurring bill mapping out of `HouseholdService`), wired into `HouseholdController`, `HouseholdService`, and `HouseholdModule`.
  4. **`accounts`**: `accounts.dto.ts` (`CreateAccountDto`, `UpdateAccountDto`, `AccountResponseDto`) + `mappers/accounts/accounts.mapper.ts` (`AccountsMapper` strictly whitelisting DB columns and stripping `id`/`user_id`/`balance_minor` on writes while preserving live APK `PUT /accounts` body `id`), wired into `AccountsController`, `AccountsService`, and `AccountsModule`.
  5. **`account-types`**: `account-types.dto.ts` + `mappers/account-types/account-types.mapper.ts`, wired into `AccountTypesController`, `AccountTypesService`, and `AccountTypesModule`.
  6. **`categories`**: `categories.dto.ts` + `mappers/categories/categories.mapper.ts`, wired into `CategoriesController`, `CategoriesService`, and `CategoriesModule`.
  7. **`expense-natures`**: `expense-natures.dto.ts` + `mappers/expense-natures/expense-natures.mapper.ts`, wired into `ExpenseNaturesController`, `ExpenseNaturesService`, and `ExpenseNaturesModule`.
  8. **`health`**: `health.dto.ts` + `mappers/health/health.mapper.ts`, wired into `HealthService` and `HealthModule`.
  9. **`database`**: `database.dto.ts` (`DatabaseQueryDto`, `DatabaseOrderDto` supporting exact frontend `supabase.ts` defaults including `limit: 0` & `order: null`) + `mappers/database/database.mapper.ts`, wired into `DatabaseController` and `AppModule`.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dto-mappers-batch1.spec.ts` (11 comprehensive `ValidationPipe` + Mapper tests) and updated `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`.

### Why It Was Changed

- Eliminates raw `Record<string, unknown>` request bodies on core auth, profile, household, account, reference, and query routes; protects against mass-assignment attacks (`user_id`, `balance_minor`, `id`); isolates DB↔API shaping into pure domain mappers; and keeps 100% backwards compatibility with the live **Cadence** mobile app.

### How It Works

- Incoming HTTP payloads on Batch 1 routes pass through NestJS's global `ValidationPipe({ whitelist: true, transform: true })`, returning clean HTTP `400` responses on malformed inputs and stripping unknown keys. Services pass validated DTOs through their domain `*Mapper` (`toCreatePersistence` / `toUpdatePersistence`) before repository writes and shape responses via `toResponse` / `toListResponse`.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/auth.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/household.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/accounts.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/account-types.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/categories.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/expense-natures.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/health.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/database.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/auth/auth.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/household/household.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/accounts/accounts.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/account-types/account-types.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/categories/categories.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/expense-natures/expense-natures.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/health/health.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/database/database.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dto-mappers-batch1.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/package.json`, `package-lock.json`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/main.ts`, `src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/user.dto.ts`, `src/mappers/user/user.mapper.ts`
- Controllers, Services, and Modules for `auth`, `user`, `household`, `accounts`, `account-types`, `categories`, `expense-natures`, `health`, and `database`.
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/dto-mappers-batch1.spec.ts` covering real `ValidationPipe({ whitelist: true, transform: true })` enforcement, HTTP `400` rejections, mass-assignment key stripping, exact `supabase.ts` `/db/query` default payload support, and pure Mapper transformations across all 9 Batch 1 domains.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus 7 live HTTP & ValidationPipe smoke checks on dist/main.js (PORT=3978) against Supabase Cloud

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **35/35 suites, 255/255 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP & `ValidationPipe` smoke checks (`PORT=3978`): **7/7 PASS** (`400` on invalid `/auth/login`, `PUT /user/profile`, `POST /accounts`, `POST /db/query`; `200`/`201` on real login, `/health`, `/user/profile`, `/household`, `/accounts`, `/categories`, `/account-types`, `/expense-natures`, and default `/db/query`).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **9/9 suites (30/30 tests passed)**, `expo lint` **0 errors**.

### Frontend Impact

- Zero breaking changes to the live **Cadence** mobile app; existing JSON contracts and `PUT` body `id` flows are preserved identically while malformed payloads now return clear HTTP `400` validation messages.

### How to Test This in the Frontend

1. Restart the NestJS backend (`cd /Users/eduardobrito/Desktop/finance-app-backend && npm run start:dev`) so it boots with the new global `ValidationPipe` and Batch 1 DTOs/Mappers.
2. Open **Cadence** in Expo Go on your emulator (**Pixel_10_Pro**) or phone:
   - **Test Auth DTO Validation:** Sign out from **Settings**, try submitting an invalid email format (e.g. `notanemail`) on **Login**, and confirm the app surfaces a clean error alert (HTTP `400` from `LoginDto`) without crashing. Then sign back in with your real email/password and confirm login succeeds normally.
   - **Test Settings & Profile DTO (`PUT /user/profile`):** Open **Settings**, verify your **Payday Day**, **Minimum Safe Buffer**, and **Linked Partner** (`profile_shares` via `/db/query`) all load cleanly, update **Minimum Safe Buffer** and tap **Save**, confirm it saves cleanly, then restore your preferred value.
   - **Test Accounts & Reference CRUD (`accounts`, `categories`, `account-types`, `expense-natures`):** Open **Money Hub → Accounts**, tap an account, update its name slightly and save (verifying `UpdateAccountDto` accepts `body.id` cleanly), then revert it. Open **Money Hub → Categories** and verify **Categories**, **Natures**, and **Account Types** all load, create, and delete cleanly.
   - **Verify Zero Regressions:** Pull-to-refresh **Dashboard**, **Transactions**, and **Analytics** to confirm everything remains fast and error-free.

### Notes / Limitations

- Next queued hardening task: **DTOs & Mappers — Batch 2 of 3** (`transactions` + `recurring`, `budgets`, `temporary-budgets`, `savings`, `settlements`, `income-sources`, and `calendar`).



---

## 2026-12-07 — Bulletproof DTOs & Pure Mappers (Batch 2 of 3: 7 Core Ledger & Planning Domains)

### What Was Changed

- Added strict runtime-validated `class-validator` / `class-transformer` DTOs (`src/models/*.dto.ts`) importing single-source-of-truth enums from `src/utils/`, and pure domain Mappers (`src/mappers/<domain>/<domain>.mapper.ts`) across all **7 core ledger & planning domains**, wired through Controllers, Services, and Modules:
  1. **`transactions`** (+ `recurring` & `recurring/:id/pay`): `models/transactions.dto.ts` (`AllocationInputDto`, `TransactionsQueryDto`, `CreateTransactionDto`, `UpdateTransactionDto`, `CreateRecurringDto`, `UpdateRecurringDto`, `PayRecurringDto`) + `mappers/transactions/transactions.mapper.ts` (`TransactionsMapper` centralizing persistence column whitelists for both transactions and recurring bills, catching/stripping non-existent columns such as `name` vs `note`).
  2. **`budgets`**: `models/budgets.dto.ts` (`BudgetsQueryDto`, `CreateBudgetDto`, `UpdateBudgetDto`, `DeleteBudgetDto`) + `mappers/budgets/budgets.mapper.ts` (`BudgetsMapper`).
  3. **`temporary-budgets`**: `models/temporary-budgets.dto.ts` (`TemporaryBudgetItemDto`, `CreateTemporaryBudgetDto`, `UpdateTemporaryBudgetDto`) + `mappers/temporary-budgets/temporary-budgets.mapper.ts` (`TemporaryBudgetsMapper` extracting `toItemResponse` / `toPlanResponse` out of `TemporaryBudgetsService`).
  4. **`savings`** (+ `contribute`, `withdraw`, `resilience`): `models/savings.dto.ts` (`SavingsResilienceQueryDto`, `CreateSavingGoalDto`, `UpdateSavingGoalDto`, `ContributeSavingDto`, `WithdrawSavingDto`) + `mappers/savings/savings.mapper.ts` (`SavingsMapper` safely stripping `...selectedGoal` metadata like `user_id`/`created_at` from live APK quick-contribute updates and extracting contribution formatting out of `SavingsService`).
  5. **`settlements`**: `models/settlements.dto.ts` (`CreateSettlementDto`) + `mappers/settlements/settlements.mapper.ts` (`SettlementsMapper` extracting `formatSettlement` out of `SettlementsService`).
  6. **`income-sources`** (+ `cycle`): `models/income-sources.dto.ts` (`IncomeSourcesQueryDto`, `CyclePreviewQueryDto`, `CreateIncomeSourceDto`, `UpdateIncomeSourceDto`) + `mappers/income-sources/income-sources.mapper.ts` (`IncomeSourcesMapper` extracting `formatIncomeSource` out of `IncomeSourcesService`).
  7. **`calendar`** (+ `events`, `projection`, `reconcile`): `models/calendar.dto.ts` (`CalendarEventsQueryDto`, `CalendarProjectionQueryDto`, `CreatePlannedEventDto`, `UpdatePlannedEventDto`, `ReconcileCalendarEventDto`) + `mappers/calendar/calendar.mapper.ts` (`CalendarMapper` extracting stored & virtual event mapping out of `CalendarService`).
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dto-mappers-batch2.spec.ts` (8 comprehensive `ValidationPipe` + Mapper tests), fixed legacy recurring mock column `name` → `note` in `test/unit/transactions.service.spec.ts`, and updated `DOCS/backend_architecture.md`.

### Why It Was Changed

- Eliminates remaining raw `Record<string, unknown>` write bodies across transactions, recurring bills, budgets, and savings; protects every ledger/planning route against malformed inputs and mass assignment; extracts inline formatting into pure domain Mappers; and preserves 100% backwards compatibility with the live **Cadence** mobile app.

### How It Works

- Global `ValidationPipe({ whitelist: true, transform: true })` validates nested DTOs (`allocations[]`, `items[]`), query params, and write payloads at the HTTP boundary while silently stripping client-spread metadata (`user_id`, `created_at`) before domain Mappers build strictly whitelisted DB payloads and clean API responses.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/transactions.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/budgets.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/temporary-budgets.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/savings.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/settlements.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/income-sources.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/calendar.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/transactions/transactions.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/budgets/budgets.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/temporary-budgets/temporary-budgets.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/savings/savings.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/settlements/settlements.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/income-sources/income-sources.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/calendar/calendar.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dto-mappers-batch2.spec.ts`

### Files Modified

- Controllers, Services, and Modules for `transactions`, `budgets`, `temporary-budgets`, `savings`, `settlements`, `income-sources`, and `calendar`.
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/transactions.service.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/dto-mappers-batch2.spec.ts` exercising NestJS `ValidationPipe({ whitelist: true, transform: true })` and pure Mappers across all 7 Batch 2 domains (including exact `TransactionForm`, `BillsTab`, `BudgetsTab`, and `SavingsTab` `...selectedGoal` payloads).
- Updated `test/unit/transactions.service.spec.ts` recurring bill test to pass real DB column `note` instead of non-existent `name`.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus 19 live HTTP & ValidationPipe smoke checks on dist/main.js (PORT=3977) against Supabase Cloud

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **36/36 suites, 263/263 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP & `ValidationPipe` smoke checks (`PORT=3977`): **19/19 PASS** (all 11 Batch 2 `GET` routes HTTP `200`, all 8 malformed Batch 2 `POST` payloads rejected with HTTP `400`).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **9/9 suites (30/30 tests passed)**, `expo lint` **0 errors**.

### Frontend Impact

- Zero breaking changes; all existing mobile transactions, recurring bills, budgets, and savings quick-contribute (`...selectedGoal`) flows work identically with stricter runtime backend validation.

### How to Test This in the Frontend

1. Restart your NestJS backend (`cd /Users/eduardobrito/Desktop/finance-app-backend && npm run start:dev`) so it loads all Batch 2 DTOs and Mappers.
2. Open **Cadence** on your **Pixel_10_Pro** emulator or phone:
   - **Transactions CRUD (`POST`/`PUT`/`DELETE /transactions`):** Open **Transactions** → tap **+** → add a small temporary `£1.00` expense, confirm it appears and updates the account balance, tap it to edit its note and save, then delete it and confirm the balance restores.
   - **Recurring Bills (`POST`/`DELETE /transactions/recurring`):** Open **Money Hub → Bills** → add a temporary recurring bill (e.g., `Test Sub`, `£5.00`), confirm it saves cleanly, then delete it.
   - **Budgets (`POST`/`PUT`/`DELETE /budgets`):** Open **Money Hub → Budgets** → adjust an existing budget limit (or create + delete a test budget) and confirm it saves cleanly without any `400` error.
   - **Savings Quick-Contribute (`PUT /savings` with `...selectedGoal`):** Open **Money Hub → Savings** → confirm existing saving pots load cleanly; create a temporary pot, tap **Add** (quick-contribute) to verify the `...selectedGoal` update passes `UpdateSavingGoalDto` cleanly, then delete the temporary pot.

### Notes / Limitations

- Next queued hardening task: **DTOs & Mappers — Batch 3 of 3** (`debts`, `forecast`, `scenarios`, `imports`, `dashboard`, `analytics`, and `src/ai/`) — the final batch before resuming **Phase 9, Milestone 9.2 (`AlertsModule`)**!



---

## 2026-12-07 — Bulletproof DTOs & Pure Mappers (Batch 3 of 3 — 100% Coverage Across All 23 Backend Domains)

### What Was Changed

- Completed runtime-validated `class-validator` / `class-transformer` DTOs and pure domain Mappers across the remaining **7 backend domains** (achieving **23/23 = 100%** DTO & Mapper coverage across the entire NestJS backend, including dedicated `src/ai/` isolation):
  1. **`debts`**: `models/debts.dto.ts` (`DebtsListQueryDto`, `DebtsSummaryQueryDto`, `CreateDebtDto`, `UpdateDebtDto`, `RecordDebtPaymentDto`, `MarkDebtPaidDto`, `SimulateBalanceTransferDto`) + `mappers/debts/debts.mapper.ts` (`DebtsMapper` extracting `toDebtResponse` and `toPaymentResponse` out of `DebtsService`).
  2. **`forecast`**: `models/forecast.dto.ts` (`ForecastQueryDto`) + `mappers/forecast/forecast.mapper.ts` (`ForecastMapper` extracting budget normalization out of `ForecastService`).
  3. **`scenarios`**: `models/scenarios.dto.ts` (`ScenariosListQueryDto`, `CreateScenarioDto`, `UpdateScenarioDto`, `SimulateScenarioDto`, `ConvertScenarioDto`) + `mappers/scenarios/scenarios.mapper.ts` (`ScenariosMapper`).
  4. **`imports`**: `models/imports.dto.ts` (`ListImportsQueryDto`, `ParseStatementImportDto`, `UpdateImportRowDto`, `ConfirmImportDto`) + `mappers/imports/imports.mapper.ts` (`ImportsMapper`).
  5. **`dashboard`**: `models/dashboard.dto.ts` (`DashboardStatsQueryDto`, `DashboardSummaryQueryDto`) + `mappers/dashboard/dashboard.mapper.ts` (`DashboardMapper` centralizing query normalization & response mapping).
  6. **`analytics`**: `models/analytics.dto.ts` (`AnalyticsQueryDto`) + `mappers/analytics/analytics.mapper.ts` (`AnalyticsMapper` extracting budget mapping out of `AnalyticsService`).
  7. **`src/ai/`**: `src/ai/models/ai-chat.dto.ts` (`ChatMessageDto`, `AiChatRequestDto`, `ConfirmActionDraftDto` preserving 100% of live `TransactionDraftCard` and `AccountDraftCard` fields) + `src/ai/mappers/ai-chat.mapper.ts` (`AiChatMapper` extracting `toSystemContext` and `toChatResponse` out of `AiChatService`).
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dto-mappers-batch3.spec.ts` (7 comprehensive `ValidationPipe` + Mapper tests), updated `test/unit/safe-to-spend-acceptance.spec.ts` to call `DashboardController.getDashboardSummary` with `DashboardSummaryQueryDto`, and updated `DOCS/backend_architecture.md`.

### Why It Was Changed

- Completes 100% Option 2 hardening across all 23 backend domains so every HTTP boundary validates types/enums at runtime via NestJS's global `ValidationPipe({ whitelist: true, transform: true })`, every service delegates DB↔API shaping to a pure domain Mapper, and `src/ai/` remains cleanly self-contained before resuming `DOCS/PRD.md`.

### How It Works

- Every controller route across the entire backend now accepts typed `class-validator` DTOs validated automatically at runtime with single-source-of-truth enums imported from `src/utils/`. All 23 domain Mappers are registered via NestJS DI (with `@Optional()` fallback defaults preserving clean unit testability).

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/debts.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/forecast.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/scenarios.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/imports.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/dashboard.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/analytics.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/models/ai-chat.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/debts/debts.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/forecast/forecast.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/scenarios/scenarios.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/imports/imports.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/dashboard/dashboard.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/analytics/analytics.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/mappers/ai-chat.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dto-mappers-batch3.spec.ts`

### Files Modified

- Controllers, Services, and Modules for `debts`, `forecast`, `scenarios`, `imports`, `dashboard`, `analytics`, and `src/ai/`.
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/safe-to-spend-acceptance.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/dto-mappers-batch3.spec.ts` exercising real NestJS `ValidationPipe` and pure Mappers across all 7 Batch 3 domains (including live `TransactionDraftCard` and `AccountDraftCard` `/ai/confirm-action` payloads).
- Updated `DashboardController` direct-call assertions in `test/unit/safe-to-spend-acceptance.spec.ts` to pass `DashboardSummaryQueryDto`.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus 15 live HTTP & ValidationPipe smoke checks on dist/main.js (PORT=3976) against Supabase Cloud

cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **37/37 suites, 270/270 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP & `ValidationPipe` smoke checks (`PORT=3976`): **15/15 PASS** (all 8 Batch 3 `GET` routes HTTP `200`; all 7 malformed Batch 3 requests rejected with HTTP `400`, including empty `/ai/chat` `message`, `/forecast?months=99`, `/dashboard/summary?view=bogus`, `/analytics?filter=bogus`, bad `/debts`, `/scenarios`, `/imports/parse`).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **9/9 suites (30/30 tests passed)**, `expo lint` **0 errors**.

### Frontend Impact

- Zero breaking changes; **Dashboard**, **Analytics**, and **AI Assistant** (chat + draft confirmation cards) continue operating identically with full runtime DTO validation and clean mapper boundaries on the backend.

### How to Test This in the Frontend

1. Restart your NestJS backend (`cd /Users/eduardobrito/Desktop/finance-app-backend && npm run start:dev`) so all 23 hardened domains boot with the new DTOs and Mappers.
2. Open **Cadence** on your **Pixel_10_Pro** emulator or phone:
   - **Dashboard (`GET /dashboard/summary` & `/dashboard/stats`):** Pull-to-refresh **Dashboard** and verify balances, Safe-to-Spend, payday countdown, and Couple Ledger load cleanly with zero error banners.
   - **Analytics (`GET /analytics`):** Open **Analytics**, switch between **Combined**, **My Share**, and **Household**, switch between **Category** and **Nature**, and browse months — confirm every chart and total updates smoothly.
   - **AI Assistant (`POST /ai/chat` & `POST /ai/confirm-action` inside `src/ai/`):** Open the **AI Assistant** modal/screen, ask `"What is my balance?"` (verify clean AI reply powered by `AiChatRequestDto` + `AiChatMapper`), and optionally test `"Add a £1 coffee expense"` to confirm `TransactionDraftCard` renders and confirms/cancels cleanly.

### Notes / Limitations

- All 23 backend domains now follow Option A folder layout + dedicated `src/ai/` + full `class-validator` DTOs + pure domain Mappers!
- Ready to resume **`DOCS/PRD.md`** at **Phase 9, Milestone 9.2 (`AlertsModule`)** built with full DTOs & Mappers from day one.



---

## 2026-12-07 — Phase 9, Milestone 9.2: Configurable Calm `AlertsModule` (`alert_preferences` & `financial_alerts`) (Completes 100% of Part B Backend Phases 1–9)

### What Was Changed

- Created and applied additive Supabase Cloud migration `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261207134500_financial_alerts_and_preferences.sql`:
  - Added `public.alert_preferences` (`user_id` PK FK `profiles(id)`, `promo_expiry_notice_days INT[] DEFAULT ARRAY[90, 60, 30, 7]`, `upcoming_bill_notice_days INT DEFAULT 3` with `CHECK 0..60`, `low_balance_threshold_minor BIGINT DEFAULT 10000` with `CHECK >= 0`, `notify_overdraft_risk`, `notify_loan_completion`, `notify_missed_savings`, `notify_annual_expenses`, `updated_at`) with strict owner-only RLS (`auth.uid() = user_id`).
  - Added `public.financial_alerts` (`alert_type` check across all 8 calm alert types, `severity` check across `'info' | 'notice' | 'action_needed'`, `dedupe_key`, `title`, `message`, `trigger_date`, `metadata_json`, `is_dismissed`, `UNIQUE (user_id, dedupe_key)`, supporting indexes, and strict owner-only RLS).
- Built pure deterministic evaluator `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/alerts/alerts-evaluator.util.ts` (`evaluateCalmAlerts`):
  - Evaluates all 8 calm, factual, zero-emoji alert types (`Rule F13`): `upcoming_bill`, `card_deadline`, configurable `[90, 60, 30, 7]`-day `promo_expiry` buckets (with exact `£` remaining and `metrics.requiredMonthlyToClearPromoMinor`, never alarming on healthy on-track fixed-term 0% instalments), `loan_completion` (with exact monthly disposable cash recovered), `low_balance`, `overdraft_risk`, `missed_savings` (past day 20 of month), and `annual_expense` (`>= £100` within 45 days).
- Built full Option A `AlertsModule` vertical slice with runtime `class-validator` DTOs and pure Mapper from day 1:
  - `src/models/alerts.dto.ts` (`AlertsQueryDto`, `UpdateAlertPreferencesDto`, response DTOs)
  - `src/mappers/alerts/alerts.mapper.ts` (`AlertsMapper`)
  - `src/repositories/alerts/alerts.repository.ts` (`AlertsRepository` — `syncEvaluatedAlerts` strictly preserves `is_dismissed = true` on already-dismissed dedupe keys so dismissed alerts never re-appear)
  - `src/services/alerts/alerts.service.ts` (`AlertsService` — hydrates RLS-scoped calendar events, 30-day projection, accounts, active debts, recurring bills, saving goals, and month-to-date contributions in parallel)
  - `src/controllers/alerts/alerts.controller.ts` (`GET /alerts/preferences`, `PUT /alerts/preferences`, `GET /alerts`, `POST /alerts/:id/dismiss` returning HTTP `200 OK`)
  - `src/module/alerts/alerts.module.ts` wired into `src/app.module.ts`.
- Added TDD test suite `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/alerts.service.spec.ts`, updated `DOCS/backend_architecture.md` (now 24/24 domains), and ticked off **Milestone 9.2** (`32/54 [x]`) in `DOCS/PRD.md`.

### Why It Was Changed

- Gives users calm, plain-English, configurable visibility into upcoming bills, credit card deadlines, 0% promo expiries, loan completions, projected cash dips, missed savings, and annual expenses without alarmist language, duplicate spam, or resurfaced dismissals — completing 100% of **Part B (Backend Phases 1–9)**.

### How It Works

- Calling `GET /alerts?view=personal|household` loads the user's saved `alert_preferences` (defaulting cleanly if unset), hydrates RLS-scoped financial context in parallel, deterministically runs `evaluateCalmAlerts()`, syncs deduplicated alerts via `(user_id, dedupe_key)` while preserving `is_dismissed = true`, and returns active (or all, with `include_dismissed=true`) calm alerts plus severity summary counts.
- `PUT /alerts/preferences` validates thresholds and toggles via global `ValidationPipe` and upserts `alert_preferences` under the caller's JWT.
- `POST /alerts/:id/dismiss` marks the caller's alert `is_dismissed = true` (`200 OK`) and returns `404` for unknown or partner-owned alert IDs.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/supabase/migrations/20261207134500_financial_alerts_and_preferences.sql`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/utils/alerts/alerts-evaluator.util.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/models/alerts.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/mappers/alerts/alerts.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/repositories/alerts/alerts.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/services/alerts/alerts.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/controllers/alerts/alerts.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/alerts/alerts.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/alerts.service.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/app.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/alerts.service.spec.ts` (5 unit tests covering SQL migration schema/RLS/dedupe assertions, all 8 calm alert types + emoji-free copy + non-alarm on healthy on-track 0% fixed-term instalments, custom promo thresholds `[45, 5]` & disabled toggles, service deduplication & persistent dismissal across refreshes, and real `ValidationPipe` DTO `400` rejections).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus 7 live Supabase Cloud HTTP & RLS smoke checks + clean teardown on PORT=3975
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **38/38 suites, 275/275 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Supabase Cloud HTTP & RLS Smoke Checks (`PORT=3975`): **7/7 PASS + clean teardown** (`GET /alerts/preferences` defaults, `PUT /alerts/preferences` `ValidationPipe` `400` rejections & persistence, emoji-free `GET /alerts` for Personal & Household views, live `upcoming_bill` alert creation + strict `dedupe_key` deduplication, cross-partner owner-only RLS isolation returning `404` and `0` leaked rows, persistent `200 OK` dismissal surviving re-evaluation, and clean teardown removing all temporary rows).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **9/9 suites (30/30 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly additive `/alerts`, `/alerts/preferences`, and `/alerts/:id/dismiss` endpoints and tables; zero breaking changes to any live **Cadence** mobile screen. **Phase 10** (`CalmAlertsBanner.tsx` in Milestone 10.1 and Calm Alerts Settings controls in Milestone 10.2) will wire directly into these endpoints.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `/Users/eduardobrito/Desktop/finance-app-backend`, or deploy to Render) and open **Cadence** on your Android emulator (`Pixel_10_Pro`) or phone signed into your account.
2. Pull-to-refresh **Dashboard**, **Money Hub** (`Accounts`, `Budgets`, `Bills`, `Savings`), **Transactions**, **Analytics**, and **Settings** — confirm every screen loads live Supabase Cloud data smoothly with zero error banners after adding `AlertsModule` and the new migration.
3. *(Optional backend spot-check while Phase 10 UI is upcoming)* Use your signed-in JWT against `GET /alerts/preferences` and `GET /alerts?view=personal` to verify defaults (`90, 60, 30, 7` days, `£100` low-balance threshold) and emoji-free alert copy; the interactive `CalmAlertsBanner` on Dashboard and toggle controls in Settings arrive next in **Phase 10, Milestones 10.1 & 10.2**.

### Notes / Limitations

- **All of Part B (Backend Phases 1–9) is now 100% complete (`32/54` PRD milestones complete; 24/24 backend domains following Option A + DTO + Mapper)!**
- Next roadmap milestone starts **Part C (Modular Frontend Integration)** — **Phase 10, Milestone 10.1**: Modular `DashboardScreen.tsx` (`<500` lines) with `SafeToSpendHeroCard`, `ResilienceSummaryRow`, `CoupleLedgerCard`, `CalmAlertsBanner`, and Personal ⇄ Household switcher.



---

## 2026-12-07 — Phase 9B, Milestone 9B.1: Configurable AI Provider Priority (`OpenAI → Gemini → Ollama` Default), Multi-Host Ollama (`gemma4:e4b ⇄ e2b`), Active Model Matrix, `GET /ai/models` & GBP Calm Prompts

### What Was Changed

- Upgraded `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/models.ts` to the active **Section 4.2** catalog (`Rule F15` & `Rule F16` — zero deprecated models):
  - Defaults: `openai: gpt-5.4-mini`, `gemini: gemini-3.8-flash`, `ollama: gemma4:e4b` (mutual `gemma4:e4b ⇄ gemma4:e2b` fallback pair).
  - Curated catalog (`13` entries): `Auto (My Order)`, 4 active OpenAI GA (`gpt-5.4-nano`, `gpt-5.4-mini`, `gpt-5.4`, `gpt-5.4-pro`), 4 active Gemini GA (`gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-4-neon`), and 4 Mac Local Ollama (`gemma4:e4b`, `gemma4:e2b`, `gemma4:12b`, `llama3.2:3b`).
  - Added pure helpers `normalizeProviderOrder()`, `resolveOllamaFallbackModels()`, `resolveProviderForModel()`, and `AI_PROVIDER_ORDER_PRESETS` (`openai_first`, `local_first`, `gemini_first`).
- Upgraded `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/providers/ollama-provider.service.ts`:
  - Ordered multi-host discovery (`OLLAMA_MAC_MINI_URL → OLLAMA_MBP_URL → OLLAMA_URL`) with fast `1.5s` `AbortController` reachability probe (`/api/tags`), installed tag discovery (`discoverStatus()`), and automatic mutual **`gemma4:e4b ⇄ gemma4:e2b`** retry fallback.
- Upgraded `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai.service.ts`, `src/ai/models/ai-chat.dto.ts`, `src/ai/mappers/ai-chat.mapper.ts`, `src/ai/services/ai-chat.service.ts`, and `src/ai/controllers/ai-chat.controller.ts`:
  - `Auto` mode walks the user's configurable `providerOrder` (defaulting to **`openai → gemini → ollama`**, switchable per request from Settings or via `AI_PROVIDER_ORDER` env, e.g. `ollama → openai → gemini` or `gemini → openai → ollama`), while explicit model/provider buttons route directly to the chosen model.
  - Added `providerOrder` `class-validator` validation on `AiChatRequestDto` (`400` on invalid entries).
  - Exposed authenticated `GET /ai/models` returning `defaultProviderOrder`, `providerOrderPresets`, live `providers` readiness (`openai.configured`, `gemini.configured`, `ollama.reachable`, `ollama.installedModels`), and merged curated + dynamically discovered local Ollama models.
  - Chat responses now also return `providerUsed` and `modelUsed`.
- Updated `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/prompts.ts` to **GBP (`£`)**, UK English, and calm zero-emoji copy (`Rule F13`), and updated `.env.example` with `AI_PROVIDER_ORDER` and multi-host Ollama variables.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/ai-routing-fallback.spec.ts`, updated `DOCS/PRD.md` (added Part B2 Phase 9B and ticked Milestone **9B.1** `[x]`), and synced `DOCS/backend_architecture.md`.

### Why It Was Changed

- Lets you default to **OpenAI → Gemini → Local Ollama** today (matching active billing), switch smoothly in Settings to **Local First** when your Mac is running or **Gemini First** later, or tap any individual model directly in chat — while establishing active GA models, fast local Ollama probing, GBP `£`, and calm zero-emoji prompts before wiring 1:1 service-backed AI tools in Milestones 9B.2–9B.4.

### How It Works

- Direct model/provider choices route directly to that provider/model.
- `Auto` (`provider: 'auto' | 'local'`, `model: 'default'`) runs `normalizeProviderOrder(body.providerOrder, process.env.AI_PROVIDER_ORDER)` sequentially across `openai`, `gemini`, and `ollama`.
- Whenever `ollama` runs, `OllamaProviderService` probes Mac mini → MacBook Pro → `OLLAMA_URL` within `1.5s`, checks installed tags, and automatically retries `gemma4:e4b ⇄ gemma4:e2b` if the primary model fails.
- `GET /ai/models` returns live provider readiness, priority presets, and curated + installed local Ollama models for the frontend picker & Settings UI.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/ai-routing-fallback.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/models.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/providers/ollama-provider.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/models/ai-chat.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/mappers/ai-chat.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai-chat.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/controllers/ai-chat.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/prompts.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/.env.example`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/ai-routing-fallback.spec.ts` (6 tests covering Rule F16 zero-deprecated-models catalog, `normalizeProviderOrder` + `resolveOllamaFallbackModels`, configurable `providerOrder` execution across `openai_first`/`local_first`/`gemini_first` + direct routing, multi-host Mac mini → MBP probing & bidirectional `E4B ⇄ E2B` fallback, `GET /ai/models` dynamic Ollama tag merging + `ValidationPipe` `400` check, and GBP `£` / zero-emoji prompt assertions).

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus 3 live HTTP smoke checks on PORT=3974 (GET /ai/models 401 & 200, POST /ai/chat invalid providerOrder 400)
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **39/39 suites, 281/281 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live HTTP Smoke Checks (`PORT=3974`): **3/3 PASS** (`GET /ai/models` rejected unauthenticated request with `401`, returned `200` with `defaultProviderOrder: ['openai', 'gemini', 'ollama']`, 3 presets, `15` active models including live-discovered local Ollama tags on Mac mini (`ollama.reachable=true, installed=3`), zero deprecated models; `POST /ai/chat` rejected invalid `providerOrder` with `400`).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **9/9 suites (30/30 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly backwards-compatible backend AI routing & additive `GET /ai/models` endpoint + optional `providerOrder` field on `POST /ai/chat`. Zero breaking changes to the live **Cadence** mobile app; the Settings AI Priority Order picker and active model chips wire directly into `GET /ai/models` and `providerOrder` in **Milestone 9B.4**.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `/Users/eduardobrito/Desktop/finance-app-backend`) and launch **Cadence** (`npm run start` in `/Users/eduardobrito/Desktop/finance-app`) on your Android emulator (`Pixel_10_Pro`) or phone.
2. Open the **AI Assistant** tab, select **Auto-Fallback**, and send a simple message like `"Hello, what is my balance?"` — confirm it responds using **OpenAI first** (`gpt-5.4-mini` by default), formats figures in **GBP (`£`)** instead of `$`, and uses calm, emoji-free copy.
3. Confirm **Dashboard**, **Money Hub**, **Transactions**, **Analytics**, and **Settings** continue loading cleanly with zero errors.
4. *(The Settings **AI Provider Priority Order** selector, active Section 4.2 model buttons fetched from `GET /ai/models`, universal draft cards, and fixed modal UI ship in Milestones **9B.2–9B.4**.)*

### Notes / Limitations

- Next roadmap task is **Phase 9B, Milestone 9B.2**: Service-Backed Full-Parity Read Tools (`AiToolExecutorService`) & UUID-Complete Context (`AiChatMapper`) — ripping out raw Supabase reads and wiring every backend domain service into the AI read layer.



---

## 2026-12-07 — Phase 9B, Milestone 9B.2: Service-Backed Full-Parity Read Tools (`AiToolExecutorService`) & UUID-Complete Context (`AiChatMapper`)

### What Was Changed

- Exported `DashboardSummaryService` from `/Users/eduardobrito/Desktop/finance-app-backend/src/module/dashboard/dashboard.module.ts` (acyclic — `DashboardModule` imports `AiModule`, not `AiChatModule`).
- Created `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai-tool-executor.service.ts` (`AiToolExecutorService`) wired directly to all **19 real NestJS domain Services** (`DashboardSummaryService`, `AccountsService`, `AccountTypesService`, `CategoriesService`, `ExpenseNaturesService`, `TransactionsService`, `BudgetsService`, `TemporaryBudgetsService`, `IncomeSourcesService`, `CalendarService`, `DebtsService`, `SavingsService`, `SettlementsService`, `HouseholdService`, `UserService`, `ForecastService`, `ScenariosService`, `AnalyticsService`, `AlertsService`):
  - Replaced raw-SQL preloading with `preloadCoreContext()` calling `UserService`, `HouseholdService`, `AccountsService`, and `CategoriesService`.
  - Implemented **27 full-parity read & read-only deterministic simulation tools** (plus backwards-compatible `fetch_*` aliases) with graceful per-tool error capture into `toolErrors`.
- Upgraded `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/tool-registry.service.ts` with all canonical read/simulation tools and legacy aliases.
- Upgraded `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/mappers/ai-chat.mapper.ts`:
  - Fixed UUID blindness (`Rule F17`) by embedding exact `[UUID: "<id>"]` and GBP `£` figures on every formatted entity across all domains.
  - Separated `CONFIRMED FINANCIAL FACTS` from `DETERMINISTIC PROJECTIONS & SIMULATIONS` (`Rule F14`), surfacing explicit `unconfirmedAssumptions[]` for balance transfers and What-If simulations.
- Upgraded `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/prompts.ts` with the full service-backed read/simulation tool schema and strict deterministic-math + UUID discipline.
- Wired `AiToolExecutorService` into `AiChatService`, `AiChatController` (passing `req.user` directly under RLS), and `AiChatModule` (importing all 19 domain modules), and removed the 5 raw-SQL read methods from `AiChatRepository`.
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/ai-tool-executor.spec.ts`, updated `test/unit/dto-mappers-batch3.spec.ts` for the UUID-complete GBP account format, ticked off **Milestone 9B.2** `[x]` in `DOCS/PRD.md`, and updated `DOCS/backend_architecture.md`.

### Why It Was Changed

- Eliminates AI mental-math hallucinations and UUID blindness by ensuring every financial question (Safe-to-Spend, debts, promo expiries, holiday affordability, 24-month forecasts, What-If simulations, calendar projections, analytics, alerts, budgets, accounts) reads directly from the exact same deterministic NestJS Services that power the Dashboard.

### How It Works

- On `POST /ai/chat`, `AiChatController` passes the authenticated `req.user` into `AiChatService.processChat()`.
- `AiToolExecutorService.preloadCoreContext()` loads accounts, categories, profile, and household members through real Services, and any read/simulation tool invoked during the 5-turn ReAct loop executes through `executeReadTool()` under the caller's RLS JWT.
- `AiChatMapper.toSystemContext()` injects exact `[UUID: "..."]` values and cleanly segregates confirmed facts from projections/simulations before the next LLM turn.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai-tool-executor.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/ai-tool-executor.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/module/dashboard/dashboard.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/tool-registry.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/mappers/ai-chat.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/prompts.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai-chat.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/controllers/ai-chat.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/module/ai-chat.module.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/repositories/ai-chat.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/dto-mappers-batch3.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/ai-tool-executor.spec.ts` (3 tests verifying all 25+ service-backed read/simulation tools dispatch through real NestJS Services, exact `[UUID: "..."]` presence across every domain entity, GBP `£` zero-emoji formatting, Facts vs Projections separation, multi-turn ReAct execution without raw repository reads, and graceful `toolErrors` capture).
- Updated `test/unit/dto-mappers-batch3.spec.ts` to assert the upgraded `[UUID: "a1"]` + `£` account context format.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus live compiled NestJS DI & HTTP smoke checks on PORT=3973
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **40/40 suites, 284/284 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Compiled DI & HTTP Smoke Checks (`PORT=3973`): **3/3 PASS** (all 19 domain modules cleanly injected into `AiChatModule` & `AiToolExecutorService` with zero circular/DI errors; `GET /ai/models` `200` with `15` models; `GET /dashboard/summary?view=personal&cycle=payday` `200` returning `safeToSpendToday=£2700.00`).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **9/9 suites (30/30 tests passed)**, `expo lint` **0 errors** (5 pre-existing warnings).

### Frontend Impact

- Strictly backwards-compatible backend AI upgrade; zero breaking changes to any live **Cadence** screen. The AI Copilot immediately gains full service-backed read parity across Safe-to-Spend, budgets, debts, savings resilience, calendar, forecasts, What-If simulations, analytics, and alerts.

### How to Test This in the Frontend

1. Start the NestJS backend (`npm run start:dev` in `/Users/eduardobrito/Desktop/finance-app-backend`) and launch **Cadence** (`npm run start` in `/Users/eduardobrito/Desktop/finance-app`) on your Android emulator (`Pixel_10_Pro`) or phone.
2. Open the **AI Assistant** tab and ask real financial questions backed by our new deterministic services:
   - `"What is my Safe to Spend today and how is it calculated?"` — confirm it calls `get_dashboard_summary` and quotes the exact same GBP `£` figures shown on your Dashboard.
   - `"What budgets, debts, and active alerts do I have?"` — confirm it returns exact figures from the real backend Services in GBP `£` with calm, zero-emoji copy.
   - `"Simulate buying a £1,200 sofa over 12 months at 0%"` — confirm it calls `simulate_what_if`, labels the result clearly as a projection (without modifying any real account or budget!), and states unconfirmed assumptions.
3. Pull-to-refresh **Dashboard**, **Money Hub**, **Transactions**, **Analytics**, and **Settings** to confirm zero regressions. *(100% service-backed write/delete tools, universal confirmation draft cards, and guided next-step buttons arrive next in **Milestones 9B.3 & 9B.4**.)*

### Notes / Limitations

- Next roadmap task is **Phase 9B, Milestone 9B.3**: Service-Backed Full-Parity Write/Action Tools (1:1 Dashboard Parity via Real NestJS Services), 100% Universal Draft Confirmation, Guided Slot-Filling & Next-Step Buttons — ripping out the remaining raw-SQL write methods from `AiChatRepository`.



---

## 2026-12-07 — Frontend Fix Record: Duplicate Account Type Keys in `AccountsTab.tsx` (No Backend Changes)

### What Was Changed

- No backend changes required; documented frontend fix deduplicating RLS-shared partner `account_types` and `expense_natures` in `finance-app/src/utils/dedupeOptions.ts`, `AccountsTab.tsx`, and `TransactionForm.tsx`.

### Verification Result

- Frontend: `npx tsc --noEmit` **0 errors**, **10/10** Jest suites (**33/33** tests passed), `expo lint` **0 errors**.

### How to Test This in the Frontend

1. Reload **Cadence** (`r` in Expo Metro), open **Money Hub** → **Accounts**, and tap **Add Account** or edit an existing account.
2. Verify zero React duplicate-key console errors (`bank`, `cash`, etc.) appear and every account type pill renders once cleanly.



---

## 2026-12-07 — Phase 9B, Milestone 9B.3: Service-Backed Full-Parity Write/Action Tools, 100% Universal Draft Confirmation, Guided Choices & Live Screenshot Fixes

### What Was Changed

- **Zero Raw Supabase Queries Remaining in `src/ai/`:** Stripped all ~640 lines of raw `.from(...).insert()/update()/delete()` queries from `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/repositories/ai-chat.repository.ts`, leaving only the 22-line `getUser()` auth helper.
- **51 Full-Parity Service-Backed Write/Action Tools (`AiToolRegistry` & `AiToolExecutorService`):**
  - Expanded `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/tool-registry.service.ts` to register all 51 write/action tools across all 15 writable domains (`accounts`, `account_types`, `categories`, `expense_natures`, `transactions`, `recurring_bills`, `budgets`, `temporary_budgets`, `income_sources`, `calendar`, `debts`, `savings`, `settlements`, `scenarios`, `alerts`, `profile`) and tagged all 15 destructive actions (`delete_*` + `convert_scenario`) in `AI_DESTRUCTIVE_TOOLS`.
  - Added `executeConfirmedAction()` in `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai-tool-executor.service.ts` dispatching 100% of confirmed actions strictly through the real NestJS domain Services (`AccountsService`, `AccountTypesService`, `CategoriesService`, `ExpenseNaturesService`, `TransactionsService`, `BudgetsService`, `TemporaryBudgetsService`, `IncomeSourcesService`, `CalendarService`, `DebtsService`, `SavingsService`, `SettlementsService`, `ScenariosService`, `AlertsService`, `UserService`), supporting both universal `{ actionType, payload }` drafts and legacy flat `TransactionDraftCard` / `AccountDraftCard` drafts, routing `type: 'saving'` deposits to `SavingsService.contribute()` with `from_account_id`, and returning unified `AiConfirmedActionReceipt` (`{ success: true, actionType, domain, summary, data, nextSteps }`).
- **100% Universal Human-in-the-Loop Draft Interception (`Rule F17`):**
  - Created `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/draft-builder.ts` (`buildUniversalActionDraft`, `buildNextStepsForDomain`, `stripGhostConfirmText`) and wired `AiChatMapper.toActionDraft()` + `nextSteps` into `AiChatService.processChat()`. Every single mutation tool now produces a confirmation draft (`needsConfirmation: true`, `riskLevel: 'normal' | 'destructive'`, `editableFields[]`, `payload`) — zero silent DB writes or deletes!
  - Expanded `ConfirmActionDraftDto` in `src/ai/models/ai-chat.dto.ts` and passed `req.user` directly from `AiChatController.confirmAction()` under RLS.
- **Fixed All 3 Live Emulator Screenshot Bugs:**
  1. **Personal View Default (`Rule F4`):** Updated `src/ai/core/prompts.ts` so all view-aware tools strictly default to `view: "personal"` unless the user explicitly asks for household/couple/combined figures — eliminating the `£2,649` (Personal) vs `£4,149` (Household) mismatch against the Dashboard.
  2. **Friendly GBP (`£`) Simulation Adapter:** Added `normalizeScenarioParameters()` in `AiToolExecutorService` converting GBP fields (`total_cost`, `monthly_payment`, `deposit`, `apr_percent`, etc.) into integer-pence `*_minor` and `*_bps` keys (auto-deriving `financed_amount_minor` and 0% `monthly_payment_minor` when `total_cost` + `term_months` are provided) so `"Simulate buying a £1,200 sofa over 12 months at 0%"` computes exact projections on Turn 1.
  3. **Hard Anti-Ghost-Confirm Guard:** Updated `prompts.ts` and wired `stripGhostConfirmText()` in `AiChatService` so the AI never tells the user *"Please review the details below and tap Confirm"* when `draft` is `null` (such as on read-only simulations).
- Added `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/ai-write-actions.spec.ts`, updated `test/unit/ai-chat.service.spec.ts`, ticked off **Milestone 9B.3** `[x]` in `DOCS/PRD.md`, and updated `DOCS/backend_architecture.md`.

### Why It Was Changed

- Delivers true 1:1 Dashboard parity for AI writes/deletes/actions strictly through real NestJS Services (sharing every DTO, Mapper, balance trigger, split conservation rule, and RLS guard), guarantees zero silent mutations or destructive deletes, and resolves every real bug caught during live emulator testing before Milestone 9B.4 upgrades the frontend Chat UI with the Universal Editable Draft Card and Next-Step buttons.

### Files Created

- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/draft-builder.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/ai-write-actions.spec.ts`

### Files Modified

- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/types.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/core/prompts.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/models/ai-chat.dto.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/tool-registry.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/mappers/ai-chat.mapper.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai-tool-executor.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/services/ai-chat.service.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/controllers/ai-chat.controller.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/src/ai/repositories/ai-chat.repository.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/test/unit/ai-chat.service.spec.ts`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend_architecture.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/PRD.md`
- `/Users/eduardobrito/Desktop/finance-app-backend/DOCS/backend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/frontend-completed-tasks.md`
- `/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`

### Tests Added or Updated

- Added `test/unit/ai-write-actions.spec.ts` (4 comprehensive tests: static guard verifying 0 `.from(`/`insert`/`update`/`delete` calls in `AiChatRepository`, 100% universal draft interception across all 51 mutation tools + destructive tagging on every delete/convert, service-backed execution across all 15 writable NestJS Services including legacy flat drafts & `SavingsService.contribute`, all 3 live screenshot fixes, and real `ValidationPipe` DTO validation).
- Updated `test/unit/ai-chat.service.spec.ts` to assert universal envelope keys alongside preserved legacy flat keys.

### Tests Run

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm test && TZ=Europe/London npm test && npm run lint && npm run build
# Plus 5 live Supabase Cloud POST /ai/confirm-action & RLS smoke checks on PORT=3972
cd /Users/eduardobrito/Desktop/finance-app
npx tsc --noEmit && npm test && npm run lint
```

### Verification Result

- Backend Jest: **41/41 suites, 288/288 tests passed** (default TZ & `TZ=Europe/London`).
- Backend ESLint: **0 errors, 0 warnings**; `nest build`: **0 errors**.
- Live Cloud `POST /ai/confirm-action` & RLS Smoke Checks (`PORT=3972`): **5/5 PASS + clean teardown** (`create_budget` resolved category via `CategoriesService` and created via `BudgetsService.create` returning `{ success: true, actionType, domain, summary, data, nextSteps }`; `update_budget` updated to `£375`; cross-partner RLS blocked Monica from deleting Eduardo's budget; invalid `actionType` rejected with `400`; Eduardo `delete_budget` removed record cleanly leaving 0 smoke rows).
- Frontend regression: `npx tsc --noEmit` **0 errors**, Jest **10/10 suites (33/33 tests passed)**, `expo lint` **0 errors** (3 pre-existing warnings).

### Frontend Impact

- 100% backwards-compatible with existing `TransactionDraftCard` and `AccountDraftCard` in the live mobile app while returning the new universal `AiActionDraft` (`actionType`, `riskLevel`, `editableFields`, `payload`), `nextSteps[]`, and unified `AiConfirmedActionReceipt` ready for **Milestone 9B.4** (`UniversalActionDraftCard`, unified `<AiChatThread />` for both `AiChatScreen` & `AppAiChatModal`, Settings AI Provider Priority Order, live `GET /ai/models` picker chips, and automatic Dashboard refresh!).

### How to Test This in the Frontend

1. Restart the NestJS backend (`npm run start:dev` in `/Users/eduardobrito/Desktop/finance-app-backend`) and open **Cadence** (`npm run start` in `/Users/eduardobrito/Desktop/finance-app`) on `Pixel_10_Pro` or your phone.
2. Open the **AI Assistant** tab and test the 3 screenshot fixes immediately:
   - Ask `"What is my Safe to Spend today?"` — confirm it now defaults to **Personal view** and matches your Dashboard (`+£2,649.00`) to the exact penny instead of showing Household (`£4,149.00`).
   - Ask `"Simulate buying a £1,200 sofa over 12 months at 0%"` — confirm it runs `simulate_what_if` directly on Turn 1, reports the projected cash/disposable impact in GBP (`£`) without modifying any real data, and **no longer** prints ghost `"tap Confirm below"` text when there is no button.
   - Ask `"Log an expense of £12 for coffee from HSBC"` — confirm the draft card appears, tap **Confirm**, and verify the transaction saves cleanly through real `TransactionsService.create`.
3. *(Interactive `UniversalActionDraftCard` for budgets/debts/goals/deletes, clickable `nextSteps` pills, fixed `AppAiChatModal`, Settings AI Provider Priority Order, and live Dashboard auto-refresh ship right next in **Milestone 9B.4**!)*

### Notes / Limitations

- Next roadmap task is **Phase 9B, Milestone 9B.4** (final milestone of Phase 9B!): Unified Modular Frontend Copilot (`<500` Lines), Universal Editable Draft Card, Choice/Next-Step Pills, Configurable AI Priority Order in Settings, Live Model Picker Buttons & Automatic Dashboard Refresh!



---

## 2026-12-07 — Phase 9B, Milestone 9B.4 Frontend Integration Record (Unified Modular AI Copilot, Universal Draft Card, Settings Priority Order & Auto-Refresh)

### What Was Changed

- Frontend-only milestone completing **100% of Phase 9B** by wiring `finance-app/src/ai/` directly into the backend routes shipped in Milestones 9B.1–9B.3 (`GET /ai/models`, `POST /ai/chat` with `providerOrder`, `POST /ai/confirm-action` with universal `AiActionDraft` & `AiConfirmedActionReceipt`).
- Re-verified backend unit suite (`41/41` suites, `288/288` tests passed) and ticked off **Milestone 9B.4** `[x]` in `DOCS/PRD.md`.

### How to Test This in the Frontend

1. Run the NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. Open **Settings** → **AI Provider Priority** to verify one-tap presets (`OpenAI First`, `Local First`, `Gemini First`) and custom Up/Down ordering with live backend status badges from `GET /ai/models`.
3. Open **AI Assistant** (and the **Dashboard AI modal**) to test model picker chips, guided clarifying choice pills, `UniversalActionDraftCard` (normal + red destructive delete confirmations), green `ActionReceiptCard`, clickable `nextSteps` pills, and automatic Dashboard refresh on confirm.


---

## 2026-12-07 — Migrate All User AI & UI Preferences to Supabase (`public.profiles`) & Eliminate Local Storage for App Settings

### What Was Changed

- **Database Migration (`supabase/migrations/20261207163000_user_ai_and_ui_preferences.sql`):**
  - Added `show_ai_insights` (`BOOLEAN NOT NULL DEFAULT false`), `ai_provider_order` (`TEXT[] NOT NULL DEFAULT ARRAY['openai','gemini','ollama']`), `selected_ai_model_id` (`TEXT NOT NULL DEFAULT 'auto'`), and `theme_mode` (`TEXT NOT NULL DEFAULT 'light'`) to `public.profiles`, protected by strict `CHECK` constraints and existing owner-only `UPDATE` RLS (`auth.uid() = id`).
- **Backend User Domain & AI Routing Fallback:**
  - Extended `src/models/user.dto.ts` (`UpdateUserProfileDto`, `UserProfileResponseDto`), `src/repositories/user/user.repository.ts`, `src/mappers/user/user.mapper.ts`, and `src/services/user/user.service.ts` to validate, normalize, and persist all 4 preference fields on `GET/PUT /user/profile`.
  - Updated `src/ai/services/ai-chat.service.ts` so `POST /ai/chat` automatically falls back to `profiles.ai_provider_order` loaded from Supabase whenever a client omits `providerOrder`.
  - Expanded `test/unit/user.controller.spec.ts` and `test/unit/ai-routing-fallback.spec.ts`.

### Verification Result

- Backend Jest: **41/41 suites passed (290/290 tests)**.
- Backend ESLint: **0 errors / 0 warnings**; `nest build`: **0 errors**.
- **Live Supabase Cloud (`your-supabase-project-ref`) HTTP & RLS Verification (6/6 passed on `PORT=3971`):**
  1. `GET /user/profile` returned all 4 new Supabase columns (`show_ai_insights`, `ai_provider_order`, `selected_ai_model_id`, `theme_mode`).
  2. `PUT /user/profile` persisted updated values directly to `public.profiles`.
  3. Fresh `GET /user/profile` confirmed durable database persistence across requests.
  4. Invalid `ai_provider_order` rejected with HTTP `400`.
  5. Invalid `theme_mode` rejected with HTTP `400`.
  6. Restored original user profile row cleanly.

### How to Test This in the Frontend

1. Restart/run the NestJS backend (`npm run start:dev` in `finance-app-backend`) and reload **Cadence** in Expo Go (`Pixel_10_Pro` or phone).
2. Open **Settings**:
   - Toggle **Smart AI Insights** on/off.
   - Change **AI Provider Priority** (tap **Local First (Mac On)** or reorder with **Up / Down**).
   - Toggle **Dark Mode** from the Dashboard header moon/sun icon.
   - Open **AI Assistant** and select a specific model chip (e.g., **GPT-5.4 Mini**).
3. Open **Supabase Table Editor → `public.profiles`** (your row) and confirm `show_ai_insights`, `ai_provider_order`, `selected_ai_model_id`, and `theme_mode` immediately reflect your exact selections.
4. Close and reopen the app (or log in on a second device) and confirm every setting restores directly from Supabase — with zero local storage used for app preferences.


---

## 2026-12-07 — Harmonize Green (`choices`) & Grey (`nextSteps`) AI Chat Pills & Natural Plain-English Copy

### What Was Changed

- Updated `src/ai/core/prompts.ts` (Rules 2, 5, and 6) so `choices` (direct quick answers) and `nextSteps` (distinct alternatives/follow-ups) complement each other without paraphrasing or repeating options, `nextSteps` stays `null` when returning a confirmation draft card, and replies avoid echoing internal section headers like `"Confirmed facts:"` or `"Projections: none"`.
- Added pure helper `dedupeChoiceAndNextStepPills()` in `src/ai/mappers/ai-chat.mapper.ts` and wired it into `AiChatMapper.toChatResponse()` to strip prefix-paraphrased duplicates (e.g. `"Use HSBC Main"` when `"HSBC Main"` is already in `choices`) while preserving genuinely distinct alternatives (e.g. `"Use a different amount"`, `"Make it a dining out expense"`, `"Show recent transactions"`), and suppressing `nextSteps` when a confirmation draft is attached.
- Added unit tests in `test/unit/ai-routing-fallback.spec.ts`.

### Verification Result

- Backend Jest: **41/41 suites passed (291/291 tests)**; ESLint: **0 errors / 0 warnings**; `nest build`: **0 errors**.

### How to Test This in the Frontend

1. Restart the NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. Open **AI Assistant** and send `"Log me a coffee"` — verify the account options appear **once** as green direct-answer pills (`HSBC Main`, `Lloyds Joint Current`) with **no duplicate grey** `"Use HSBC Main"` / `"Use Lloyds Joint Current"` buttons below them.
3. Tap an account — when asked for the amount, confirm **both** tiers appear cleanly together: green quick amounts (`£2.50`, `£3.00`, `£4.00`) plus distinct grey alternatives (`Use a different amount`, `Make it a dining out expense`, etc.).
4. Tap an amount — confirm the `TransactionDraftCard` shows cleanly with `Cancel / Edit / Confirm` and no competing grey pills below it until confirmed.
5. Ask `"Show my alerts"` — confirm the reply reads naturally in plain UK English without echoing `"Confirmed facts: ... Projections: none"`.


---

## 2026-12-07 — Phase 9B, Milestone 9B.4 100% Closure (Full-Parity Transaction Draft Options & Full-App Live Auto-Refresh)

### What Was Changed

- Extended `buildUniversalActionDraft()` in `src/ai/core/draft-builder.ts` so `create_transaction` drafts expose complete `editableFields` options for `type` (`expense | income | transfer | refund`), `account_id`, `transfer_to_account_id`, `category_id`, `paid_by_id` (real self + linked partner options from `fetchedState.household`), `responsibility_type`, `allocation_mode`, and `scope`.
- Added unit test in `test/unit/ai-write-actions.spec.ts` verifying all 11 editable transaction fields and partner payer options.

### Verification Result

- Backend Jest (default TZ & `TZ=Europe/London`): **41/41 suites passed (292/292 tests)**; ESLint: **0 errors / 0 warnings**; `nest build`: **0 errors**.

### How to Test This in the Frontend

1. Restart the NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. In **AI Assistant** (or the **Dashboard / Transactions / Money Hub / Analytics AI modal**), ask `"Log a £25 split dinner from HSBC"` and tap **Edit** on the draft card:
   - Verify you can edit **Type** (`Expense | Income | Transfer | Refund`), **Account**, **Transfer To** (when Transfer is selected), **Category**, **Date**, **Paid By** (when linked with partner), **Responsibility** (`Personal | Agreed | Split`), **Split** (`100% Mine | 50/50 Split`), and **Privacy Scope** (`Household | Shared | Private`).
3. Tap **Confirm** while on **Transactions**, **Money Hub** (any tab), **Analytics**, or **Dashboard**, close the modal, and confirm the current screen refreshes immediately without switching tabs.


---

## 2026-12-08 — Phase 9B, Milestone 9B.5: Pre-Part-C Audit Bug-Fix & Hardening Pass

### What Was Changed

- **AI Draft Confirmation Fidelity & Canonical Split Mode:**
  - Updated `src/ai/services/ai-tool-executor.service.ts` so `executeConfirmedAction()` gives edited `payload` strict priority over legacy flat fallback keys (preventing stale `accountId`/`categoryId`/`payerId`/`responsibility_type`/`transfer_to_account_id` from clobbering user edits), normalizes legacy `allocation_mode: "single_user"` to `"mine"` / `"partner"`, omits empty-string `paid_by_id` (fixing personal AI transactions being saved as Joint Pool `null`), strips `transfer_to_account_id` on non-transfer types, and re-resolves `category_id` when `category_name` is edited on `create_budget`.
  - Updated `src/ai/core/draft-builder.ts` to emit canonical `allocation_mode: "mine"` and omit empty-string legacy top-level fields (`payerId`, `allocatedUserId`, `allocationMode`, `transfer_to_account_id`).
  - Updated `src/ai/core/prompts.ts` to use `"mine"|"equal_split"|"partner"` and prefer `update_budget` when a budget already exists for that category and month/year.
- **Route Parity & Duplicate Budget `409 Conflict`:**
  - Added `@Put(':id')` and `@Delete(':id')` handlers alongside `?id=` query routes in `src/controllers/account-types/account-types.controller.ts` and `src/controllers/expense-natures/expense-natures.controller.ts` (eliminating `404` errors from `CategoriesTab`).
  - Mapped Postgres `23505` unique-constraint violations in `src/services/budgets/budgets.service.ts` (`create()`) to a calm `409 ConflictException`.
- **Unit Tests:** Expanded `test/unit/ai-write-actions.spec.ts`, `test/unit/ai-chat.service.spec.ts`, and `test/unit/budgets.service.spec.ts`.

### Verification Result

- Backend Jest (default TZ & `TZ=Europe/London`): **41/41 suites passed (294/294 tests)**; ESLint: **0 errors / 0 warnings**; `nest build`: **0 errors**.
- **Live Supabase Cloud Smoke Checks (`PORT=3969`, 4/4 passed with clean teardown):**
  1. `POST` / `PUT /:id` / `DELETE /:id` `/account-types` succeeded (zero `404`s).
  2. `POST` / `PUT /:id` / `DELETE /:id` `/expense-natures` succeeded (zero `404`s).
  3. Duplicate same-month budget returned HTTP `409` with friendly message (`"You already have a budget for this category in that month. Edit the existing budget instead."`).
  4. `POST /ai/confirm-action` (`create_transaction`) preserved edited `payload` over stale legacy keys and saved personal `paid_by_id = userId` (not `null`).

### How to Test This in the Frontend

1. Restart your NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. In **Money Hub → Categories**, switch to **Natures** and **Account Types**: create a test item, edit its name, and delete it — confirm all actions succeed with zero `404` errors.
3. In **Money Hub → Budgets**, try adding a duplicate budget for an existing category in the current month (e.g., Dining Out in Dec 2026) — confirm you see the clear message telling you to edit the existing budget instead of `"Bad Request"` or a crash.
4. In **AI Assistant**, draft a coffee expense, tap **Edit**, change the **Account**, **Category**, or **50/50 Split**, tap **Confirm**, and verify your exact edited values appear on the saved transaction (and normal personal expenses show paid by you, not Joint Pool).


---

## 2026-12-08 — Full UK Couples Demo Data Seed (Eduardo & Monica) + `class-transformer` DTO Bug Fix

### What Was Changed

- **Fixed Real Runtime Bug Caught During Live HTTP Seeding (`TransactionsService` & `IncomeSourcesService`):**
  - Replaced `'paid_by_id' in body`, `'transfer_to_account_id' in body`, and `'account_id' in body` checks in `src/services/transactions/transactions.service.ts` and `src/services/income-sources/income-sources.service.ts` with strict `!== undefined` checks (because `class-transformer` initializes omitted optional DTO properties as `undefined`, making `'paid_by_id' in body` evaluate to `true` and throwing `400` on valid `POST /transactions` requests).
  - Added regression unit test in `test/unit/transactions-splits.spec.ts`.
- **Reusable Authenticated Couples Demo Seeder (`test/scripts/seed-couples-demo.mjs`):**
  - Safely cleared old financial test rows in live Supabase Cloud (`your-supabase-project-ref`) while preserving Eduardo & Monica's auth accounts, profiles, linked household, `account_types`, and `expense_natures`.
  - Populated complete, realistic UK Couples (`£` GBP) data via authenticated HTTP calls to our live NestJS server as **both Eduardo (`primary-member@example.com`) and Monica (`partner-member@example.com`)**: 7 UK accounts (HSBC, Chase, Marcus Emergency Fund, Barclaycard 0%, Lloyds Joint 50/50, Monzo Personal & ISA), 12 categories, 3 income sources, 14 Nov & Dec budgets (personal + shared), 1 active December holiday override plan, 5 recurring bills, 22 transactions (including agreed bills with `£0` debt, 50/50 reimbursable splits + £40 partial settlement leaving `£50.00` net, an internal transfer, a refund, and 2 private surprise gifts verifying the RLS shield), 3 debts (Barclaycard 0% promo expiring Feb 2027, Monzo Personal Loan finishing Jul 2027, Monica Virgin Money 0% card), 6 upcoming calendar planned events, 4 savings goals + contributions, 2 saved What-If scenarios, and live calm alert evaluations.

### Verification Result

- Backend Jest: **41/41 suites passed (295/295 tests)**; ESLint **0 errors / 0 warnings**; `nest build` clean.
- **Live Cloud End-to-End Verification (Eduardo & Monica):**
  - **RLS Privacy Shield:** PASS — neither partner can see the other's `scope = 'private'` surprise gift transaction.
  - **Eduardo Personal:** Safe to Spend **£3,204.27**, Available Cash **£4,560.70**, Committed **£1,106.43**, Excluded Protected **£4,385.00**, Couple Ledger **+£50.00 (Monica owes you)**, **8 active calm alerts** (incl. Barclaycard 0% promo ending in 69 days), **2 active debts (£3,558)**, **6.01 months** emergency fund cover, **24-month** forecast ready.
  - **Eduardo Household:** Safe to Spend **£4,118.27**, Available Cash **£5,233.20**.
  - **Monica Personal:** Safe to Spend **£1,205.50**, Available Cash **£1,614.50**, Couple Ledger **-£50.00 (you owe Eduardo)**, **2 active calm alerts**.

### How to Test This in the Frontend

1. Restart/run your NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. **As Eduardo (`primary-member@example.com`):**
   - Check **Dashboard**: see Safe to Spend (`£3,204.27`), Couple Ledger (`Monica owes you £50.00`), Payday countdown (`16 days`), and Recent Transactions.
   - Open **AI Assistant** and test rich live queries across every domain: `"What is my Safe to Spend today vs Household?"`, `"Show my active alerts"`, `"How much debt do I have and when does my 0% promo expire?"`, `"How many months does my emergency fund cover?"`, `"Show my December holiday budget affordability"`, and `"Run a 24-month forecast and tell me what happens in August 2027"`.
   - Open **Transactions** & **Money Hub**: inspect your HSBC/Chase/Marcus/Lloyds Joint accounts, budgets, bills, savings goals, and verify you see `"Secret Anniversary Gift for Monica"` (`Private`) and do **not** see Monica's `"Secret Birthday Surprise for Eduardo"`.
3. **As Monica (`partner-member@example.com`):**
   - Sign in on a second device/session and verify her Personal Safe to Spend (`£1,205.50`), symmetrical Couple Ledger (`You owe Eduardo £50.00`), her Monzo Personal & ISA accounts + shared Lloyds Joint, and that she sees her `"Secret Birthday Surprise for Eduardo"` while Eduardo's private gift is completely hidden by RLS.


---

## 2026-12-08 — Part C, Phase 10, Milestone 10.1: Frontend Dashboard Cockpit v2 Integration & Live Backend Contract Verification

### What Was Changed

- **Backend Code Changes:** None required — all 8 consumed backend endpoints (`GET /dashboard/summary?view=personal|household`, `GET /alerts?view=personal|household`, `POST /alerts/:id/dismiss`, `POST /settlements`, `GET /household`, `GET /household/joint-topup`, `GET /user/profile`, `GET /accounts`) were already live and matched the new frontend services 1:1.
- **Branching & Verification:** Created `develop` off `main` and `feat/10.1-dashboard-cockpit-v2` off `develop`; verified zero backend regressions (**41/41 Jest suites, 295/295 tests passed**) and verified **8/8 live Supabase Cloud HTTP contracts** for Eduardo's seeded household data.

### How to Test This in the Frontend (Human User Guide)

1. Run the NestJS backend (`npm run start:dev`) and reload the **Cadence** app (`r` in Metro).
2. Sign in as **Eduardo** (`primary-member@example.com`):
   - Verify the **Personal ⇄ Household** switcher updates `Safe to Spend Today` (`£3,204.27` → `£4,118.27`) and tap **"How this is calculated"** to inspect all 11 breakdown rows.
   - Check **Calm Notices** (8 active notices), dismiss one with `X`, and pull-to-refresh to verify persistence in Supabase.
   - Check **Financial Resilience** (`£3,558.00` Active Debt, `6.0 mo` Emergency Fund, Barclaycard 0% Promo Expiry), **Joint Account Top-Up** (`£1,345.00` joint balance), and tap **Settle Up** on the **Couple Ledger** card (`Monica owes you £50.00`) to confirm live settlement recording via `POST /settlements`.
3. Optionally test offline recovery by stopping the backend briefly on reload and confirming the calm error card with **Try Again** recovers cleanly once restarted.


---

## 2026-12-08 — Part C, Phase 10, Milestone 10.2: Frontend Settings Integration & Live Profile/Alerts/Household Round-Trip Verification

### What Was Changed

- **Backend Code Changes:** None required — `GET/PUT /user/profile`, `GET/PUT /alerts/preferences`, and all `/household` routes were already live and aligned 1:1 with the refactored frontend `SettingsScreen` cards.
- **Branching & Verification:** Created `feat/10.2-settings-household-alerts` off `develop`; confirmed zero backend regressions (**41/41 Jest suites, 295/295 tests passed**) and verified **5/5 live Supabase Cloud round-trip checks** (`GET/PUT /user/profile` with `payday_weekend_adjustment` & `reporting_cycle_mode`, `GET/PUT /alerts/preferences` with `[90, 60, 30, 7]`, and `GET /household`).

### How to Test This in the Frontend (Human User Guide)

1. Run the NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. Open **Settings** as **Eduardo** (`primary-member@example.com`):
   - Confirm the header cleanly reads `"Settings"` with no emojis.
   - Update and save **Payday & Reporting Cycle** (`Payday Day`, `Minimum Safe Buffer`, `Weekend & UK Bank Holiday Shift`, `Reporting Cycle Mode`) and return to **Dashboard** to verify live recalculation.
   - Adjust **Calm Alert Preferences** (`90/60/30/7`-day promo chips, bill reminder days, low balance threshold, and 4 toggles), save, and pull-to-refresh to verify cloud persistence.
   - Verify **Partner Household Sharing** displays **Monica** cleanly through the backend `/household` API (zero direct `supabase.from()` table calls).


---

## 2026-12-08 — Part C, Phase 10, Milestone 10.3: Category Classification Defaults Migration, Backend DTO/Mapper & Live Accounts/Categories Verification

### What Was Changed

- **Branching:** Created `feat/10.3-accounts-categories-v2` off `develop`.
- **Database Migration (`supabase/migrations/20261208140000_category_classification_defaults.sql`):**
  - Added idempotent columns `default_expense_kind TEXT NOT NULL DEFAULT 'variable' CHECK (default_expense_kind IN ('fixed', 'variable'))` and `default_priority TEXT NOT NULL DEFAULT 'discretionary' CHECK (default_priority IN ('essential', 'discretionary'))` to `public.categories`.
- **Backend DTO & Mapper (`src/models/categories.dto.ts`, `src/mappers/categories/categories.mapper.ts`):**
  - Added strict `class-validator` validation for `default_expense_kind` and `default_priority` on `CreateCategoryDto` & `UpdateCategoryDto`, wired both columns through `CategoriesMapper.pickAllowedColumns()`, and removed the non-existent `color` persistence mapping.
- **Verification:** Updated `test/unit/dto-mappers-batch1.spec.ts`; passed **41/41 Jest suites (295/295 tests)**, ESLint 0/0, `nest build`, and **4/4 live Cloud read contract checks** (`GET /accounts`, `GET /categories`, `GET /expense-natures`, `GET /account-types`).

### How to Test This in the Frontend (Human User Guide)

1. Apply `supabase/migrations/20261208140000_category_classification_defaults.sql` in Supabase Dashboard → SQL Editor, restart the NestJS backend (`npm run start:dev`), and reload **Cadence** (`r` in Metro).
2. Open **Money Hub → Accounts**: verify **Liquid Spendable** vs **Total Net Worth**, UK bank labels (`HSBC`, `Chase`, `Lloyds`), `Joint 50/50`, `Protected` badges, and create/edit an account with purpose, credit/overdraft limit, and Safe-to-Spend switch.
3. Open **Money Hub → Categories**: create or edit an Expense category with **Fixed / Essential** or **Variable / Discretionary** defaults and an **Income** category, then refresh to verify persistence in Supabase Cloud and read-only **Shared by Partner** visibility for partner-owned items.


---

## 2026-12-08 — Part C, Phase 10, Milestone 10.4: Frontend Budgets & Holiday Override Planner Integration + Live Backend Verification

### What Was Changed

- **Backend Code Changes:** None required — `GET /budgets?month=&year=`, `POST /budgets` (`23505 → 409 Conflict` duplicate guard shipped in Milestone 9B.5), `PUT /budgets` (`is_shared`, `expense_kind`), `prompts.ts` duplicate-budget guidance, and all `/temporary-budgets` + `/:id/affordability` endpoints were already live and aligned 1:1 with the upgraded frontend.
- **Branching & Verification:** Created `feat/10.4-budgets-holiday-planner` off `develop`; confirmed zero regressions (**41/41 Jest suites, 295/295 tests passed**) and verified **4/4 live Supabase Cloud contracts** (Dec 2026: 5 budgets / 3 Shared / 1 Fixed; Nov 2026: 5 budgets; `December Festive & Family Break`: Safe Holiday Budget `£1,628.00`, Planned `£225.00`, Headroom `£1,403.00`, 11 breakdown lines).

### How to Test This in the Frontend (Human User Guide)

1. Run the NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. Open **Money Hub → Budgets** as **Eduardo** (`primary-member@example.com`):
   - Step between **December 2026** and **November 2026** using `<` / `>`, confirm clear `Dec 2026` / `Nov 2026` badges, filter `All | Personal | Shared`, check the **Unified Allocation** progress card, and create/edit a budget with `Shared Household` & `Fixed / Variable`.
   - Switch to **Holiday Plans (1)**, expand **"How this is calculated"** on `December Festive & Family Break`, and create/edit a plan using quick presets (`Airport Parking`, `Car Rental`, `Groceries (away)`, etc.) while verifying standard monthly budgets stay completely unchanged.


---

## 2026-12-08 — Part C, Phase 10, Milestone 10.5: Frontend Savings Resilience & Internal Transfer Integration + Live Backend Verification *(Phase 10 Complete)*

### What Was Changed

- **Backend Code Changes:** None required — `GET /savings`, `GET /savings/resilience?view=personal|household`, `GET /savings/:id/contributions`, `POST /savings/:id/contribute`, and `POST /savings/:id/withdraw` were already live and matched the new frontend `SavingsService` 1:1.
- **Branching & Verification:** Created `feat/10.5-savings-resilience-ui` off `develop`; verified zero backend regressions (**41/41 Jest suites, 295/295 tests passed**) and verified **4/4 live Supabase Cloud contracts** (`4` goals; Personal EF `6.01 mo` / Protected `£4,200` / Allocated `£1,630` / Net Month `+£150`; Household EF `9.44 mo` / Total `£8,230`).

### How to Test This in the Frontend (Human User Guide)

1. Run the NestJS backend (`npm run start:dev`) and reload **Cadence** (`r` in Metro).
2. Open **Money Hub → Savings** as **Eduardo** (`primary-member@example.com`):
   - Verify **Emergency Fund Coverage (`6.0 mo` Personal / `9.4 mo` Household)**, **Protected / Allocated / Unallocated** totals, and **Month Net (`+£150.00`)**.
   - Test **Contribute** and **Withdraw** modals (including Withdrawal Reason selector & optional account transfer), expand **Recent Transfers** via the History icon, and edit any goal's type, priority, or monthly target.


---

## 2026-12-08 — Mandatory Verification & Proof-of-Work Evidence Protocol + Full PRD Phases 0–10 Live Evidence Suite

### What Was Changed

- **Protocol & Guardrails Adopted (`AGENTS.md` + `docs/verification-protocol.md`):**
  - Created [`AGENTS.md`](../AGENTS.md) and [`docs/verification-protocol.md`](./verification-protocol.md) codifying the mandatory 4-phase Verification & Proof-of-Work Evidence Protocol (Phase 1 automated static checks + UTC/UK Jest, Phase 2 live HTTP + Supabase Cloud RLS matrix + side-effect isolation + `0 leftover` teardown proof, Phase 3 self-correction loop, and Phase 4 committed `docs/ED-docs/cadence-prd/tests/<milestone>/` artifacts).
- **Full PRD Proof-of-Work Evidence Suite (`docs/ED-docs/cadence-prd/tests/` — All 42/42 Completed Milestones):**
  - Created master index [`docs/ED-docs/cadence-prd/tests/README.md`](./ED-docs/cadence-prd/tests/README.md) and shared live harness [`_lib/live-harness.mjs`](./ED-docs/cadence-prd/tests/_lib/live-harness.mjs).
  - Created and executed **10 self-contained live verification suites** against compiled local NestJS (`node dist/main.js`, isolated port `3979`) + live Supabase Cloud (`your-supabase-project-ref`) covering **Eduardo**, **Monica**, and an untouched `pureAnon` client — each shipping `run-<phase>-live-verification.mjs`, `curl-commands.md`, raw JSON capture, and `<phase>-evidence.md`:
    - `phase-0-to-2` (Part A, Milestones `0.1–2.3`): **`22/22` PASS**, `0` leftover QA rows
    - `phase-3` (Transfers, Settlements, Responsibility & Account Purposes, `3.1–3.3`): **`9/9` PASS**, `0` leftover QA rows
    - `phase-4` (Payday Cycle, Income Sources, Safe-to-Spend v2 & Holiday Override `£1,213.27`/`£613.27`, `4.1–4.3`): **`16/16` PASS**, `0` leftover QA rows
    - `phase-5` (Financial Calendar, Planned Events, 1-to-1 Reconcile & 31-Day Projection, `5.1–5.3`): **`13/13` PASS**, `0` leftover QA rows
    - `phase-6` (Debts, Payments, Mark Paid Off & 0% Balance Transfer Simulator `£60` fee + 4 unconfirmed assumptions, `6.1–6.3`): **`13/13` PASS**, `0` leftover QA rows
    - `phase-7` (Savings Resilience `6.01 mo`/`9.44 mo`, 24-Month Forecast `optimistic £56,515.36 >= expected £54,248.36 >= conservative £50,847.86`, Isolated What-If Simulator, `7.1–7.3`): **`14/14` PASS**, `0` leftover QA rows
    - `phase-8` (UK Bank Statement Imports — HSBC, Chase & Revolut local-only CSV parsing, `0p` reconciliation, idempotency, partner `404` RLS, `8.1–8.3`): **`13/13` PASS**, `0` leftover QA rows, `0` external AI calls
    - `phase-9` (Analytics v2 across `my_share`/`household`/`combined`, zero `budgetHealth`, Calm Alerts & Preferences round-trip, `9.1–9.2`): **`13/13` PASS**, `0` leftover QA rows
    - `phase-9b` (Service-Backed AI Copilot `GET /ai/models` 15 active models / `0` retired, `public.profiles` AI priority round-trip, `POST /ai/confirm-action` `create_account`/`delete_account`/`409` duplicate budget guard with `0` cloud LLM spend, `9B.1–9B.5`): **`9/9` PASS**, `0` leftover QA rows
    - `phase-10` (Dashboard Cockpit v2, Settings, Accounts/Categories, Budgets/Holiday, Savings Resilience & Privacy Shield, `10.1–10.5`): **`38/38` PASS**, `0` leftover QA rows
- **Automated & Live Verification Totals:**
  - `npm run lint`: **`0` errors, `0` warnings**
  - `npm run build`: **`0` errors**
  - `npm test && TZ=Europe/London npm test`: **`41/41` suites, `295/295` tests passing (`0` failed, `0` skipped)**
  - Live HTTP + Supabase Cloud RLS verification across all 10 phases: **`160/160` checks PASSED (`0` failed, `0` leftover QA records)**

### How to Test the Changes on the Frontend as a Software User and Human

1. **Review the Proof-of-Work Evidence Folders:**
   - Open `finance-app-backend/docs/ED-docs/cadence-prd/tests/README.md` to browse all 10 backend phase reports, copy-pasteable `curl-commands.md` files, and raw live JSON captures.
   - To re-run any backend phase live yourself against Supabase Cloud without leaving any test data behind, run `npm run build` then e.g. `node docs/ED-docs/cadence-prd/tests/phase-10/run-phase-10-live-verification.mjs` and confirm `Failed: 0` and `"status":"CLEANED"`.
2. **Walk Through the Live App on Your Phone or Android Emulator (`Pixel_10_Pro`):**
   - Start the local backend (`npm run start:dev`) and Expo (`npx expo start`), open **Cadence** as **Eduardo** (`primary-member@example.com`), and walk through all 5 bottom tabs:
     - **Dashboard:** Check Personal (`£3,204.27`) vs Household (`£4,118.27`) Safe to Spend, tap **How this is calculated** to inspect every penny line, check **Calm Notices (8 active)**, **Couple Ledger (`Monica owes you £50.00`)**, **Joint Account Top-Up (`Covered — £1,345.00`)**, and toggle the header Moon icon to verify **Dark Mode** and **Light Mode**.
     - **Settings (top-right gear):** Confirm **AI Provider Priority** (`OpenAI Cloud`, `Google Gemini`, `Local Ollama`), **Payday (`25`, buffer `£250`, `Payday to Payday`, `Previous working day`)**, **Calm Alert Preferences (`90/60/30/7` days)**, and **Linked Partner Account (`Monica`)** load directly from Supabase Cloud.
     - **AI Assistant & Dashboard Sparkles Modal:** Confirm `Auto (My Order)` and active GA model buttons (`GPT-5.4 Nano`, `GPT-5.4 Mini`, etc.) match in both places with GBP calm copy and zero retired models.
     - **Money Hub:** Open **Accounts** (`Liquid Spendable £5,233.20` vs `Net Worth £9,618.20`), **Budgets** (`December 2026`, `Unified Allocation £609.30 of £1,270.00`), **Holiday Plans (1)** (`December Festive & Family Break`, `Safe Holiday Budget £1,628.00`), **Savings** (`6.0 mo` Emergency Fund Coverage, `Protected £4,200.00` / `Allocated £1,630.00`), **Bills**, and **Categories**.
     - **Transactions & Analytics:** Confirm `Secret Anniversary Gift` displays as `Private`, and switch **Analytics** between `My Share` (`-£335.30`) and `Household` (`-£483.00`).


---

## 2026-12-08 — Part C, Phase 11, Milestone 11.1: Frontend Financial Calendar, Recurring Bills & Income Sources Integration

### What Was Changed

- **Backend Code Changes:** None required — existing Phase 4 & Phase 5 endpoints (`GET /calendar/events`, `GET /calendar/projection`, `POST/PUT/DELETE /calendar/events`, `POST /calendar/events/:id/reconcile`, `GET/POST/PUT/DELETE /transactions/recurring`, `POST /transactions/recurring/:id/pay`, `GET/POST/PUT/DELETE /income-sources`) were already live and matched the new frontend services 1:1.
- **Verification:** Confirmed zero backend regressions (`41/41` Jest suites, `295/295` tests passing in UTC and `TZ=Europe/London`) and live end-to-end persistence + `0` leftover QA teardown against local NestJS (`:3020`) + Supabase Cloud (`your-supabase-project-ref`) driven from the `Pixel_10_Pro` Android emulator (`finance-app/DOCS/ED-docs/cadence-prd/tests/milestone-11-1/`).

### How to Test the Changes on the Frontend as a Software User and Human

1. Run `finance-app-backend` (`npm run start:dev`) and open **Cadence → Money Hub → Calendar** as **Eduardo** (`primary-member@example.com`).
2. Switch across **Month**, **Week**, and **Timeline** views, toggle **Personal ⇄ Household**, tap **+ Planned Event** to verify validation and non-balance-mutating calendar projections, and open **Bills (4)** and **Income (2)** to inspect recurring commitments and expected salary schedules.


---

## 2026-12-08 — Phase 11, Milestone 11.1B: Local Ollama Chat Reliability, Response Normalization, MLX/Context Fix & Honest Model Availability

### What Was Changed

- **Resilient Agent Response & Tool-Call Normalization (`src/ai/services/ai-chat.service.ts`):**
  - Added `parseAndNormalizeAgentResponse()`, `extractReplyString()`, `resolveNonEmptyReply()`, and `normalizeAgentActions()` so local models emitting alternate JSON keys (`response`, `message`, `answer`, `text`, `content`, nested `{ data | result | output }`), markdown-fenced JSON, plain non-JSON prose, or alternate tool-call shapes (`name`/`arguments`, `tool_calls`, string shorthand) always produce a valid non-empty `reply` and never render blank chat bubbles or crash with `500`.
- **Native Ollama `/api/chat`, `think: false`, Apple MLX Detection, `num_ctx: 8192` & `120s` Timeout (`src/ai/providers/ollama-provider.service.ts`, `.env`, `.env.example`):**
  - Switched `getChatCompletionWithMeta()` to Ollama's native `/api/chat` (`system` / `history` / `user` messages) with `think: false` (plus automatic one-time retry without `think` on older Ollama `400` responses).
  - Read `details.runner === 'mlx'` during `/api/tags` discovery and omit grammar-constrained `format: 'json'` on Apple MLX models (`gemma4:12b`, `qwen3.5:4b`) to eliminate MLX JSON-sampler deadlocks while `AiChatService` safely parses raw or fenced JSON.
  - Added `options: { num_ctx: 8192, num_predict: 1024 }` (configurable via `OLLAMA_NUM_CTX`) so Cadence's ~3,500–4,600 token financial context is never silently truncated at Ollama's default 4,096-token window.
  - Raised `DEFAULT_REQUEST_TIMEOUT_MS` (and `.env` / `.env.example` `OLLAMA_REQUEST_TIMEOUT_MS`) from `25000` to `120000` (2 minutes) while keeping the offline-host probe fast at `1500ms`, and mapped `AbortError` and unreachable hosts cleanly to `ServiceUnavailableException` (`503`).
  - Kept explicit local model selection strictly honest: explicitly picking an uninstalled model (e.g. `gemma4:e4b`) throws a clean `503 ServiceUnavailableException` naming installed local tags plus `ollama pull <tag>`, while `Auto`/default mode automatically falls back to installed Gemma 4 / Ollama tags.
- **Installed-First Model Sorting (`src/ai/mappers/ai-chat.mapper.ts`):**
  - Updated `toModelsDiscoveryResponse()` to sort installed/available local Ollama models ahead of uninstalled catalog tags.
- **KV Prefix-Cache & Safe-to-Spend Prompt Optimization (`src/ai/core/prompts.ts`):**
  - Removed second-by-second `timeStr` from the top of `buildSystemPrompt()`, placed dynamic `${contextSection}` after the static rules/tool catalog (dramatically improving KV prefix caching across Ollama, OpenAI, and Gemini), and labeled `get_dashboard_summary` explicitly as returning `Safe to Spend Today` with Personal-view default without redundant clarification prompts.
- **Unit Tests & Proof-of-Work Evidence:**
  - Updated `test/unit/ai-routing-fallback.spec.ts` and `test/unit/ai-chat.service.spec.ts` with full positive and negative coverage.
  - Committed repeatable live verification runner, cURL guide, JSON output, and evidence report under `docs/ED-docs/cadence-prd/tests/milestone-11-1b/` and updated `docs/ED-docs/cadence-prd/tests/README.md`.

### Tests Run & Verification Result

- `npm run lint`: **PASS** (`0` errors, `0` warnings)
- `npm run build`: **PASS** (`0` errors)
- `npm test && TZ=Europe/London npm test`: **PASS** (`41/41` suites, `301/301` tests, `0` skipped)
- `node docs/ED-docs/cadence-prd/tests/milestone-11-1b/run-milestone-11-1b-live-verification.mjs`: **PASS** (`10/10` live checks against local Mac Ollama & Supabase Cloud — `401`, `400`, installed-first discovery, honest `503` for uninstalled `gemma4:e4b`, `gemma4:latest` greeting & live `£9,618.20` balances, `Auto` Ollama fallback in `2.2s`, `gemma4:12b` MLX, and `qwen3.5:4b` MLX; `0` DB mutations, `0` external cloud LLM calls).

### How to Test the Changes on the Frontend as a Software User and Human

1. **Rebuild and restart your local NestJS backend** (`cd finance-app-backend && npm run build && npm run start:prod` or restart your `:3020` terminal) so your phone talks to the new Milestone 11.1B build, and make sure Ollama is running on your Mac.
2. Open the Cadence app on your phone/emulator and tap the **AI Assistant** tab at the bottom.
3. Scroll the top model selector bar to the **Ollama** chips and confirm your **actually installed Mac models** (such as `Ollama Gemma 4 12B`, `Ollama qwen3.5:4b`, `Ollama gemma4:latest`, `Ollama gemma3:1b`) appear **first with bright green dots**, while uninstalled catalog models (`Ollama Gemma 4 E4B`, `Ollama Gemma 4 E2B`, `Ollama Llama 3.2 3B`) appear **after them with grey dots**.
4. Tap **`Ollama gemma4:latest`** (green dot), type **`hello`**, and tap Send. Confirm a warm, populated assistant bubble appears within a few seconds (**never a blank grey bubble**).
5. Ask **`What are my bank balances?`** using `Ollama gemma4:latest`. Confirm the assistant cites your **real live GBP (`£`) account balances** accurately (e.g. `HSBC Current`, `Lloyds Joint Bills`, `Marcus Emergency Fund`) instead of guessing or truncating.
6. Test a heavier installed local model by tapping **`Ollama qwen3.5:4b`** or **`Ollama Gemma 4 12B`** and sending **`Hello there, what can you help me with?`**. Confirm it replies cleanly without timing out at 25 seconds or returning a raw `500` error.
7. **Test the negative edge case:** Scroll right to an uninstalled local model with a grey dot (**`Ollama Gemma 4 E4B`**), tap it, and send **`hello`**. Confirm the pink error bubble tells you honestly that `gemma4:e4b` is not installed, lists your installed models, and shows `ollama pull gemma4:e4b` — without claiming your backend is offline or silently switching models behind your back.
8. Tap **`Auto (My Order)`** (with Local-First or your preferred order) and send **`hello`** to confirm automatic fallback selects your installed local Gemma 4 smoothly.


---

## 2026-12-08 — Phase 11, Milestone 11.2: Frontend Debt Management & 0% Balance Transfer Simulator Integration Check (No Backend Code Changes Required)

### What Was Changed

- **Backend Impact Assessment:** Confirmed all required REST endpoints, DTOs, integer-pence debt calculations, 0% promo payoff warnings, payment recording, mark-paid-off history retention, Anti-BOLA RLS policies, and the deterministic read-only 0% Balance Transfer Simulator (`POST /debts/simulate-balance-transfer` with `unconfirmedAssumptions[]`) were already delivered in Phase 6 (`DebtsModule`). Zero backend source modifications were needed.
- **Live Contract Re-Verification:** Re-ran `node docs/ED-docs/cadence-prd/tests/phase-6/run-phase-6-live-verification.mjs` against live Supabase Cloud (`your-supabase-project-ref`) alongside the new Milestone 11.2 frontend (`DebtsTab` + `BalanceTransferModal`) on `Pixel_10_Pro`: **`13/13` PASS**, `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaDebts":0}`.

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your local NestJS backend (`PORT=3020`) is running and open Cadence on your phone or Android emulator.
2. Navigate to **Money Hub → Debts**.
3. Verify your live debts (`Barclaycard 0% Balance Transfer` and `Monzo Personal Loan`), total outstanding liabilities (`£3,558.00`), 0% promotional deadline warning (`£825.00/mo needed to clear`), and upcoming payoff milestones (`+£127.23/mo` and `+£185.00/mo` disposable income recovered).
4. Tap **0% Transfer Simulator**, choose `Barclaycard 0% Balance Transfer`, and tap **Run 0% Transfer Comparison** to confirm all 4 deterministic comparisons (0% Transfer, Keep Current Path, Pay Off From Savings with Emergency Fund check, Pay Off From Monthly Income) plus the **Unconfirmed Assumptions** warning box render live without modifying real data.
5. Test negative form validation by opening **+ Add Debt** and tapping **Save Debt** with an empty creditor, then optionally create a temporary debt, record a payment via **Record Payment**, test **Paid Off**, and delete it cleanly.
6. Toggle **Personal ⇄ Household** and **Light ⇄ Dark Mode** to confirm full UI and API parity.



---

## 2026-12-08 — Phase 11, Milestone 11.3: Modular Frontend Transactions, Splits, Transfers & Responsibilities Integration Check (No Backend Code Changes Required)

### What Was Changed

- **Backend Impact Assessment:** Confirmed all required REST endpoints, DTO validations (`CreateTransactionDto`, `UpdateTransactionDto`), integer-pence allocations (`replace_transaction_allocations` RPC), transfer balance triggers (`account_id` → `transfer_to_account_id`), refund netting, `responsibility_type` (`personal | agreed_responsibility | reimbursable_split`), `status` (`pending | posted`), 3-way `scope` (`shared | household | private`), and Couples RLS isolation were already delivered in Phases 2 & 3 (`TransactionsModule`). Zero backend source modifications were needed.
- **Live Contract Re-Verification:** Re-ran `node docs/ED-docs/cadence-prd/tests/phase-3/run-phase-3-live-verification.mjs` against live Supabase Cloud (`your-supabase-project-ref`) alongside the new Milestone 11.3 frontend (`TransactionsScreen` + modular `TransactionForm`) on `Pixel_10_Pro`: **`9/9` PASS**, `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaAccounts":0,"leftoverQaTransactions":0,"leftoverQaSettlements":0}`, and `0` unexpected `4xx`/`5xx` server errors across the live UI create/edit/delete session.

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your local NestJS backend (`PORT=3020`) is running and open Cadence on your phone or Android emulator.
2. Tap the **Transactions** tab and confirm live transactions load from Supabase Cloud with `Rule F5` monthly totals (internal transfers excluded, refunds netted) and distinct `Transfer`, `Refund`, `Pending`, `Agreed`, `Split`, and `Shared / Household / Private` badges.
3. Tap the **`+`** button to open **New Transaction** and verify all 4 types (**Expense | Income | Transfer | Refund**), GBP (`£`) account balances, **Status** (**Posted | Pending**), 3-way **Privacy Scope**, and **Couple Responsibility & Splits** (showing Monica's name under `Paid By` and `Cost Split` fetched from `/household`).
4. Test negative validation: tap **Save Transaction** with an empty amount (confirm inline red validation banner) and switch to **Transfer** selecting the same account as source and destination (confirm inline red guard).
5. Create a small temporary test split expense (`£12.00`, `Pending`, `Reimbursable Split`, `50 / 50`), confirm it saves and appears in the ledger immediately, tap it to open **Edit Transaction**, and delete it via the trash icon so no test rows remain.
6. Toggle **Light ⇄ Dark Mode** from the Dashboard and return to **Transactions** to confirm clean contrast and layout.


---

## 2026-12-08 — Phase 11, Milestone 11.4: UK Bank Statement Import & Reconciliation Modal Integration Check (No Backend Code Changes Required)

### What Was Changed

- **Backend Impact Assessment:** Confirmed all required REST endpoints (`GET /imports`, `POST /imports/parse`, `GET /imports/:id`, `PATCH /imports/:id/rows/:rowId`, `POST /imports/:id/confirm`, `DELETE /imports/:id`), local Node HSBC/Chase/Revolut/Generic CSV & PDF parsers (zero third-party AI upload), opening/closing balance reconciliation, SHA-256 file & row fingerprinting, Partner RLS isolation, and idempotent atomic confirmation were already delivered in Phase 8 (`ImportsModule`). Zero backend source modifications were needed.
- **Live Contract Re-Verification:** Verified live frontend Android file upload (`POST /imports/parse` → `GET /imports/:id` → `PATCH /imports/:id/rows/:rowId` → `DELETE /imports/:id`) against local NestJS (`PORT=3979`) + Supabase Cloud with zero unexpected `4xx`/`5xx` errors, and re-ran `node DOCS/ED-docs/cadence-prd/tests/phase-8/run-phase-8-live-verification.mjs`: **`13/13` PASS**, `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaStatementImports":0,"leftoverQaAccounts":0,"externalAiCallsMade":0}`.

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your local NestJS backend (`PORT=3020`) is running and open Cadence on your phone or Android emulator.
2. Open **Import Bank Statement** via **Transactions → Import** or **Money Hub → Accounts → Import**.
3. Pick an account (e.g., `Chase Everyday` or `HSBC Current`), upload a CSV/PDF statement via **Choose CSV or PDF Statement** (or paste CSV rows under **Paste CSV Text**), and tap **Parse Statement**.
4. Verify the **Reconciliation Banner** shows exact GBP opening/closing balances and parsed row counts, expand a row to edit its Merchant/Type/Category/Transfer Account/Debt (`PATCH /imports/:id/rows/:rowId`), and test tapping **Confirm Import** while a row still requires review to confirm the unresolved-review guard.
5. Either confirm a real statement cleanly (confirming duplicate rows are blocked and transactions appear immediately) or tap **Discard Draft** (`DELETE /imports/:id`) to leave zero test drafts behind.
6. Toggle **Light ⇄ Dark Mode** to confirm crisp readability across the modal and entry buttons.


---

## 2026-12-08 — Phase 11, Milestone 11.4B: Dynamic Universal UK Bank PDF Parser Engine (`dynamic-pdf-table.util.ts`)

### What Was Changed

- **Column-Aware PDF Extraction (`src/utils/statement-parsers/pdf-text-extractor.util.ts`, `statement-parser.types.ts`, `statement-parser.registry.ts`):**
  - Extended `extractPdfTextLocally()` to return `visualPages: PdfVisualLine[][]` with exact `{ x, right, str }` bounds per visual row alongside plain `text` (`100%` local in Node, zero external AI upload).
- **Bank-Agnostic Dynamic PDF Table Parser (`src/utils/statement-parsers/dynamic-pdf-table.util.ts`):**
  - Dynamically detects table column headers (`Paid out / Money out / Debit / Withdrawals`, `Paid in / Money in / Credit / Deposits`, `Amount`, `Balance`) tolerant of broken PDF font kerning (e.g. `£ Paid o ut`, `BALANCE BROUGHT FORW ARD`).
  - Handles split Paid-Out/Paid-In column tables (HSBC, Lloyds, Halifax, Barclays, NatWest, Santander, Nationwide, First Direct), wrapped multi-line descriptions, international FX text lines inside the description column (e.g. `USD 24.00 @ 1.3157`), trailing `D`/`DR` overdraft balance markers, multi-page carry-forward balances, and footer/legal section skipping.
  - Handles signed single-amount & vertically stacked 3-line PDF rows (Chase UK, Monzo, Starling, Revolut, Wise) with date-prefixed Opening/Closing balance lines and standalone type subtitles (`Payment`, `Transfer`, `Purchase`, etc.), plus mathematical running-balance delta signing for headerless/unknown bank PDFs.
- **Adapter Integration & Universal PDF Fallback (`hsbc-uk.parser.ts`, `chase-uk.parser.ts`, `generic-csv.parser.ts`, `index.ts`):**
  - Delegated HSBC UK and Chase UK PDF parsing onto `parseDynamicBankPdf()` and expanded `GenericCsvStatementParser` (`generic_csv`) to support **`['csv', 'pdf']`** so any other UK bank PDF works automatically out of the box.
- **Anonymized Unit Tests (`test/unit/statement-parsers.spec.ts`):**
  - Added synthetic regression tests covering multi-page split-column PDFs with kerning splits, FX description lines, and `D` overdraft balances (`0p` diff), Chase UK stacked 3-line PDFs (`0p` diff), and an unknown UK bank (Starling-style) PDF parsed via the universal fallback (`0p` diff).

### Tests Run & Verification Result

- `npm run lint`: **PASS** (`0` errors, `0` warnings)
- `npm run build`: **PASS** (`0` errors)
- `npm test && TZ=Europe/London npm test`: **PASS** (`41/41` suites, `303/303` tests, `0` skipped)
- `node DOCS/ED-docs/cadence-prd/tests/phase-8/run-phase-8-live-verification.mjs`: **PASS** (`13/13` checks, `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaStatementImports":0,"leftoverQaAccounts":0,"externalAiCallsMade":0}`)
- **Live Real-PDF Simulator Audit (`Pixel_10_Pro` + `PORT=3979`):** Verified real 6-page HSBC UK PDF (`86` rows, `0p` diff) and real 2-page Chase UK PDF (`8` rows, `0p` diff) uploaded natively through Android Files (`expo-document-picker` + SDK 55 `File.base64()`), both reconciling to `£0.00` under both `Auto-Detect` and generic `Other Bank` mode, then discarded both test drafts cleanly (`Remaining unconfirmed drafts: 0`, `0` `adb logcat` errors, zero personal data committed).

### How to Test the Changes on the Frontend as a Software User and Human

1. Rebuild and restart your local NestJS backend (`cd finance-app-backend && npm run build` then start/restart your backend server).
2. Open Cadence on your phone or emulator and tap **Transactions → Import** (or **Money Hub → Accounts → Import**).
3. Choose any target account, leave **Auto-Detect** selected (or tap **Other Bank** for Monzo, Starling, Lloyds, Barclays, NatWest, Santander, etc.), tap **Choose CSV or PDF Statement**, and pick a real bank statement PDF or CSV from your device.
4. Tap **Parse Statement** and verify the green **`Opening & closing balances match to the penny`** reconciliation banner, accurate GBP totals, and auto-detected Transfers / Debt Payments.
5. Tap any `Review Required` row to edit its Merchant, Type, or Category/Transfer/Debt link, then tap **Confirm Import** (or **Discard Draft** if you are only testing).



---

## 2026-12-08 — Phase 11, Milestone 11.5: Analytics Spending & Factual Insights Frontend Integration Check (No Backend Code Changes Required)

### What Was Changed

- **Backend Impact Assessment:** Confirmed all required Analytics v2 REST endpoints, DTO validations (`AnalyticsQueryDto` accepting `month`, `year`, `filter: my_share | household | combined`, `cycle_mode: calendar | payday`), integer-pence aggregations, Payday vs Calendar UK cycle calculation (`calculateFinancialCycleWindow`), Fixed vs Variable & Essential vs Discretionary splits, Top Merchants normalization, Monthly Debt Repayments, Actual Net Savings vs Planned Target, Cash Flow & Recurring Trends, Net Financial Position, and the 7 factual zero-health-score insight detectors (`Rule F13`) were already delivered in Phase 9, Milestone 9.1 (`AnalyticsModule`). Zero backend source modifications were needed.
- **Live Contract Re-Verification:** Re-ran `VERIFY_BASE_URL=http://127.0.0.1:3979 node DOCS/ED-docs/cadence-prd/tests/phase-9/run-phase-9-live-verification.mjs` against live Supabase Cloud (`your-supabase-project-ref`) alongside the refactored Milestone 11.5 frontend on `Pixel_10_Pro`: **`13/13` PASS**, `TEARDOWN_PROOF: {"status":"CLEANED","preferencesRestored":true,"leftoverQaAlerts":0}`, and `0` unexpected `4xx`/`5xx` server errors across live Payday/Calendar, Combined/My Share/Household, and empty-month UI walkthroughs.

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your local NestJS backend is running and open Cadence on your phone or Android emulator.
2. Tap the **Analytics** tab and confirm live data loads cleanly under the **3-mode top switcher** (**Spending & Cash Flow | 24-Month Forecast | What-If Simulator**).
3. Switch between **Payday Cycle** (anchored to your Settings payday) and **Calendar Month**, and toggle **Combined**, **My Share**, and **Household** to confirm live recalculation of Income, Spending, Net Cash Flow, Monthly Debt Repayments, Actual Net Savings, Cash Flow & Recurring trends, Net Financial Position, Fixed vs Variable, Essential vs Discretionary, Top Merchants, and Factual Insights (`"Why you are seeing this"`).
4. Step forward into an empty future month in **Calendar Month** mode (confirming smooth month stepping across February and calm empty states) and tap **This month** to return.
5. Tap **24-Month Forecast** and **What-If Simulator** to verify the top switcher, and toggle **Light ⇄ Dark Mode** from the Dashboard to confirm readable Dark Mode contrast.



---

## 2026-12-08 — Phase 11, Milestone 11.6: 24-Month Forecast & What-If Simulator Frontend Integration Check (No Backend Code Changes Required)

### What Was Changed

- **Backend Impact Assessment:** Confirmed all required Phase 7 REST endpoints and DTO validations — `GET /forecast` (`months`, `view`, `mode`), `GET/POST/PUT/DELETE /scenarios`, isolated `POST /scenarios/simulate` (Rule F11 zero real-table mutations across all 13 scenario templates), and explicit `{ confirm: true }` `POST /scenarios/:id/convert` (409 idempotency + compensating rollback) — were already delivered in Phase 7 (`ForecastModule` & `ScenariosModule`). Zero backend source modifications were needed.
- **Live Contract Re-Verification:** Re-ran `VERIFY_BASE_URL=http://127.0.0.1:3979 node DOCS/ED-docs/cadence-prd/tests/phase-7/run-phase-7-live-verification.mjs` against live Supabase Cloud (`your-supabase-project-ref`) alongside the live Milestone 11.6 frontend on `Pixel_10_Pro`: **`14/14` PASS**, `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaSavingGoals":0,"leftoverQaScenarios":0}`, and `0` unexpected `4xx`/`5xx` server errors across live Forecast & What-If walkthroughs.

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your local NestJS backend is running and open Cadence on your phone or Android emulator.
2. Tap **Analytics → 24-Month Forecast** and test **Personal | Household**, **3M | 6M | 12M | 24M**, **Optimistic | Expected | Conservative**, **Balance | Savings | Debt | Net Worth** curve tabs, **Loan-Completion Disposable Jumps**, and tapping any monthly row to inspect its exact derivation sheet.
3. Tap **Analytics → What-If Simulator**, browse all **13 Preset Templates**, test inline form validation in the scenario editor, tap **Compare** on a saved scenario to view the isolated Baseline vs Scenario comparison overlay & unconfirmed assumptions, and tap **Convert to Planned Events** to verify the explicit confirmation dialog (tapping **Cancel** unless you wish to commit real planned events/debts).
4. Toggle **Light ⇄ Dark Mode** from the Dashboard and return to **Analytics** to confirm readable Dark Mode contrast.



---

## 2026-12-08 — Phase 11, Milestone 11.7: Biometric Sign-In & App Unlock Auth Refresh Integration Check (No Backend Code Changes Required)

### What Was Changed

- **Backend Impact Assessment:** Confirmed `POST /auth/login` and `POST /auth/refresh` in `AuthController` / `AuthService` already issue and rotate single-use Supabase GoTrue refresh tokens cleanly and reject expired/invalid refresh tokens with `401 Unauthorized`. Zero backend source modifications were needed for hardware-backed biometric sign-in and app unlock.
- **Live Contract Verification:** Verified live `POST http://127.0.0.1:3979/auth/refresh` against Supabase Cloud (`your-supabase-project-ref`) — valid refresh token returned **`HTTP 201`** with a brand-new rotated `access_token` + `refresh_token`, the rotated JWT fetched `GET /user/profile` with **`HTTP 200`**, and an invalid refresh token returned **`HTTP 401`**. Also re-ran `phase-0-to-2` live suite: **`22/22` PASS**, `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaTransactions":0}`.

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your NestJS backend is running and open Cadence on your phone (Pixel 11 / Pixel 9a with Fingerprint or Face Unlock enrolled) or emulator.
2. Sign in once with email and password, enable **Biometric Sign-In** via the opt-in prompt (or **Settings → Security**), and verify with your fingerprint, face, or device PIN.
3. Log out from **Settings**, then tap **"Sign in with Fingerprint / Face"** on **Login** to confirm 1-tap secure session restore via `POST /auth/refresh` (with rotated token saved back to hardware-backed SecureStore).
4. Enable **Lock App on Launch & Resume** in **Settings → Security**, background the app for 4+ seconds, reopen to confirm the **Unlock Cadence** gate, and test **Forget This Device** + **Dark Mode** contrast.


---

## 2026-12-09 — Part D, Phase 13, Milestone 13.1: Expo Native Local AI Module Integration Check (No Backend Code Changes Required)

### What Was Changed

- **Backend Impact Assessment:** Milestone 13.1 creates the Android native Expo module (`finance-app/modules/expo-local-ai`) wrapping Google AI Edge LiteRT-LM (`0.20.1`) and optional Android AICore (`com.google.mlkit:genai-prompt:1.0.0`), plus its safe TypeScript bridge and RAM-aware capability helpers. No backend endpoints, DTOs, or Supabase migrations were required for Milestone 13.1 (per-user `on_device` provider priority persistence and model preferences will be added in Milestone 13.2).
- **Live Compatibility Check:** Verified live NestJS backend (`PORT=3979` against Supabase Cloud `your-supabase-project-ref`) alongside the updated Milestone 13.1 frontend on `Pixel_10_Pro`: **`0` unexpected `4xx`/`5xx`** responses (`ZERO_4XX_5XX`) and **`0` leftover QA records**.

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your NestJS backend is running and open Cadence in **Expo Go SDK 55** on your Android phone or emulator.
2. Navigate through **Dashboard**, **AI Assistant**, **Settings**, and **Light ⇄ Dark Mode** to confirm the app boots and communicates normally with the backend with zero Expo Go native-module errors.
3. Once **Milestone 13.2** adds the **Settings → On-Device AI & Model Downloader** UI and you install an Android build (`eas build --platform android --profile preview`), your Pixel 11 and Monica's Pixel 9a will detect local RAM, AICore status, and run `.litertlm` models directly on-device.


---

## 2026-12-09 — Part D, Phase 13, Milestone 13.2: 4-Provider AI Settings (`Phone` vs `Mac`), Local Only & Per-Tier Model Overrides

### What Was Changed

- **Supabase Migration (`supabase/migrations/20261209110000_on_device_ai_provider_settings.sql` — pushed to `your-supabase-project-ref`):**
  - Upgraded `public.profiles.ai_provider_order` from 3 to 4 providers (`on_device`, `ollama`, `openai`, `gemini`), backfilling existing user rows cleanly without disrupting each user's current top provider.
  - Added `ai_local_only BOOLEAN NOT NULL DEFAULT false` and `ai_tier_models JSONB NOT NULL DEFAULT '{}'::jsonb` with strict check constraints while preserving existing `auth.uid() = id` RLS isolation between household partners.
- **NestJS Domain Updates (`src/ai/core/models.ts`, `src/models/user.dto.ts`, `src/repositories/user/user.repository.ts`, `src/mappers/user/user.mapper.ts`, `src/services/user/user.service.ts`, `src/ai/models/ai-chat.dto.ts`, `src/ai/services/ai.service.ts`, `src/ai/services/ai-chat.service.ts`):**
  - Added 4-provider presets (`phone_first`, `mac_first`, `openai_first`, `gemini_first`), `extractServerExecutableProviders` (skipping phone-only `on_device` on server execution and blocking paid `openai`/`gemini` when `ai_local_only` is enabled), and `sanitizeAiTierModels` (validating tier keys & custom model overrides up to 120 chars).
  - Updated `AiChatRequestDto` to accept 4-provider `providerOrder` arrays and wired `AiChatService` + `AiService` to honor saved `ai_local_only` and `ai_tier_models` in Auto mode.
- **Tests & Live Proof-of-Work Evidence:**
  - Updated `test/unit/ai-routing-fallback.spec.ts` and `test/unit/user.controller.spec.ts` (`41/41` suites, `304/304` tests PASS in UTC & `TZ=Europe/London`, ESLint `0/0`, `nest build` clean).
  - Committed repeatable live HTTP & cross-partner RLS verification under `DOCS/ED-docs/cadence-prd/tests/milestone-13-2/` (`13/13` PASS, Monica cross-update blocked `0` rows, `anon` blocked `0` rows, `TEARDOWN_PROOF: {"status":"CLEANED","eduardoProfileRestored":true,"leftoverQaRows":0}`).

### How to Test the Changes on the Frontend as a Software User and Human

1. Ensure your NestJS backend is running and open Cadence → **Settings** on your phone or Android emulator.
2. In **AI Provider Priority**, switch presets (**Phone First**, **Mac First**, **OpenAI First**, **Gemini First**), toggle **Local Only — Never Call Paid Cloud**, and expand **Preferred model** under any tier to save a preset or custom model name — pull down to refresh Settings to confirm every change persisted to Supabase `public.profiles`.
3. Sign in on your partner's phone (Monica's Pixel 9a) and confirm her provider order, Local Only switch, and per-tier model overrides stay completely separate from yours.
4. Scroll to **On-Device Phone AI Models** to verify your detected RAM/AICore badges, **Download in App** / **Open Model Page** / **Import Downloaded `.litertlm` File**, and the **Step-by-step setup guide** in both Light and Dark Mode.


---

## 2026-12-09 — Part D, Phase 13, Milestone 13.3: On-Device Local Context/Interpretation APIs, Strict Hybrid Segment Routing & Clean `503` Local Only Guard

### What Was Changed

- **On-Device Companion Endpoints (`src/ai/controllers/ai-chat.controller.ts`, `src/ai/services/ai-chat.service.ts`, `src/ai/models/ai-chat.dto.ts`):**
  - Added `@UseGuards(AuthGuard)` `POST /ai/local/context` (`LocalAiContextRequestDto`) preloading core profile/household/accounts/categories + `get_dashboard_summary` (Personal view by default) + requested read-only tools through `AiToolExecutorService` under strict caller JWT RLS (`0` cloud LLM spend, strictly ignoring any mutation tools).
  - Added `@UseGuards(AuthGuard)` `POST /ai/local/interpret` (`LocalAiInterpretRequestDto`) reusing the exact tolerant JSON parser, deterministic read/simulation tool follow-up (`needs_tool_followup`), ghost-confirm stripping, and 100% Human-in-the-Loop mutation draft interception (`AiChatMapper.toActionDraft`, zero silent DB writes) so on-device phone models achieve 1:1 Draft Card parity with Cloud and Mac Ollama.
- **Strict Segment Routing & Clean HTTP `503` Guards (`src/ai/core/models.ts`, `src/ai/services/ai.service.ts`):**
  - Added optional `strictProviderOrder?: boolean` to `AiChatRequestDto`, `extractServerExecutableProviders`, and `AiService` so multi-segment hybrid orders like **`Mac First` (`Mac → Phone → OpenAI → Gemini`)** can probe strictly `["ollama"]` without silently jumping to paid cloud before the phone's free Tier-1 backup runs.
  - Upgraded `AiService` `localOnly` and unavailable-provider errors from generic `Error` (`HTTP 500`) to `ServiceUnavailableException` (`HTTP 503`), preserving exact plain-English messages (`"Local Only mode is enabled. Paid cloud providers are blocked in your Settings."`) cleanly over HTTP.
- **Tests & Live Proof-of-Work Evidence:**
  - Added `test/unit/ai-local-context-and-routing.spec.ts` (`42/42` suites, `311/311` tests PASS in UTC & `TZ=Europe/London`, ESLint `0/0`, `nest build` clean).
  - Committed repeatable live HTTP, Rule F17 Draft Parity & Cross-Partner RLS verification under `DOCS/ED-docs/cadence-prd/tests/milestone-13-3/` (`12/12` PASS, Eduardo's `scope='private'` transaction visible to Eduardo and invisible to Monica in `/ai/local/context`, `0` silent writes, `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaRows":0}`).

### How to Test the Changes on the Frontend as a Software User and Human

1. Restart your NestJS backend (`cd /Users/eduardobrito/Desktop/finance-app-backend && npm run start:dev`) and open **Cadence → AI Assistant** on your phone or Android emulator.
2. Inspect the top **Model Selector Bar**: confirm **`Auto (My Order)`** appears alongside hardware-gated Phone chips (`Phone Gemma 4 E2B` / `E4B` on Expo Go & Pixel 9a; plus **`Gemini Nano 4 [TPU]`** chips on Eduardo's Pixel 11 native build).
3. Tap **`Phone Gemma 4 E2B`** in Expo Go and tap **`Safe to Spend today`** to verify the honest plain-English APK guidance message (zero silent cloud fallback).
4. Open **Settings → AI Provider Priority**, select **Phone First**, return to **AI Assistant** on **`Auto (My Order)`**, and ask **`What is my Safe to Spend today?`** — verify seamless Tier-1 → Tier-2 Mac Ollama (`gemma4:latest`) live GBP response (or direct on-device execution + editable Draft Confirmation Cards on a native Android build).
5. Turn **Local Only — Never Call Paid Cloud** ON in **Settings**, return to **AI Assistant**, select **`GPT-5.4 Mini`**, and send a prompt — verify paid cloud is blocked cleanly with `"Local Only mode is enabled. Paid cloud providers are blocked in your Settings."` and verify **Dark Mode** contrast.


---

## 2026-12-09 — Part D, Phase 13, Milestone 13.4: Multimodal Receipt Photo Scanner Vision API (`POST /ai/receipt/scan`)

### What Was Changed

- **Multimodal Vision Providers (`src/ai/providers/ollama-provider.service.ts`, `gemini-provider.service.ts`, `openai-provider.service.ts`, `src/ai/services/ai.service.ts`):**
  - Added native image support to `OllamaProviderService` (`getVisionCompletionWithMeta` using `/api/chat` `images: [base64]` for local Gemma 4 vision), `GeminiProviderService` (`getVisionCompletion` using `inline_data` on `gemini-3.8-flash`), and `OpenAiProviderService` (`getVisionCompletion` using `image_url` on `gpt-5.4-mini`).
  - Added `AiService.getAiVisionCompletion(...)` executing the user's configured priority order, `strictProviderOrder` segments, `tierModels`, and strict HTTP `503` `Local Only` guard.
- **Receipt Scan Endpoint & UK Draft Extraction (`src/ai/core/prompts.ts`, `src/ai/models/ai-chat.dto.ts`, `src/ai/services/ai-chat.service.ts`, `src/ai/controllers/ai-chat.controller.ts`):**
  - Added `@UseGuards(AuthGuard)` `POST /ai/receipt/scan` (`ScanReceiptRequestDto` validating MIME type `image/jpeg|png|webp`, payload size cap `<= 10.5M` chars, and rejecting empty payloads with `400`).
  - Supports **both** zero-upload Tier-1 on-device vision (`rawExtractionJson`, so photos scanned on Pixel 11 / Pixel 9a never leave the phone) and server-side vision (`imageBase64`), normalizing GBP (`£`) totals, UK `DD/MM/YYYY` → `YYYY-MM-DD` dates, expense categories, and 50/50 couple split cues straight into a UUID-resolved editable `TransactionDraft` via `AiChatMapper.toActionDraft` (**zero silent DB writes**).
- **Tests & Live Proof-of-Work Evidence:**
  - Added `test/unit/ai-receipt-scanner.spec.ts` (`43/43` suites, `316/316` tests PASS in UTC & `TZ=Europe/London`, ESLint `0/0`, `nest build` clean).
  - Committed repeatable live multimodal vision, Draft Parity & Cross-Partner RLS verification under `DOCS/ED-docs/cadence-prd/tests/milestone-13-4/` (`7/7` PASS — including live local Mac Ollama `gemma4:latest` reading a real UK Tesco Express `£5.55` receipt PNG to the exact penny with `£0.00` cloud spend, `0` silent DB writes, and `0` leaked Eduardo accounts in Monica's scan; `TEARDOWN_PROOF: {"status":"CLEANED","leftoverQaRows":0}`).

### How to Test the Changes on the Frontend as a Software User and Human

1. Restart your NestJS backend (`cd /Users/eduardobrito/Desktop/finance-app-backend && npm run start:dev`) and open **Cadence** on your phone or emulator.
2. **Test from Transactions:** Open the **Transactions** tab and tap the **`Receipt`** button beside **`Import`**, choose **Take Receipt Photo** or **Choose From Gallery**, optionally enter a note such as `"Split 50/50 with Monica"`, and tap **Scan Receipt**.
3. Confirm the scanned merchant, `£` total, date, suggested category, account, and couple split appear inside the editable **`TransactionDraftCard`** (nothing is saved until you tap **Confirm**!).
4. **Test from AI Assistant:** Open the **AI Assistant** tab, tap the **Camera** icon beside the chat input box, scan a receipt, and confirm the editable **`TransactionDraftCard`** renders right inside your chat thread; test **Local Only** mode and **Dark Mode** contrast as well.


---

## 2026-12-09 — Phase 13, Milestone 13.5: Public Multi-User AI Governance, Super Admin Role & Encrypted BYOK

### What Was Changed
- **Supabase Cloud Migration (`20261209130000_ai_governance_super_admin_and_byok.sql`):**
  - Added `public.profiles.role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('super_admin', 'user'))`, assigning `'super_admin'` strictly to Eduardo & Monica.
  - Added `BEFORE INSERT OR UPDATE` anti-self-escalation trigger `trg_prevent_profile_role_self_escalation` blocking any `authenticated` or `anon` JWT from forging or elevating `profiles.role` (`ERRCODE 42501`).
  - Created strictly owner-only `public.user_ai_credentials` (`UNIQUE (user_id, provider)`, `REVOKE ALL FROM anon`, owner-only RLS policies `auth.uid() = user_id` — zero household sharing).
- **Encrypted BYOK & SSRF-Safe Personal Ollama Backend Slice (`src/ai/`):**
  - Added `src/ai/core/credentials-crypto.ts` (AES-256-GCM encryption `v1:<iv>:<tag>:<cipher>` via `AI_CREDENTIALS_ENCRYPTION_KEY`, non-reversible `maskAiSecret` previews).
  - Added `src/ai/core/ollama-url-guard.ts` blocking cloud metadata IPs (`169.254.169.254`, `0.0.0.0`, `metadata.google.internal`), CGNAT, embedded credentials, and plain HTTP public URLs while classifying private LAN IPs as `direct_lan` and public HTTPS endpoints as `backend_https` with DNS SSRF verification.
  - Added `src/ai/models/ai-credentials.dto.ts`, `src/ai/repositories/ai-credentials.repository.ts`, `src/ai/services/ai-credentials.service.ts`, and `src/ai/controllers/ai-credentials.controller.ts` (`GET/PUT /ai/credentials`, `POST /ai/credentials/test`, `DELETE /ai/credentials/:provider`).
- **Strict Per-Caller AI Policy Isolation:**
  - Upgraded `OpenAiProviderService`, `GeminiProviderService`, `OllamaProviderService`, `AiService`, `AiChatService`, `DashboardService`, and `DashboardSummaryService` so `role = 'user'` callers can NEVER consume owner `OPENAI_API_KEY`, `GEMINI_API_KEY`, server Mac Ollama hosts, or host diagnostics.
  - Exposed read-only `role` on `GET /user/profile` (`UserMapper`) and hardened `UserService.updateProfile` to return `400 BadRequestException` on empty/stripped-only payloads (such as `{ "role": "super_admin" }`).

### Tests & Verification Results
- **Phase 1 Automated Checks:** `npm run lint` (`0` errors, `0` warnings), `npm run build` (`0` errors), `npm test && TZ=Europe/London npm test` (**44/44 suites, 327/327 tests passed**, including `test/unit/ai-governance-byok.spec.ts`).
- **Phase 2 Live Supabase Cloud & RLS Verification (`DOCS/ED-docs/cadence-prd/tests/milestone-13-5/`):** **11/11 checks PASSED, 0 failed**, proving `401` guards, Eduardo & Monica `super_admin`, fresh public QA user `role = 'user'`, `0` diagnostic/owner-key leakage on `GET /ai/models`, API `400` + PostgreSQL trigger `42501` anti-escalation, `503` zero-quota leakage across Chat & Receipt Vision, AES-256-GCM at-rest encryption (`v1:...`), owner-only RLS matrix (`anon = 0`, Eduardo `0`, Monica `0`, owner `1`), SSRF `400` rejections, LAN Ollama save/test/delete, and **`0` leftover QA rows/users** (`TEARDOWN_PROOF: CLEANED`).
- **Phase 3 Defect Caught & Fixed:** Live verification caught `PUT /user/profile` with `{ "role": "super_admin" }` returning `HTTP 500` after `ValidationPipe` stripped `role` to `{}`; fixed with an empty-update guard in `UserService.updateProfile` (`HTTP 400`) + unit regression test.

### How to Test the Changes on the Frontend as a Software User and Human
1. Open Cadence on your Android phone or emulator signed in as **Eduardo** (or **Monica**) and tap the **Settings** gear icon on the Dashboard.
2. Scroll down to **AI Keys & Access**: confirm the emerald banner reads **`Super Admin · Managed AI Included`**, letting you know your account already has server-hosted OpenAI, Gemini, and home Mac Ollama access included.
3. **Test SSRF Security Validation:** In the **Personal Ollama URL** box, enter `http://169.254.169.254/latest/meta-data` and tap **Save** — confirm the app blocks it immediately with *"Cloud metadata or link-local IP addresses are blocked for security reasons."*
4. **Test Personal Home Wi-Fi Ollama:** Replace the URL with your local Ollama address (e.g., `http://192.168.1.50:11434` on phone or `http://10.0.2.2:11434` on emulator), tap **Save**, confirm the pill changes to **`Direct Home Wi-Fi`**, and tap **Test Connection** — confirm it probes Ollama directly over Wi-Fi and reports the number of models ready.
5. **Test Encrypted BYOK & Removal:** Optionally paste a test OpenAI or Gemini key and tap **Save** — confirm the text box clears immediately and only a masked preview (e.g., `sk-p••••1234`) is shown. Tap the red trash icon and confirm **Remove** to permanently delete any test key or URL.
6. **Verify Public User Safety:** If you sign up a brand-new test account (not Eduardo or Monica), confirm **Settings → AI Keys & Access** shows **`Standard Account · Free On-Device AI & BYOK`**, core budgeting/transactions/analytics work 100% free, and AI Chat asks for their own key/URL or free On-Device Phone AI instead of using your server keys.


---

## 2026-12-09 — Phase 14, Milestone 14.1: Docs Cleanup, Legacy Archival & AI Guide Consolidation

### What Was Changed
- **Deleted Obsolete / Foreign Docs:** Removed `DOCS/JWT_MASTER_GUIDE.md` (foreign RSA microservice doc) and `DOCS/.DS_Store`.
- **Archived Legacy Blueprints:** Moved `DOCS/example-prd.md` → `DOCS/archive/example-prd.md` and `DOCS/keep_alive.md` → `DOCS/archive/keep_alive.md` (superseded by live `DOCS/CRON_KEEP_ALIVE_SETUP.md`), adding historical archive banners.
- **Consolidated AI Architecture Guide:** Merged `DOCS/AI-overview-logic.md` into `DOCS/AI_ARCHITECTURE_GUIDE.md` (bringing every file path under `src/ai/`, ReAct turn loop, Draft Interception, 4-provider Local-First routing, Tier-1 On-Device LiteRT-LM + Pixel 11 Gemini Nano 4 TPU, Multimodal Receipt Vision, and `super_admin` / AES-256-GCM BYOK governance to 100% parity with shipped Phase 13.5 code), then deleted `DOCS/AI-overview-logic.md`.
- **Broken Link Cleanup:** Updated stale references in `DOCS/CRON_KEEP_ALIVE_SETUP.md` and `DOCS/Rules.md`.

### Tests & Verification Results
- Verified `0` stale links across active docs/READMEs and `0` retired `gpt-4o` references in `DOCS/AI_ARCHITECTURE_GUIDE.md`.
- `npm run lint` (`0` errors, `0` warnings), `npm run build` (`0` errors), `npm test && TZ=Europe/London npm test` (**44/44 suites, 327/327 tests passed**).

### How to Test the Changes on the Frontend as a Software User and Human
1. Because Milestone 14.1 is a documentation cleanup and consolidation pass with zero runtime source code changes, open Cadence on your phone or Android emulator and confirm **Dashboard**, **AI Assistant**, **Money Hub**, **Transactions**, **Analytics**, and **Settings** continue loading and responding normally without any regressions.
2. Open `finance-app-backend/DOCS/AI_ARCHITECTURE_GUIDE.md` in your editor to verify it now serves as the single up-to-date reference for Cadence's 4-provider AI routing, Draft Interception, Receipt Scanner, and BYOK security model.


---

## 2026-12-09 — Phase 14, Milestones 14.2 & 14.3: Core Docs Parity Sync, Dead-Code Cleanup & Release `v1.1.0` Verification

### What Was Changed
- **Milestone 14.2 — Documentation Sync:**
  - Rewrote `DOCS/DATABASE_SCHEMA_GUIDE.md` to accurately document all 29 PostgreSQL tables, 37 Supabase migrations, integer-pence (`*_minor`) sync triggers, atomic `replace_transaction_allocations` RPC, `profiles.role` anti-escalation trigger, and owner-only `user_ai_credentials` RLS.
  - Rewrote `DOCS/backend_architecture.md` to mirror all 25 controllers, 23 domain services, 18 repositories, 12 pure deterministic `src/utils/` engines, and `src/ai/` vertical slice.
  - Updated `DOCS/Rules.md` to reflect zero local storage for user preferences, `super_admin` / BYOK key secrecy, and current test/evidence paths.
- **Milestone 14.3 — Dead-Code Cleanup & Full Verification:**
  - Deleted verified unused template file `src/exceptions/user/user.exception.ts` (zero references across source or tests).
  - Updated `DOCS/ED-docs/cadence-prd/tests/README.md` to final `v1.1.0` release index.

### Tests & Verification Results
- `npm run lint`: **`0` errors, `0` warnings**
- `npm run build` (`nest build`): **`0` errors**
- `npm test && TZ=Europe/London npm test`: **`44/44` suites, `327/327` tests passed** (including all Section 19 exact-penny acceptance suites: `safe-to-spend-acceptance.spec.ts`, `forecast.service.spec.ts`, `temporary-budgets.service.spec.ts`).
- Live Supabase Cloud & RLS evidence matrix across Phases 0–13.5: **`213/213` live checks PASSED, `0` leftover QA rows**.

### How to Test the Changes on the Frontend as a Software User and Human
1. In your **Render** dashboard for `finance-app-backend`, verify `AI_CREDENTIALS_ENCRYPTION_KEY` is added to Environment Variables (using the 64-hex value from your local `.env`), and wait for `main` auto-deploy to finish (`GET https://your-backend.onrender.com/health` → `200 OK`).
2. Install the new **`Cadence v1.1.0`** preview APK on your Pixel 11 and Monica's Pixel 9a (or load the updated `preview` bundle in Expo Go).
3. Open **Settings** and scroll to the footer: confirm it reads **`Cadence v1.1.0`**, confirm **`Super Admin · Managed AI Included`** appears under **AI Keys & Access**, and verify **Dashboard**, **AI Assistant**, **Money Hub**, **Transactions**, and **Analytics** all load live GBP data smoothly.


---

## 2026-12-09 — Production Security Hardening & Public Portfolio Readiness

### What Was Changed
- **HTTP Security & Rate Limiting:** Installed `helmet` and `@nestjs/throttler`, enabled `helmet()` + mobile-first CORS (always allowing native mobile/health requests without an `Origin` header while blocking unauthorized browser origins) + global `AllExceptionsFilter` (`src/common/all-exceptions.filter.ts`) sanitizing unexpected `500` responses.
- **Brute-Force & AI Cost Protection:** Registered global `ThrottlerGuard` (`100 req/min`), applied strict per-route limits on `/auth/login` (`10/min`), `/auth/signup` (`5/min`), `/auth/refresh` (`20/min`), and `/ai/chat`, `/ai/receipt/scan`, `/ai/confirm-action` (`20/min`), and marked `/health` + `/health/db` with `@SkipThrottle()`.
- **Fail-Closed RLS & Signup Lock:** Added `ALLOW_PUBLIC_SIGNUP=false` lock in `AuthService.signUp()` (403 Forbidden), added `assertSafeRlsSupabaseConfig` in `SupabaseService` rejecting `sb_secret_*` keys and `service_role` JWTs, deleted legacy `POST /db/query` (`DatabaseController`, `DatabaseMapper`, `database.dto.ts`), pinned `@supabase/supabase-js` to `^2.108.1`, and added `SECURITY.md` + `test/unit/security-hardening.spec.ts`.
- **Public Portfolio Privacy Scrub:** Replaced personal emails, live Supabase/Render identifiers, real LAN IPs, and weak local seed passwords across tracked docs, scripts, seeds, and test fixtures with clean anonymized placeholders (reading optional `VERIFY_PRIMARY_EMAIL`/`VERIFY_PARTNER_EMAIL` from local `.env`).

### Tests & Verification Results
- `npm run lint`: **`0` errors, `0` warnings** · `npm run build`: **`0` errors**
- `npm test && TZ=Europe/London npm test`: **`45/45` suites, `331/331` tests passed**
- Live HTTP security check (`PORT=3979`): `GET /health` `200` (`x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`), `POST /db/query` `404`, `ALLOW_PUBLIC_SIGNUP=false` `POST /auth/signup` `403`, unauthorized browser `Origin` blocked (`access-control-allow-origin: null`).
- Tracked-file privacy regex scan: **`0` personal email/live-infra matches**.

### How to Test the Changes on the Frontend as a Software User and Human
1. Push `develop` and `main` so Render redeploys the hardened API (verify `AI_CREDENTIALS_ENCRYPTION_KEY` is set in Render; optionally set `ALLOW_PUBLIC_SIGNUP=false` if locking your personal server).
2. Open Cadence on your Android phone (installed `v1.1.0` APK or Expo Go), sign in normally, verify **Dashboard**, **AI Assistant**, **Money Hub**, **Transactions**, and **Analytics** all load smoothly (confirming mobile-first CORS and global rate limits never block normal phone usage).
3. Open **Settings → Security** and confirm **Change Password** continues working through `POST /auth/update-password`.


---

## 2026-12-10 — Milestone 15.1: Mac Local Ollama Default Model Alignment (`gemma4:latest`)

### What Was Changed
- **Backend Ollama Default & Catalog (`src/ai/core/models.ts`):**
  - Updated `AI_MODELS.ollama.defaultModel` from `'gemma4:e4b'` to `'gemma4:latest'` and expanded `fallbackPair` to `['gemma4:latest', 'gemma4:12b', 'gemma4:e4b', 'gemma4:e2b']`.
  - Added `ollama-gemma4-latest` (`Ollama Gemma 4`, `model: 'gemma4:latest'`, `isDefault: true`) first in the Ollama catalog section and shifted `ollama-gemma4-e4b` to a non-default edge option (`Local Edge 4B`).
  - Updated `resolveOllamaFallbackModels()` so default/`gemma4:latest`/`gemma4` requests resolve cleanly across installed Gemma 4 variants while preserving backwards-compatible mutual `gemma4:e4b <-> gemma4:e2b` fallback.
- **Environment Config (`.env.example` & local `.env`):** Updated `OLLAMA_MODEL=gemma4:latest`.
- **Unit & Live Verification (`test/unit/ai-routing-fallback.spec.ts`, `DOCS/ED-docs/cadence-prd/tests/milestone-15-1/`):** Added regression assertions and repeatable live verification evidence proving `GET /ai/models` and `POST /ai/chat` default cleanly to `gemma4:latest`.

### Tests & Verification Results
- `npm run lint`: **`0` errors, `0` warnings** · `npm run build`: **`0` errors**
- `npm test && TZ=Europe/London npm test`: **`45/45` suites, `331/331` tests passed**
- Live Verification (`PORT=3979` + live Mac Ollama + isolated QA user): `GET /health` `200`, unauth `/ai/models` & `/ai/chat` `401`, `GET /ai/models` `200` (`defaultModel: "gemma4:latest"`, `reachable: true`, `4` installed models), live `POST /ai/chat` (`provider: "ollama"`) `201` (`modelUsed: "gemma4:latest"` in `13.0s`), uninstalled model `503`, **`qaProfilesLeft: 0`**.
- Evidence committed under [`DOCS/ED-docs/cadence-prd/tests/milestone-15-1/`](./ED-docs/cadence-prd/tests/milestone-15-1/milestone-15-1-evidence.md).

### How to Test the Changes on the Frontend as a Software User and Human
1. Restart your local backend (`npm run build && node dist/main.js`) or deploy `develop` when ready, and make sure Ollama is running on your Mac (`ollama list` showing `gemma4:latest`).
2. Open **Cadence → Settings → AI Provider Priority** and tap **Mac (Local Ollama) → Preferred model**: verify it displays **`Default (gemma4:latest)`**, **`Online (4)`**, the **`Gemma 4 (Latest)`** chip, and custom placeholder **`e.g. gemma4:latest`**.
3. Open **AI Assistant**, select the **`Ollama Gemma 4`** chip (green dot) in the model selector bar, type a message (confirming the input box and Send button sit clearly above your Android keyboard), and send it — confirm `gemma4:latest` responds cleanly even when generation takes longer than `15` seconds.
