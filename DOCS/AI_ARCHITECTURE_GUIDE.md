# AI Financial Copilot Architecture & Layered Pattern Guide

This document outlines the end-to-end layered architecture, database persistent layers, fallback systems, and emoji rules of the AI Financial Copilot across the `finance-app` (Frontend) and `finance-app-backend` (Backend) ecosystems.

---

## 1. Architectural Overview & Layered Pattern

The backend strictly follows a professional, scalable layered architecture:

```
Controller ──► Service ──► Repository ──► Database / Supabase Client
```

### Flow Roles:

1. **Controllers (e.g. `AiChatController`, `AccountsController`)**:
   - Handle pure HTTP concerns (route matching, authentication guards, parameters parsing).
   - Never query the database directly.
2. **Services (e.g. `AiChatService`, `AccountsService`)**:
   - Orchestrate business logic, coordinate sequential actions, throw NestJS HTTP Exceptions, and route LLM requests.
   - Do not contain raw database queries.
3. **Repositories (e.g. `AiChatRepository`, `AccountsRepository`)**:
   - Centralize all Supabase select, insert, update, and delete calls.
   - Inject request-scoped `SupabaseService` to automatically enforce Row Level Security (RLS) on behalf of the authenticated user's JWT.

---

## 2. File Registry Directory

The backend AI and database persistence logic is cleanly divided into these decoupled components:

| Component                      | Responsibility                                                                                                        | File Path                                        |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------- |
| **Accounts Repository**        | Standard select, insert, update, and delete database actions on `accounts`.                                           | `src/repositories/accounts.repository.ts`        |
| **Categories Repository**      | Standard select and insert database actions on `categories`.                                                          | `src/repositories/categories.repository.ts`      |
| **Transactions Repository**    | Standard select, insert, update, and delete database actions on `transactions`, supporting limits and date-filtering. | `src/repositories/transactions.repository.ts`    |
| **Budgets Repository**         | Standard select, insert, update, and delete database actions on `budgets`.                                            | `src/repositories/budgets.repository.ts`         |
| **Expense Natures Repository** | Standard select and insert database actions on `expense_natures`.                                                     | `src/repositories/expense-natures.repository.ts` |
| **AI Chat Repository**         | Consolidated data select and transaction write queries requested dynamically by the AI.                               | `src/repositories/ai-chat.repository.ts`         |
| **AI Model Matrix**            | Centralizes active LLM IDs, provider parameters, and fallback configurations.                                         | `src/services/ai/models.ts`                      |
| **AI Model Types**             | Common DTOs, parameters, interfaces, and parsers.                                                                     | `src/services/ai/types.ts`                       |
| **AI Prompts**                 | Prompts compiler using the Strategic Emojis framework.                                                                | `src/services/ai/prompts.ts`                     |
| **AI Chat Service**            | Main chat turn manager, routing prompts and executing database operations through repositories.                       | `src/services/ai-chat.service.ts`                |
| **AI Service Router**          | Local-to-Cloud fallback engine routing completions.                                                                   | `src/services/ai.service.ts`                     |

---

## 3. The Natural Strategic Emoji & Conversation Rules

To avoid rigid, robotic, and clinical responses, the AI Copilot follows the **Natural Strategic Emoji Framework**:

1. **Integrated Natural Emojis**: Emojis should be used strategically (1-3 emojis per message maximum) to add warmth, support, and clarity.
2. **No Forced Starters**: Response strings or individual insights are **not** rigidly forced to start with emojis, as that looks repetitive and synthetic. Emojis should be integrated naturally inside sentences where they flow best.
3. **Conversational High-Warmth Tone**: The copilot talks like a warm, supportive, human-like elite financial coach.

---

## 4. Fallback Orchestration & Insights Engine

Our platform enforces **reliability-first engineering** using dual-tier fallbacks:

### 4.1 LLM Provider Fallbacks

- When a user submits a chat query, the backend `AiService` automatically manages the connection status. If a preferred cloud provider or local server times out or fails (e.g. local Ollama offline), it intercepts the exception and seamlessly reroutes the prompt to the cloud defaults:
  - **OpenAI Preferred**: Defaults immediately to **`gpt-4.1-nano`** ($0.05/$0.40).
  - **Gemini/Cloud Preferred**: Defaults immediately to **`gemini-2.5-flash-lite`** ($0.10/$0.40).

### 4.2 AI Insight Tips Rule-Based Fallback Engine

When fetching dashboard statistics and page-specific insight headers via the `dashboard/stats` endpoint, the system utilizes the fault-tolerant `AiService.getAiCompletion` with the `'local'` preferred provider routing. 

This means the engine tries the cost-free local Ollama server first (if available/configured), and seamlessly falls back to Gemini (`gemini-2.5-flash-lite`) and then OpenAI (`gpt-4.1-nano`) if local services are unreachable. If all AI providers are offline or timed out, the backend calculations seamlessly fallback to static rules (e.g. Empty Command Center, Paycheck Alert, Savings Rate Evaluator, etc.), ensuring constant liquidity and budgets tracking with high precision!
