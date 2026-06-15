# AI Financial Copilot Architecture & Pricing Guide

This document outlines the end-to-end architecture, orchestrations, pricing metrics, and fallback systems of the AI Financial Copilot across the `finance-app` (Frontend) and `finance-app-backend` (Backend) ecosystems.

---

## 1. Architectural Overview

The AI Copilot uses a highly optimized **JSON-based Agent/Copilot pattern** that securely reads context and performs complex write transactions (mutations) in the user's database while respecting Row Level Security (RLS).

### Core Architectural Components:
1.  **Frontend Selector & Chat Cockpit (`finance-app`)**:
    *   Allows users to select between local offline models (Ollama/LLaMA) and various tiers of cloud-based OpenAI & Google Gemini models.
    *   Maintains a chat interface, tracking conversation histories and rendering standard message bubbles alongside customized interactive "Action Receipts" (e.g. confirming a logged transaction or a newly created category).
2.  **NestJS Controller (`src/controllers/ai-chat.controller.ts`)**:
    *   Authenticates incoming requests via a secure JWT AuthGuard and routes messages to the core orchestrator service.
3.  **Modular AI Domain Layer (`src/services/ai/`)**:
    *   **`types.ts`**: Holds clean interface declarations and parameter utilities.
    *   **`models.ts`**: Centralizes model IDs, provider parameters, and standard configurations.
    *   **`prompts.ts`**: Dynamically compiles the wealth manager system prompt, injecting the user's full context data.
    *   **`actions.ts`**: Houses schema descriptions and the database transaction engine.
4.  **Core Orchestrator (`src/services/ai-chat.service.ts`)**:
    *   Fetches real-time financial context (balances, categories, recent transactions, budgets, subscriptions, and saving goals) bound to the active user's JWT.
    *   Compiles context into the prompt, delegates LLM generation, cleanly parses the response, and initiates backend DB operations if the model requested an execution.
5.  **Multi-Tier AI Service (`src/services/ai.service.ts`)**:
    *   Provides automatic, zero-config fallbacks (Ollama $\rightarrow$ Google Gemini $\rightarrow$ OpenAI) to ensure maximum operational uptime.

### Process Flow Diagram:
```
┌─────────────────┐       (Post Chat Message)       ┌─────────────────────────┐
│   finance-app   │ ──────────────────────────────> │   AiChatController      │
│   (Frontend)    │ <────────────────────────────── │   (AuthGuard Verified)  │
└─────────────────┘       (Reply + Receipt)         └─────────────────────────┘
                                                                 │
                                                       (Calls processChat())
                                                                 │
                                                                 v
┌─────────────────────────┐   Queries Real-time Context   ┌─────────────────────────┐
│     Supabase DB         │ <──────────────────────────── │      AiChatService      │
│  (RLS User Protected)   │ ────────────────────────────> │  (Backend Orchestrator) │
└─────────────────────────┘      (Financial Arrays)       └─────────────────────────┘
                                                                 │
                                                       (Compiles Rich Context)
                                                                 │
                                                                 v
┌─────────────────────────┐        Returns JSON           ┌─────────────────────────┐
│      AI Provider        │ <──────────────────────────── │        AiService        │
│  (Local/Gemini/OpenAI)  │ ────────────────────────────> │   (Multi-tier Engine)   │
└─────────────────────────┘     (Structured Schema)       └─────────────────────────┘
                                                                 │
                                                       (Intercepts Action Block)
                                                                 │
                                                                 v
┌─────────────────────────┐     Executes DB Mutations     ┌─────────────────────────┐
│     Supabase DB         │ <──────────────────────────── │      ai/actions.ts      │
│  (RLS User Protected)   │ ────────────────────────────> │   (Action Executor)     │
└─────────────────────────┘      (Query Result)           └─────────────────────────┘
```

---

## 2. Model Matrix & API Token Pricing

Standard API token pricing is tracked per **1 Million input tokens** and **1 Million output tokens**, excluding batch/flex discounts, audio/image capabilities, and embeddings.

### 💬 OpenAI Models (Ranked by Total Rough Cost)

| Tier | Model ID | Input / 1M | Output / 1M | Rough Total | Best Use Case |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Cheap #2** | `gpt-4.1-nano` | **$0.10** | **$0.40** | **$0.50** | Budget-friendly classification with large context windows. |
| **Cheap #3** | `gpt-4o-mini` | **$0.15** | **$0.60** | **$0.75** | Traditional fast pipelines and lightweight chat apps. |
| **Cheap #4** | `gpt-5.4-nano` | **$0.20** | **$1.25** | **$1.45** | High-volume intent extraction & router backend utilities. |
| **Cheap #5** | `gpt-4.1-mini` | **$0.40** | **$1.60** | **$2.00** | Balanced, low-latency reasoning and intermediate operations. |
| **Middle** | `gpt-5.4-mini` | **$0.75** | **$4.50** | **$5.25** | Cost-effective, general-purpose production apps. |
| **High / Best** | `gpt-5.5-pro` | **$30.00** | **$180.00** | **$210.00** | Maximum reasoning capabilities and complex system interactions. |

### ♊ Google Gemini Models (Ranked by Total Rough Cost)

| Tier | Model ID | Input / 1M | Output / 1M | Rough Total | Best Use Case |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Cheap #1** | `gemini-2.5-flash-lite` | **$0.10** | **$0.40** | **$0.50** | **Primary Default Fallback & Insights default**. Smallest, most cost-effective. |
| **Cheap #2** | `gemini-3.1-flash-lite` | **$0.25** | **$1.50** | **$1.75** | Next-gen compact processing at a major discount. |
| **Cheap #3** | `gemini-2.5-flash` | **$0.30** | **$2.50** | **$2.80** | Fast multimodal tasks involving images and video. |
| **Cheap #4** | `gemini-3-flash-preview` | **$0.50** | **$3.00** | **$3.50** | Developer testing of the 3.x architecture. |
| **Cheap #5** | `gemini-3.5-flash` | **$1.50** | **$9.00** | **$10.50** | Advanced processing and deep text formatting operations. |
| **Middle** | `gemini-2.5-pro` | **$1.25** | **$10.00** | **$11.25** | High-quality reasoning for prompts up to 200k tokens. |
| **High / Best** | `gemini-3.1-pro-preview` | **$2.00** | **$12.00** | **$14.00** | Premium reasoning and multi-step complex tasks. |

> ⚠️ **Important June 1, 2026 Deprecation Notice**: Google's legacy Gemini 2.0 Flash and 2.0 Flash-Lite models were officially shut down on June 1, 2026. Therefore, they have been completely removed from selection and are excluded from fallback behaviors, ensuring zero downtime for our users.

---

## 3. Fallback Orchestration & Insights Engine

Our platform enforces **reliability-first engineering** using dual-tier fallbacks:

### 3.1 LLM Provider Fallbacks
*   When a user submits a chat query, the backend `AiService` automatically manages the connection status. If a preferred cloud provider or local server times out or fails (e.g. local Ollama offline), it intercepts the exception and seamlessly reroutes the prompt to the cloud defaults:
    *   **OpenAI Preferred**: Defaults immediately to **`gpt-5-nano`** ($0.05/$0.40).
    *   **Gemini/Cloud Preferred**: Defaults immediately to **`gemini-2.5-flash-lite`** ($0.10/$0.40).

### 3.2 AI Insight Tips Rule-Based Fallback Engine
When fetching dashboard statistics and page-specific insight headers via the `dashboard-stats` endpoint (`src/services/dashboard.service.ts`), the system relies on Gemini's cheapest model **`gemini-2.5-flash-lite`** to render mathematical advice.

If Ollama, Gemini, and OpenAI are completely unreachable (e.g., local system offline, internet down, or api key errors), the application engages its **Static Rule-Based Intelligence Engine** to calculate personalized metrics and populate insights cleanly:

1.  **Empty Command Center Safeguard**:
    *   *Trigger*: Accounts Count is `0`.
    *   *Static Insight*: `"🏦 Your command center is ready but empty! Connect your cash, bank cards, or Joint accounts to unlock live safe-to-spend tracking."`
2.  **Paycheck & Income Alert**:
    *   *Trigger*: Monthly expenses logged but monthly income is `0`.
    *   *Static Insight*: `"💸 Recorded spending is $[Expenses] but no monthly paycheck/income is logged yet. Remember to track your salary!"`
3.  **Savings Rate Evaluator**:
    *   *Trigger*: Positive cash retention (`Income > Expenses`).
    *   *Formula*: $\text{Savings Rate} = \text{round}(((\text{Income} - \text{Expenses}) / \text{Income}) \times 100)$
    *   *Static Insight*: `"💰 Exceptional saving power! You've retained $[Savings] this month—a premium savings rate of [Savings Rate]%."`
4.  **Liquidity Deficit Warning**:
    *   *Trigger*: Negative cash retention (`Expenses > Income`).
    *   *Static Insight*: `"⚠️ Liquidity check: This month's expenses have consumed 100%+ of your recorded income. Try trimming non-essential categories."`
5.  **Over-Budget Enforcement**:
    *   *Trigger*: Monthly expenses exceed total allocated budgets.
    *   *Static Insight*: `"🚨 Budget limit exceeded! You are overspent by $[Overdraft] across your limit caps."`
6.  **Budget Warning Guard**:
    *   *Trigger*: Monthly expenses consume more than 80% of total category budgets.
    *   *Static Insight*: `"⚠️ Caution: Monthly spending has consumed [Usage]% of your total allocated category budgets."`
7.  **Safe-to-Spend Liquidity Deficit**:
    *   *Trigger*: Calculated Safe-to-Spend is negative.
    *   *Static Insight*: `"⚠️ Liquidity caution: Safe to Spend is negative. High risk of overdrawing against upcoming bills."`

This dual fallback architecture guarantees that regardless of offline statuses or model shutdowns, your financial dashboard remains fully functional, context-aware, and mathematically precise!
