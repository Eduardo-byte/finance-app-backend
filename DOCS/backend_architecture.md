# Cadence — Backend Architecture Guide (`finance-app-backend`)

> **Stack:** NestJS 11 · TypeScript 5.7 · Supabase PostgreSQL 17 (`@supabase/supabase-js` user-JWT RLS clients) · `class-validator` / `class-transformer` · Jest (`44` suites, `327` tests in UTC & `TZ=Europe/London`).

---

## 1. Layered Vertical-Slice Architecture

Every backend domain follows strict separation of concerns (`Controller ──► Service ──► Repository`), with pure deterministic math isolated inside `src/utils/` and all conversational/vision/BYOK AI isolated under `src/ai/`:

1. **Controllers (`src/controllers/<domain>/`, `src/ai/controllers/`):** HTTP routes guarded by `AuthGuard` (Supabase JWT validation) and global `ValidationPipe({ whitelist: true, transform: true })`. Zero business logic, zero direct Supabase calls.
2. **Services (`src/services/<domain>/`, `src/ai/services/`):** Business rules, orchestration, integer-pence accounting, and pure utility calls.
3. **Repositories (`src/repositories/<domain>/`, `src/ai/repositories/`):** The *only* layer calling `SupabaseService.getClient()`, which attaches the caller's Bearer JWT on every request so PostgreSQL RLS enforces Personal vs Household isolation natively.
4. **Mappers & DTOs (`src/mappers/<domain>/`, `src/models/<domain>.dto.ts`):** Pure `snake_case ↔ camelCase` mapping and runtime `class-validator` DTO validation.
5. **Pure Utilities (`src/utils/<domain>/`):** Deterministic integer-pence math, UK BST/GMT `Date.UTC` payday cycle calculations, debt amortization, 24-month cashflow forecasting, What-If delta simulation, and dynamic UK bank statement parsers (`HSBC`, `Chase`, `Revolut`, generic CSV/PDF).

---

## 2. Complete Folder & Module Registry

### Application Bootstrap (`src/`)
- **`src/main.ts`:** NestJS bootstrap with `15mb` JSON/urlencoded body limit (statement PDF/CSV & receipt images), global `ValidationPipe({ whitelist: true, transform: true })`, CORS locked to `FRONTEND_URL`, bound to `0.0.0.0:${PORT ?? 3000}`.
- **`src/app.module.ts`:** Wires all domain modules, `AiModule`, `AiChatModule`, and `RequestLoggerMiddleware` (excluding `/health` & `/health/db` to prevent keep-alive log spam).
- **`src/auth/auth.guard.ts`:** Verifies Supabase Bearer JWTs and attaches `req.user` & `req.token`.
- **`src/db/supabase.service.ts`:** Request-scoped user-JWT Supabase client factory ensuring zero RLS bypasses.

### Domain Slices (`23` Domain Controllers + `2` AI Controllers = `25` Controllers)
| Layer | Folder Path | Registered Domains |
| :--- | :--- | :--- |
| **Controllers** | `src/controllers/<domain>/` | `account-types`, `accounts`, `alerts`, `analytics`, `auth`, `budgets`, `calendar`, `categories`, `dashboard`, `database`, `debts`, `expense-natures`, `forecast`, `health`, `household`, `imports`, `income-sources`, `savings`, `scenarios`, `settlements`, `temporary-budgets`, `transactions`, `user` |
| **Services** | `src/services/<domain>/` | All 23 domains above (including both `dashboard/` and `dashboard-summary/`) |
| **Repositories** | `src/repositories/<domain>/` | `account-types`, `accounts`, `alerts`, `budgets`, `calendar`, `categories`, `debts`, `expense-natures`, `health`, `household`, `imports`, `income-sources`, `savings`, `scenarios`, `settlements`, `temporary-budgets`, `transactions`, `user` |
| **Modules** | `src/module/<domain>/` | All domain modules + `supabase/` |
| **Pure Utilities** | `src/utils/<domain>/` | `accounts`, `alerts`, `analytics`, `budgets`, `calendar`, `common`, `dashboard`, `debts`, `forecast`, `savings`, `statement-parsers`, `transactions` |

### Dedicated AI Slice (`src/ai/`)
See [`DOCS/AI_ARCHITECTURE_GUIDE.md`](./AI_ARCHITECTURE_GUIDE.md) for the complete deep-dive:
- **`src/ai/controllers/ai-chat.controller.ts`:** `GET /ai/models`, `POST /ai/chat`, `POST /ai/local/context`, `POST /ai/local/interpret`, `POST /ai/receipt/scan`, `POST /ai/confirm-action`.
- **`src/ai/controllers/ai-credentials.controller.ts`:** `GET /ai/credentials`, `PUT /ai/credentials`, `POST /ai/credentials/test`, `DELETE /ai/credentials/:provider`.
- **`src/ai/services/`:** `ai.service.ts`, `ai-chat.service.ts`, `ai-credentials.service.ts`, `ai-tool-executor.service.ts` (1:1 parity with real NestJS Services), `action-router.service.ts`, `tool-registry.service.ts`.
- **`src/ai/providers/`:** `openai-provider.service.ts` (`gpt-5.4-mini`), `gemini-provider.service.ts` (`gemini-3.8-flash`), `ollama-provider.service.ts` (`gemma4:e4b` ↔ `gemma4:e2b`, `1.5s` LAN probe, `120s` timeout) — all supporting per-request BYOK overrides and strict `allowServerDefault` isolation for non-`super_admin` users.
- **`src/ai/core/`:** `models.ts`, `prompts.ts`, `actions.ts`, `draft-builder.ts`, `types.ts`, `credentials-crypto.ts` (AES-256-GCM), `ollama-url-guard.ts` (SSRF protection + DNS check).

---

## 3. Financial Math & Determinism Guarantees

- **Zero Floating-Point Drift:** Penny arithmetic uses integer minor units (`bigint` / integer pence) across Safe-to-Spend, partner splits (deterministic odd-penny assignment), refund netting, debt amortization, 0% promo payoff schedules, 24-month projections, and What-If deltas.
- **No Double-Counting:** Safe-to-Spend deducts only *remaining* unspent category budgets (`max(0, limit - spent)`), protects non-spendable accounts (`savings`, `emergency_fund`, `credit_card`, `investment`), excludes internal `transfer` rows from income/spend, and nets `refund` rows against spend and Couple Ledger debt.
- **Agreed Responsibility vs. Reimbursable Split:** Only `responsibility_type = 'reimbursable_split'` accrues partner debt; `agreed_responsibility` household bills accrue `£0.00` partner debt.
- **UK Payday & Calendar Integrity:** All date bounds compute via `Date.UTC` (`src/utils/common/payday-cycle.util.ts`) so UK BST/GMT transitions never shift dates by a day; `payday_day = 31` clamps cleanly to Feb 28/29 with optional weekend/UK bank-holiday adjustment.

---

## 4. Verification & Proof-of-Work Gates

Before any PR into `develop` or release merge into `main`:
1. `npm run lint` (`0` errors, `0` warnings)
2. `npm run build` (`nest build`, `0` errors)
3. `npm test && TZ=Europe/London npm test` (`44/44` suites, `327/327` tests, including Section 19 exact-penny acceptance fixtures)
4. Live Supabase Cloud HTTP + RLS + zero-leftover verification runners under [`DOCS/ED-docs/cadence-prd/tests/README.md`](./ED-docs/cadence-prd/tests/README.md) (`213/213` checks passing).
