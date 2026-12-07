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
*   **`src/ai/controllers/ai-chat.controller.ts`**: Handles conversational AI, draft confirmation, and live model discovery routes (`GET /ai/models`, `POST /ai/chat`, `POST /ai/confirm-action`).
*   **`src/ai/models/ai-chat.dto.ts`**: Runtime-validated `class-validator` DTOs (`AiChatRequestDto` with configurable `providerOrder`, `ChatMessageDto`, `ConfirmActionDraftDto`, plus `AiModelsDiscoveryResponseDto`).
*   **`src/ai/mappers/ai-chat.mapper.ts`**: Pure `AiChatMapper` (`toSystemContext` with exact `[UUID: "..."]` on every entity and strict Facts vs Projections separation, `toChatResponse`, `toModelsDiscoveryResponse`).
*   **`src/ai/services/`**: `ai.service.ts` (configurable provider priority order — `OpenAI → Gemini → Local Ollama` default, switchable per request or via `AI_PROVIDER_ORDER`), `ai-chat.service.ts` (ReAct loop, 100% Universal Draft Interception & anti-ghost-confirm guard), **`ai-tool-executor.service.ts`** (100% service-backed read + simulation + 51 write/action tools wired to all 19 real NestJS domain Services — zero raw Supabase queries), `action-router.service.ts`, `tool-registry.service.ts`.
*   **`src/ai/providers/`**: `gemini-provider.service.ts` (`gemini-3.8-flash`), `openai-provider.service.ts` (`gpt-5.4-mini`), `ollama-provider.service.ts` (`1.5s` multi-host probe `OLLAMA_MAC_MINI_URL → OLLAMA_MBP_URL → OLLAMA_URL` with mutual `gemma4:e4b ⇄ gemma4:e2b` fallback).
*   **`src/ai/repositories/ai-chat.repository.ts`**: Lightweight auth helper only (`getUser()`) — zero direct Supabase table queries.
*   **`src/ai/core/`**: `actions.ts`, `draft-builder.ts` (universal `AiActionDraft` envelope, destructive risk tagging, contextual `nextSteps`, anti-ghost-confirm cleaner), `models.ts` (active Section 4.2 catalog, priority presets, `normalizeProviderOrder`, `resolveOllamaFallbackModels`), `prompts.ts` (GBP `£`, `view: "personal"` default, calm zero-emoji copy), `types.ts`.
*   **`src/ai/module/`**: `ai.module.ts`, `ai-chat.module.ts`.

#### 📁 `src/controllers/<domain>/` (The HTTP Gateway)
One domain subfolder per controller (23 domains):
*   `account-types/`, `accounts/`, `alerts/`, `analytics/`, `auth/`, `budgets/`, `calendar/`, `categories/`, `dashboard/`, `database/`, `debts/`, `expense-natures/`, `forecast/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `temporary-budgets/`, `transactions/`, `user/`.

#### 📁 `src/services/<domain>/` (The Business Brain)
One domain subfolder per service (23 domains — including `dashboard/` and `dashboard-summary/`):
*   `account-types/`, `accounts/`, `alerts/`, `analytics/`, `auth/`, `budgets/`, `calendar/`, `categories/`, `dashboard/`, `dashboard-summary/`, `debts/`, `expense-natures/`, `forecast/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `temporary-budgets/`, `transactions/`, `user/`.

#### 📁 `src/repositories/<domain>/` (The Persistence Layer)
The *only* place allowed to talk to Supabase (18 domain subfolders):
*   `account-types/`, `accounts/`, `alerts/`, `budgets/`, `calendar/`, `categories/`, `debts/`, `expense-natures/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `temporary-budgets/`, `transactions/`, `user/`.
*   They use a **request-scoped Supabase client** to automatically inherit the user's JWT (with `health` and `household` using stateless server clients where authorized).

#### 📁 `src/module/<domain>/` (The Dependency Injector)
One domain subfolder per NestJS module (22 domains, including `supabase/`):
*   `account-types/`, `accounts/`, `alerts/`, `analytics/`, `budgets/`, `calendar/`, `categories/`, `dashboard/`, `debts/`, `expense-natures/`, `forecast/`, `health/`, `household/`, `imports/`, `income-sources/`, `savings/`, `scenarios/`, `settlements/`, `supabase/`, `temporary-budgets/`, `transactions/`, `user/`.

#### 📁 `src/utils/<domain>/` (Pure Deterministic Engines & Helpers)
Domain-grouped pure utilities (12 domain subfolders):
*   `accounts/`, `alerts/`, `analytics/`, `budgets/`, `calendar/`, `common/`, `dashboard/`, `debts/`, `forecast/`, `savings/`, `statement-parsers/`, `transactions/`.

#### 📁 `src/auth/`, `src/db/`, `src/middleware/`
*   **`src/auth/`**: `auth.guard.ts`, `auth.module.ts` — validates Bearer JWTs via Supabase (`SUPABASE_PUBLISHABLE_KEY` fallback to `SUPABASE_SECRET_KEY`/`SUPABASE_KEY`).
*   **`src/db/`**: `supabase.connection.ts`, `supabase.service.ts` — stateless request-scoped RLS and server Supabase clients.
*   **`src/middleware/`**: `request-logger.middleware.ts` — structured request/response logging with secret & raw-statement redaction.

#### 📁 `src/models/`, `src/mappers/<domain>/` & `src/exceptions/<domain>/`
*   **`src/models/*.dto.ts` (+ `src/ai/models/ai-chat.dto.ts`)**: 100% coverage across all 24 backend domains with runtime-validated `class-validator` / `class-transformer` DTOs wired through global `ValidationPipe({ whitelist: true, transform: true })`.
*   **`src/mappers/<domain>/<domain>.mapper.ts` (+ `src/ai/mappers/ai-chat.mapper.ts`)**: Pure response & persistence mappers across all 24 domains that whitelist DB columns, block mass assignment, and isolate DB↔API shaping cleanly from services.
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
*   **`20261207134500_financial_alerts_and_preferences.sql`**: Adds `public.alert_preferences` and `public.financial_alerts` (`UNIQUE (user_id, dedupe_key)`) with strict owner-only RLS policies powering `AlertsModule` (`GET/PUT /alerts/preferences`, `GET /alerts`, `POST /alerts/:id/dismiss`).
*   **`20261207163000_user_ai_and_ui_preferences.sql`**: Adds `show_ai_insights`, `ai_provider_order` (`TEXT[]`), `selected_ai_model_id`, and `theme_mode` with strict `CHECK` constraints to `public.profiles` (governed by owner-only `UPDATE` RLS), making Supabase the single source of truth for all user AI and UI preferences (zero local storage for app settings).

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
*Last Updated: 2026-12-07 (Supabase-Backed User AI & UI Preferences in `public.profiles`, Server-Side AI Priority Fallback & Zero Local Storage for App Settings)*
