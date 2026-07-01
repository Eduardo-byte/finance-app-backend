# AI Architecture & File Registry Guide

This document defines the high-level system design, data persistence layers, model orchestration, and security policies of the AI Financial Copilot. It serves as the master blueprint for replicating this architecture in future AI-driven projects.

---

## 🏗️ 1. Architectural Design Pattern (The Middleman)

The backend implements a strict **Controller ──► Service ──► Repository** layered pattern. This ensures that the NestJS backend acts as the absolute middleman between the UI and the Database.

### The Role of Each Layer:

1.  **Controller Layer** (`src/controllers/`):
    *   **HTTP Gateway**: Manages API routes, parameters parsing, and authentication verification (via `AuthGuard`).
    *   **Zero Logic**: Controllers never contain business rules or database queries. They only forward validated data to the service layer.
2.  **Service Layer** (`src/services/`):
    *   **Business Brain**: This is where logic resides. The AI Service Orchestrator lives here, managing the turn loops, prompt assembly, and decision-making.
    *   **Safety Interceptor**: Services intercept unsafe AI mutation requests and convert them into human-readable drafts.
3.  **Repository Layer** (`src/repositories/`):
    *   **Pure Data Access**: The only place allowed to call the Supabase client.
    *   **Automatic RLS**: By injecting the request-scoped `SupabaseService`, every repository query automatically inherits the authenticated user's JWT, enforcing Row Level Security (RLS) natively at the database level.

---

## 📂 2. Core AI Component Registry

| Component | Responsibility | File Path |
| :--- | :--- | :--- |
| **AI Chat Controller** | Handles chat message submission and action confirmation. | `src/controllers/ai-chat.controller.ts` |
| **AI Chat Service** | The agentic "ReAct" orchestrator managing turn loops and context. | `src/services/ai-chat.service.ts` |
| **AI Routing Service** | Manages the dynamic "Quality-First" fallback chain and provider routing. | `src/services/ai.service.ts` |
| **AI Chat Repository** | Handles dynamic context loading (fetching DB state) requested by the AI. | `src/repositories/ai-chat.repository.ts` |
| **Model Registry** | Centralizes default model IDs and provider configurations. | `src/services/ai/models.ts` |
| **Action Router** | Classifies AI actions as "fetch" or "mutation" to trigger appropriate logic. | `src/services/ai/action-router.service.ts` |
| **Savings Repository** | Managed CRUD for savings goals, now integrated with the AI backend. | `src/repositories/savings.repository.ts` |

---

## 🧠 3. Model Orchestration & Fallback logic

The platform prioritizes **Reasoning Quality** while maintaining **High Availability** via a 3-tier fallback chain.

### 🔄 The Quality-First Fallback Order:
When a request is set to `'local'` or `'default'`, the `AiService` executes the following sequence:

1.  🚀 **OpenAI (Primary)**: The highest intelligence resource for complex reasoning (e.g. `gpt-4o`).
2.  ☁️ **Google Gemini (First Fallback)**: The secondary cloud resource for high-speed, highly capable logic.
3.  🏃‍♂️ **Local Ollama / LLaMA (Last Resource)**: The offline-ready backup running locally on the server.

### 🔌 Changing Default Models:
*   **Via Environment**: Set `OPENAI_MODEL`, `GEMINI_MODEL`, or `OLLAMA_MODEL` in your backend `.env` file to override defaults instantly.
*   **Via Code**: Modify the `AI_MODELS` registry in `src/services/ai/models.ts`.

---

## 🔒 4. The Request-Scoped Security Model

Security is handled via **Token Propagation**.

1.  The Mobile Frontend sends the user's JWT in the `Authorization: Bearer` header.
2.  The NestJS `SupabaseService` (Request-scoped) parses this token and creates a unique Supabase client instance for that specific user.
3.  When a Repository queries the database, Supabase sees the JWT and applies **Row Level Security (RLS)**.
4.  **Result**: An AI agent can NEVER see or modify another user's data, because the database itself restricts the query based on the token provided by the backend middleman.
