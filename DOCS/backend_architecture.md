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

### 📁 `src/` (The Core Source)
This is where the entire application logic lives.

*   **`main.ts`**: The application's heart. It bootstraps the NestJS app, configures CORS, and binds on `0.0.0.0` (using `process.env.PORT ?? 3000`) for both local and cloud (Render) deployments.
*   **`app.module.ts`**: The root configuration. It imports and coordinates every other module in the system.

#### 📁 `src/controllers/` (The HTTP Gateway)
Handles incoming requests and outgoing responses.
*   **`accounts.controller.ts`**: Manages bank account endpoints.
*   **`ai-chat.controller.ts`**: Handles conversational AI and action confirmations.
*   **`analytics.controller.ts`**: Exposes spending stats and pie chart data.
*   **`auth.controller.ts`**: Handles login/signup and profile retrieval.
*   **`budgets.controller.ts`**: Manages category spending limits.
*   **`dashboard.controller.ts`**: Aggregates data for the Home screen (exposes legacy `/dashboard/stats` and premium `/dashboard/summary` routes).
*   **`health.controller.ts`**: Public keep-alive and readiness probes (`GET /health` with 6-hour throttled Supabase heartbeat and `GET /health/db` direct DB readiness check).
*   **`household.controller.ts`**: Authenticated household & partner management (`GET /household`, `POST /household/invite`, `POST /household/accept`, `POST /household/cancel`, `DELETE /household/unlink`).
*   **`transactions.controller.ts`**: Handles the main financial ledger.
*   **`savings.controller.ts`**: Manages savings goals and pots.

#### 📁 `src/services/` (The Business Brain)
Where the actual logic and calculation rules live.
*   **`ai-chat.service.ts`**: The most complex service. Manages the agentic **ReAct Loop** (Reasoning & Action) and **Draft Interception** logic.
*   **`dashboard-summary.service.ts`**: Computes the real-time deterministic "Safe to Spend" formula (utilizing profile settings and account filters) and maps out payday countdown and progress bar metrics.
*   **`dashboard.service.ts`**: Computes the legacy "Safe to Spend" formula and insights.
*   **`health.service.ts`**: Coordinates 6-hour throttled Supabase keep-alive pings (`HEALTH_DB_PING_INTERVAL_MS`), in-flight probe coalescing, and `503` readiness failures.
*   **`household.service.ts`**: Authorizes partner invites/acceptances/cancellations/unlinks and canonically synchronizes `profile_shares`, `households`, `household_members`, and joint `account_members`.
*   **`analytics.service.ts`**: Aggregates totals by category and nature.
*   **`ai/` (Subfolder)**: Contains the AI engine core (action router, prompts compiler, and providers for Gemini, OpenAI, and Ollama).

#### 📁 `src/repositories/` (The Persistence Layer)
The *only* place allowed to talk to Supabase.
*   Each repository corresponds to a database table (e.g., `budgets.repository.ts` handles the `budgets` table; `health.repository.ts` performs minimal `head: true` Supabase liveness pings; `household.repository.ts` synchronizes household memberships and joint account shares).
*   They use a **request-scoped Supabase client** to automatically inherit the user's JWT (with `health.repository.ts` and `household.repository.ts` using the stateless `SUPABASE_CLIENT` for unauthenticated liveness pings and authorized household sync operations).

#### 📁 `src/module/` (The Dependency Injector)
Organizes the app into clean, self-contained units. Each module (e.g., `accounts.module.ts`, `health.module.ts`, `household.module.ts`) tells NestJS which controllers, services, and repositories belong together.

#### 📁 `src/auth/` (The Security Guard)
*   **`auth.guard.ts`**: Intercepts every incoming request, verifies the Bearer JWT token with Supabase (using `SUPABASE_PUBLISHABLE_KEY`, falling back to `SUPABASE_SECRET_KEY` / `SUPABASE_KEY`), and populates the `request.user` object.

#### 📁 `src/db/` (The Database Engine)
*   **`supabase.connection.ts`**: Creates the server-side Supabase client (`SUPABASE_SECRET_KEY` with fallback to `SUPABASE_KEY`) used by auth and service-level operations.
*   **`supabase.service.ts`**: Manages the connection to Supabase. It is **Request-Scoped**, initializing with `SUPABASE_PUBLISHABLE_KEY` (fallback `SUPABASE_KEY`) and the caller's `Authorization: Bearer` header so every API call enforces PostgreSQL RLS cleanly.

#### 📁 `src/models/` & `src/mappers/` (The Data Translators)
*   **Models**: Define the shape of data (DTOs) entering and leaving the API.
*   **Mappers**: Convert raw database rows into clean, typed models for the frontend.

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
*Last Updated: 2026-11-30 (Live Supabase Cloud migration & publishable/secret key separation)*
