# 🏰 Premium Finance App - Backend Architecture Bible

This document is the absolute master reference for the **finance-app-backend** repository. It explains every directory, subfolder, and file, detailing the "Why" and "How" of the system's construction.

---

## 🧭 1. Architectural Philosophy: The Layered Pattern

We use a strict **Controller ──► Service ──► Repository** pattern. 

### Why this pattern?
*   **Separation of Concerns**: Each layer has exactly one responsibility. Controllers handle the "Web", Services handle "Logic", and Repositories handle "Data".
*   **Security**: By keeping database access strictly in Repositories, we can enforce **Row-Level Security (RLS)** centrally.
*   **Testability**: We can test business logic in Services without needing a live database.

---

## 📂 2. Full Folder & File Registry

> **Folder Convention (Option A + Dedicated `src/ai/`):**
> Every non-AI domain lives in its own named subfolder inside each layer (`controllers/<domain>/`, `services/<domain>/`, `repositories/<domain>/`, `module/<domain>/`, `utils/<domain>/`), matching the `ed-project-backend` layout. All AI orchestration, providers, prompts, actions, tools, controller, repository, and modules live isolated inside the dedicated **`src/ai/`** main folder.

### 📁 `src/` (The Core Source)
This is where the entire application logic lives.

*   **`main.ts`**: The application's heart. It bootstraps the NestJS app, configures global `ValidationPipe({ whitelist: true, transform: true })`, CORS + `15mb` JSON payload support for statement uploads, and binds on `0.0.0.0` (using `process.env.PORT ?? 3000`) for both local and cloud (Render) deployments.
*   **`app.module.ts`**: The root configuration. It imports and coordinates every domain module and `src/ai/module/` in the system.

#### 📁 `src/ai/` (Dedicated AI Main Folder)
All conversational AI, multi-provider orchestration, action routing, tool registry, DTOs, mappers, and AI chat persistence live here:
*   **`src/ai/controllers/ai-chat.controller.ts`**: Handles conversational AI and draft confirmation routes (`POST /ai/chat`, `POST /ai/confirm-action`).
*   **`src/ai/models/ai-chat.dto.ts`**: Runtime-validated `class-validator` DTOs (`AiChatRequestDto`, `ChatMessageDto`, `ConfirmActionDraftDto`).
*   **`src/ai/mappers/ai-chat.mapper.ts`**: Pure `AiChatMapper` (`toSystemContext`, `toChatResponse`).
*   **`src/ai/services/`**: `ai.service.ts`, `ai-chat.service.ts` (ReAct loop & Draft Interception), `action-router.service.ts`, `tool-registry.service.ts`.
*   **`src/ai/providers/`**: `gemini-provider.service.ts`, `openai-provider.service.ts`, `ollama-provider.service.ts`.
*   **`src/ai/repositories/ai-chat.repository.ts`**: Persists AI conversations and executes confirmed actions under RLS.
*   **`src/ai/core/`**: `actions.ts`, `models.ts`, `prompts.ts`, `types.ts`.
*   **`src/ai/module/`**: `ai.module.ts`, `ai-chat.module.ts`.

#### 📁 `src/controllers/<domain>/` (The HTTP Gateway)
One domain subfolder per controller (22 domains):
*   `account-types/`, `accounts/`, `analytics/`, `auth/`, `budgets/`, `calendar/`, `categories/`, `dashboard/`, `database/`, `debts/`, `expense-natures/`, `forecast/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `temporary-budgets/`, `transactions/`, `user/`.

#### 📁 `src/services/<domain>/` (The Business Brain)
One domain subfolder per service (22 domains — including `dashboard/` and `dashboard-summary/`):
*   `account-types/`, `accounts/`, `analytics/`, `auth/`, `budgets/`, `calendar/`, `categories/`, `dashboard/`, `dashboard-summary/`, `debts/`, `expense-natures/`, `forecast/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `temporary-budgets/`, `transactions/`, `user/`.

#### 📁 `src/repositories/<domain>/` (The Persistence Layer)
The *only* place allowed to talk to Supabase (17 domain subfolders):
*   `account-types/`, `accounts/`, `budgets/`, `calendar/`, `categories/`, `debts/`, `expense-natures/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `temporary-budgets/`, `transactions/`, `user/`.
*   They use a **request-scoped Supabase client** to automatically inherit the user's JWT (with `health` and `household` using stateless server clients where authorized).

#### 📁 `src/module/<domain>/` (The Dependency Injector)
One domain subfolder per NestJS module (21 domains, including `supabase/`):
*   `account-types/`, `accounts/`, `analytics/`, `budgets/`, `calendar/`, `categories/`, `dashboard/`, `debts/`, `expense-natures/`, `forecast/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `supabase/`, `temporary-budgets/`, `transactions/`, `user/`.

#### 📁 `src/utils/<domain>/` (Pure Deterministic Engines & Helpers)
Domain-grouped pure utilities (11 domain subfolders):
*   `accounts/`, `analytics/`, `budgets/`, `calendar/`, `common/`, `dashboard/`, `debts/`, `forecast/`, `savings/`, `statement-parsers/`, `transactions/`.

#### 📁 `src/auth/`, `src/db/`, `src/middleware/`
*   **`src/auth/`**: `auth.guard.ts`, `auth.module.ts` — validates Bearer JWTs via Supabase (`SUPABASE_PUBLISHABLE_KEY` fallback to `SUPABASE_SECRET_KEY`/`SUPABASE_KEY`).
*   **`src/db/`**: `supabase.connection.ts`, `supabase.service.ts` — stateless request-scoped RLS and server Supabase clients.
*   **`src/middleware/`**: `request-logger.middleware.ts` — structured request/response logging with secret & raw-statement redaction.

#### 📁 `src/models/`, `src/mappers/<domain>/` & `src/exceptions/<domain>/`
*   **`src/models/*.dto.ts` (+ `src/ai/models/ai-chat.dto.ts`)**: 100% coverage across all 23 backend domains with runtime-validated `class-validator` / `class-transformer` DTOs wired through global `ValidationPipe({ whitelist: true, transform: true })`.
*   **`src/mappers/<domain>/<domain>.mapper.ts` (+ `src/ai/mappers/ai-chat.mapper.ts`)**: Pure response & persistence mappers across all 23 domains that whitelist DB columns, block mass assignment, and isolate DB↔API shaping cleanly from services.
*   **`src/exceptions/user/user.exception.ts`**: Domain-specific exceptions.

#### 📁 `test/unit/` (The Quality Assurance)
Contains unit tests for the core services, ensuring that calculations and AI turn-loops never break during updates. Following the **Global Development Protocol**, test files are strictly kept outside of the `src/` directory.

---

### 📁 `supabase/migrations/` (The Database Blueprint)
This folder contains the "DNA" of your database. Each `.sql` file is a versioned step in your schema's evolution.
*   **`initial_schema.sql`**: Creates the base tables.
*   **`transaction_triggers.sql`**: Logic for automatic balance updates.
*   **`saving_goals.sql`**: Schema for savings pots.
*   **`fix_sync_transaction_hidden_and_scope.sql`**: The logic for your privacy shield.
*   **`20261130164739_couples_rls_and_household_signup_fixes.sql`**: Enforces the strict `scope = 'private'` RLS shield on `transactions` & `transaction_allocations`, enables partner split allocation writes via non-recursive `SECURITY DEFINER` helpers, fixes `account_types` partner `SELECT`, and auto-provisions personal households in `handle_new_user()`.
*   **`20261130171406_refund_trigger_and_atomic_allocations_rpc.sql`**: Credits account balances on `type = 'refund'`, enforces deferred allocation sum conservation on expenses and refunds, and adds the RLS-respecting `replace_transaction_allocations` RPC for atomic split updates.

---

### 📁 `test/scripts/` (The Maintenance Workshop)
A collection of standalone TypeScript scripts used to manually inspect the database, test specific AI behaviors, or run maintenance tasks without launching the full server.

---

## 🚀 3. Logic Flow Walkthrough
1.  **Request**: Frontend sends a JWT to a Controller.
2.  **Auth**: `AuthGuard` validates the JWT.
3.  **Client**: `SupabaseService` builds a private DB client for that user.
4.  **Service**: Controller calls a Service to run logic.
5.  **Data**: Service calls a Repository to fetch/save data.
6.  **RLS**: Supabase checks the JWT and restricts data access (Row-Level Security).
7.  **Response**: Data returns to the Frontend.

---
*Last Updated: 2026-12-07 (Option A layout + dedicated `src/ai/` + 100% `class-validator` DTOs & pure Mappers across all 23 backend domains)*
