<h1 align="center">Cadence — Financial Engine &amp; REST API</h1>

<p align="center">
  <strong>Deterministic personal &amp; couples financial backend built with NestJS 11, TypeScript, and Supabase PostgreSQL 17 with strict Row-Level Security.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/NestJS-11-E0234E?style=flat-square&logo=nestjs&logoColor=white" alt="NestJS 11" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" />
  <img src="https://img.shields.io/badge/PostgreSQL-17_RLS-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 17 RLS" />
  <img src="https://img.shields.io/badge/Supabase-Auth_%26_DB-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Jest-Unit_%26_TDD_Verified-C21325?style=flat-square&logo=jest&logoColor=white" alt="Jest" />
  <img src="https://img.shields.io/badge/Accounting-Integer_Pence-10B981?style=flat-square" alt="Integer Pence Accounting" />
</p>

---

## Overview

This repository houses the **NestJS 11 API and deterministic financial calculation engine** powering the **Cadence** mobile application ([finance-app](../finance-app)).

Rather than relying on floating-point approximations or ad-hoc client math, all core money logic—Safe-to-Spend liquidity, UK payday cycle shifting, couple ledger settlements, joint account top-up math, and non-destructive temporary budgets—is implemented in pure, timezone-safe TypeScript calculation utilities backed by **PostgreSQL 17 Row-Level Security (RLS)** and atomic SQL RPCs.

---

## Architecture

```mermaid
flowchart TD
    Client["Mobile Client (Expo React Native)"]
    Guard["AuthGuard (Supabase JWT / JWKS Verification)"]
    Ctrl["Domain Controllers (HTTP Layer)"]
    Svc["Domain Services (Orchestration & Validation)"]
    Util["Pure Financial Engines (Integer Pence, UTC Safe)"]
    Repo["Repositories (Request-Scoped Supabase Client)"]
    DB["PostgreSQL 17 (RLS Policies, Triggers, Atomic RPCs)"]
    AI["Multi-Tier AI Provider (Local Ollama / Gemini / OpenAI)"]

    Client -->|"Bearer JWT"| Guard
    Guard --> Ctrl
    Ctrl --> Svc
    Svc --> Util
    Svc --> Repo
    Repo -->|"Caller JWT Context"| DB
    Svc -->|"Redacted Financial Summary"| AI
```

### Layering Discipline
- **Controllers (`src/controllers/`):** Thin HTTP boundary guarded by `@UseGuards(AuthGuard)`. Never query the database directly.
- **Services (`src/services/`):** Domain orchestration, validation, and cross-module composition.
- **Pure Financial Engines (`src/utils/`):** Side-effect-free calculation utilities tested with exact-penny TDD fixtures (`safe-to-spend.util.ts`, `payday-cycle.util.ts`, `account-eligibility.util.ts`, `temporary-budget.util.ts`, `money.util.ts`).
- **Repositories (`src/repositories/`):** Exclusive persistence boundary using request-scoped Supabase clients so PostgreSQL RLS policies enforce ownership and shared household rules on every query.

---

## Key Engineering Highlights

### 1. Integer-Pence Accounting (`bigint`)
All monetary math executes in integer minor units (pence) with deterministic penny-remainder splitting (`allocateTransactionShares`), eliminating JavaScript IEEE-754 floating-point drift across balances, budgets, splits, and settlements.

### 2. Database-Enforced Row-Level Security (PostgreSQL 17)
- Every table is protected by PostgreSQL RLS policies anchored to `auth.uid()` and household membership helper functions (`get_household_member_ids`, `can_access_account`).
- **Strict Partner Privacy:** Personal accounts (`is_joint = false`), personal income sources (`is_household_visible = false`), personal budgets (`is_shared = false`), and private temporary plans remain strictly invisible to a linked household partner at the database layer.
- **Atomic Ledger Integrity:** PostgreSQL triggers (`update_account_balance`) atomically maintain account balances across posted expenses, income, refunds, and internal transfers, while atomic RPCs (`create_transaction_with_allocations`) guarantee all-or-nothing split inserts.

### 3. Safe-to-Spend v2 Cashflow Engine
Computes five distinct liquidity metrics with an auditable line-item breakdown:
- `availableCashToday` — spendable liquid accounts only (automatically excluding savings, emergency funds, investments, and credit cards) minus pending outflows
- `committedBeforePayday` — unpaid recurring obligations due before the next payday (deduplicated against already-paid linked transactions)
- `safeToSpendToday` — `availableCashToday - committedBeforePayday - minimumSafeBuffer`
- `projectedBeforePayday` and `projectedAfterPayday` — forward balance projections factoring expected upcoming income

### 4. UK Payday Cycle & Bank Holiday Engine
Algorithmically computes England & Wales UK Bank Holidays for any Gregorian year (Good Friday, Easter Monday, Early May, Spring, Summer, Christmas, Boxing Day, New Year's Day, plus weekend substitute rules) to shift weekend/holiday paydays cleanly (`previous_working_day` / `next_working_day`) in UTC with zero server-timezone drift.

### 5. Couples Ledger & Non-Destructive Planning
- **Responsibility Semantics:** Separates `agreed_responsibility` bills (tracked as household cost without generating debt) from `reimbursable_split` expenses (which accrue deterministic Couple Ledger debt cleared via `POST /settlements`).
- **Transfer & Refund Exclusion:** Internal bank transfers and settlements never inflate income, expenses, or analytics totals.
- **Temporary Holiday & Event Budgets:** Dedicated `temporary_budget_plans` evaluate holiday affordability from real disposable headroom without ever mutating standard monthly budgets.

---

## API Surface Summary

| Domain | Base Route | Capabilities |
|---|---|---|
| Auth | `/auth` | Login, signup, token refresh, password updates |
| User & Profile | `/user` | Profile preferences, payday day, buffer, weekend adjustment, cycle mode |
| Accounts | `/accounts`, `/account-types` | Spending/savings/emergency/credit accounts, Safe-to-Spend eligibility, joint 50/50 flags |
| Transactions | `/transactions` | Expenses, income, refunds, internal transfers, split allocations, recurring bills |
| Dashboard | `/dashboard` | Personal & Household Safe-to-Spend v2 summary (`?view=&cycle=`), breakdown, cashflow status |
| Analytics | `/analytics` | Category breakdown, monthly trends, transfer/settlement-excluded reporting |
| Budgets | `/budgets` | Personal & shared monthly category budgets (`fixed` vs `variable`) |
| Temporary Budgets | `/temporary-budgets` | Isolated holiday/event budget plans + live affordability engine |
| Household & Settlements | `/household`, `/settlements` | Partner invite/link, Couple Ledger debt clearing with optional bank transfer, joint top-up calculator |
| Income Sources | `/income-sources` | Multi-source salaries with partner privacy RLS and payday cycle preview |
| Savings | `/savings` | Savings goals and contributions |
| AI Copilot | `/ai-chat` | Multi-tier natural-language assistant (Local Ollama → Gemini → OpenAI fallback) |
| Health | `/health` | Lightweight uptime & keep-alive endpoint (`GET` / `HEAD`) |

---

## Project Structure

```text
finance-app-backend/
├── src/
│   ├── auth/                 # AuthGuard, JWT/JWKS verification, request user context
│   ├── common/               # Pino request logger with PII/header redaction
│   ├── controllers/          # 18 REST controllers
│   ├── module/               # NestJS feature modules + Supabase DI provider
│   ├── repositories/         # Request-scoped Supabase PostgreSQL repositories
│   ├── services/             # Business orchestration & multi-tier AI service
│   └── utils/                # Pure integer-pence & UTC financial engines
├── supabase/
│   ├── config.toml           # Local Supabase CLI configuration
│   └── migrations/           # 27 forward-only, non-destructive SQL migrations
├── test/
│   └── unit/                 # 21 Jest unit & acceptance TDD suites
├── .env.example              # Server environment template (placeholders only)
└── package.json
```

---

## Getting Started

### Prerequisites

- **Node.js 22+** (or 24 LTS) and `npm`
- **Supabase** project (Cloud or local Supabase CLI with Docker)

### 1. Install Dependencies

```bash
npm ci
```

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | HTTP listen port (default: `3000`) |
| `FRONTEND_URL` | Yes | Allowed CORS origin for web clients |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Used for request-scoped RLS queries |
| `SUPABASE_SECRET_KEY` | Yes | Server-only key for controlled administrative tasks |
| `SUPABASE_JWKS_URL` | Yes | Asymmetric JWT verification endpoint |
| `HEALTH_DB_PING_INTERVAL_MS` | No | Minimum interval between keep-alive DB pings on `GET /health` |
| `OLLAMA_URL` / `OLLAMA_MODEL` | No | Local Ollama endpoint & model for offline AI inference |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | No | Optional cloud AI provider |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | No | Optional cloud AI fallback provider |

### 3. Apply Database Migrations

Apply the SQL migrations in [`supabase/migrations/`](./supabase/migrations/) to your Supabase PostgreSQL instance in chronological order (via Supabase CLI `supabase db push` or the Supabase SQL Editor).

### 4. Start the Server

```bash
# Development (watch mode)
npm run start:dev

# Production build & run
npm run build
npm run start:prod
```

---

## Testing & Verification

Every financial engine is verified across both default system timezone and UK `Europe/London` (GMT/BST) timezone to guarantee zero daylight-saving drift:

```bash
npm test                     # Run all 21 Jest unit & acceptance suites
TZ=Europe/London npm test    # Verify UK GMT/BST timezone invariance
npm run lint                 # ESLint with strict TypeScript checks
npm run build                # NestJS production compilation
```

---

## Production Notes

- **Stateless Deployment:** Designed for container/PaaS platforms (e.g., Render, Fly.io, Railway) listening on `0.0.0.0:$PORT`.
- **Keep-Alive Health Check:** Exposes lightweight `GET /health` and `HEAD /health` endpoints with throttled database keep-alive pings to prevent free-tier cold pauses without hammering PostgreSQL.
- **Log Hygiene:** Request middleware uses `pino` with automatic redaction of `Authorization` headers, cookies, tokens, and password fields.
