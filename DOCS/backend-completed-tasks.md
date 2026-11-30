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
