# 🧠 Premium Finance App - AI Master Logic & Orchestration Guide

This guide is a deep-dive walkthrough of the agentic AI logic running inside your backend. It explains the "Why, How, and When" of our design decisions, focusing on security, reasoning loops, and deterministic financial safety.

---

## 🗺️ 1. The Orchestrator Logic (`src/services/ai-chat.service.ts`)

The AI Orchestrator is the most complex component. It manages a multi-turn reasoning loop (known as a **ReAct** or "Reasoning and Action" loop).

### 🔄 The Agentic Turn Loop (5 Turns)

Unlike simple chatbots, our assistant can "think" before it speaks. It can decide to run multiple tools sequentially to build a complete picture of your finances before giving an answer.

1.  **Context Assembly**: The service compiles your current financial state (accounts, budgets, etc.) into a "System Context".
2.  **LLM Call**: It sends the user message + history + context to the model.
3.  **Intent Parsing**: It parses the JSON response to see if the AI requested any "actions".
4.  **Sequential Execution**:
    *   If the action is a **Fetch** (e.g. `fetch_accounts`), the backend queries the database and **loops back to Step 1** with the new data.
    *   If the action is a **Mutation** (e.g. `create_transaction`), the service triggers **Draft Interception**.
5.  **Circuit Breaker**: We cap this at **5 turns**. This prevents infinite loops, controls token costs, and ensures response latency remains low.

### 🛡️ Draft Interception (Safety-First Mutations)

**THE WHY**: We never allow an AI model to write directly to your database. Models can hallucinate amounts, misinterpret categories, or accidentally duplicate logs.

**THE HOW**:
1.  When the AI calls `create_transaction`, the service catches it.
2.  It runs `mapActionToDraft()`, which translates the AI's messy JSON into a strict `TransactionDraft` schema.
3.  The service **immediately stops the loop** and returns this draft to the Mobile UI.
4.  The Frontend renders a "Confirmation Receipt Card".
5.  The database is only modified when the **human user** clicks "Confirm", triggering the secure `confirmAction()` endpoint.

---

## ⚡ 2. Routing & The 3-Tier Fallback Chain

Logic: `src/services/ai.service.ts`

### Quality-First Architecture

We prioritize intelligence over cost to ensure the assistant is genuinely helpful.

1.  **🚀 OpenAI (Primary)**: We start with the world's most capable models (GPT-4o).
2.  **☁️ Google Gemini (First Fallback)**: If OpenAI is unreachable or slow, we instantly pivot to Google's highly advanced Gemini API.
3.  **🏃‍♂️ Local Ollama / LLaMA (Last Resource)**: Finally, we keep a local LLaMA instance as an offline "safety net". This ensures the app works even if your internet is down.

---

## 🔒 3. Token-Based Security & RLS Propagation

**THE WHY**: How do we ensure the AI doesn't accidentally see your partner's private data or another user's logs?

**THE HOW**:
1.  We use **Request-Scoped Services** in NestJS.
2.  When a request arrives, our `SupabaseService` extracts the user's unique JWT token from the header.
3.  It creates a **User-Specific Supabase Client**.
4.  Every query made by the AI's tools automatically carries this token.
5.  Supabase applies **Row Level Security (RLS)**. If the AI asks for "all accounts", Supabase only returns accounts belonging to *that specific token owner*.

---

## 📁 4. How to Adapt This to Other Projects

This architecture is a reusable "Gold Standard" for any AI-powered app. To port this logic:

1.  **Copy the Layered Pattern**: Controller (HTTP) -> Service (Logic) -> Repository (DB).
2.  **Clone the Orchestrator**: Keep the 5-turn loop and JSON parser.
3.  **Define your Tool Registry**: Change the `AiToolRegistry` to match your new project's needs (e.g., "fetch_medical_records" for a health app).
4.  **Use Draft Interception**: Always require human confirmation before the AI modifies any sensitive data.
5.  **Propagate the Token**: Ensure your database clients are always request-scoped to maintain absolute privacy.
