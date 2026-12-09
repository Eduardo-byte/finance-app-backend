# Cadence — AI Architecture, Orchestration & Governance Guide

> **Canonical Reference:** Consolidates all AI system design, ReAct orchestration, Human-in-the-Loop draft interception, 4-provider Local-First routing, Tier-1 On-Device Android inference, Multimodal Receipt Vision, and Multi-User `super_admin` / BYOK governance into a single authoritative guide (replacing the legacy `AI-overview-logic.md`).

---

## 1. Core Architectural Design Pattern (The Authenticated Middleman)

Cadence enforces a strict vertical-slice pattern across `src/ai/` so the NestJS backend remains the single authenticated, deterministic authority between the Expo mobile app and Supabase PostgreSQL:

1. **Controller Layer (`src/ai/controllers/`):** HTTP gateway guarded by `AuthGuard` (`Authorization: Bearer <Supabase JWT>`) with global `ValidationPipe({ whitelist: true, transform: true })`. Zero business logic and zero database queries.
2. **Service & Orchestration Layer (`src/ai/services/`, `src/ai/providers/`, `src/ai/core/`):** Manages multi-turn ReAct tool loops, 4-provider routing (`Phone` vs `Mac Ollama` vs `OpenAI` vs `Gemini`), strict caller governance (`super_admin` vs `'user'`), receipt vision extraction, and Draft Interception.
3. **Repository & Domain Services Layer (`src/ai/repositories/`, `src/services/*`):** Request-scoped `SupabaseService` attaches the caller's Supabase JWT to every PostgREST query so PostgreSQL **Row Level Security (RLS)** enforces Personal vs Household privacy natively at the database layer. Every AI read/write executes through real NestJS domain Services (1:1 parity with manual UI actions — zero raw SQL bypasses).

---

## 2. Full-Stack AI File Registry

### Backend (`finance-app-backend/src/ai/`)

| Component | Responsibility | File Path |
| :--- | :--- | :--- |
| **AI Chat Controller** | `GET /ai/models`, `POST /ai/chat`, `POST /ai/local/context`, `POST /ai/local/interpret`, `POST /ai/receipt/scan`, `POST /ai/confirm-action` | `src/ai/controllers/ai-chat.controller.ts` |
| **AI Credentials Controller** | `GET/PUT /ai/credentials`, `POST /ai/credentials/test`, `DELETE /ai/credentials/:provider` | `src/ai/controllers/ai-credentials.controller.ts` |
| **AI Chat Orchestrator** | Multi-turn ReAct reasoning loop, context assembly, Draft Interception, Receipt Vision & Local-AI interpret endpoints | `src/ai/services/ai-chat.service.ts` |
| **AI Routing Service** | Configurable provider-order orchestration, `Local Only` guard, strict segment routing, and `AiCallerExecutionPolicy` enforcement | `src/ai/services/ai.service.ts` |
| **AI Credentials Service** | AES-256-GCM BYOK CRUD, 1-tap key/URL connection testing, and caller policy resolution (`super_admin` vs `'user'`) | `src/ai/services/ai-credentials.service.ts` |
| **AI Tool Executor** | Executes live read tools & confirmed write mutations via real NestJS domain Services | `src/ai/services/ai-tool-executor.service.ts` |
| **Action Router & Tool Registry** | Classifies actions into deterministic reads vs human-confirmed mutation drafts | `src/ai/services/action-router.service.ts`, `src/ai/services/tool-registry.service.ts` |
| **LLM Providers** | Per-request key/host override & fallback drivers for OpenAI, Gemini, and multi-host Ollama (`Mac mini` / `MacBook Pro` / `OLLAMA_BASE_URL`) | `src/ai/providers/openai-provider.service.ts`, `gemini-provider.service.ts`, `ollama-provider.service.ts` |
| **Core Models, Prompts & Security** | Zero-deprecation model catalog, UK GBP prompts, Draft Builder, AES-256-GCM crypto, SSRF URL validator | `src/ai/core/models.ts`, `prompts.ts`, `draft-builder.ts`, `credentials-crypto.ts`, `ollama-url-guard.ts` |
| **Repositories, Mappers & DTOs** | RLS-scoped Supabase queries, clean DTO validation, and response mappers | `src/ai/repositories/`, `src/ai/mappers/ai-chat.mapper.ts`, `src/ai/models/` |

### Mobile Frontend & Native Android Module (`finance-app`)

| Component | Responsibility | File Path |
| :--- | :--- | :--- |
| **Native Kotlin Local AI Module** | Wraps Google AI Edge **LiteRT-LM** (`0.20.1`, text + vision, GPU→CPU fallback) and optional Pixel 11 **Android AICore (`Gemini Nano 4 [TPU]`)** | `modules/expo-local-ai/android/src/main/java/expo/modules/localai/` (`ExpoLocalAiModule.kt`, `LiteRtLmRuntime.kt`, `AiCoreBridge.kt`, `DeviceCapabilityInspector.kt`) |
| **Hybrid Chat & Vision Orchestrators** | Routes `on_device` (Tier 1), `direct_lan` personal Wi-Fi Ollama, and backend segments with zero silent cloud fallback under `Local Only` | `src/ai/services/localAi.ts`, `src/ai/services/aiChat.ts`, `src/ai/services/receiptScanner.ts` |
| **BYOK & Direct LAN Ollama Client** | Calls `/ai/credentials`, probes private LAN `<url>/api/tags`, and executes direct phone-to-LAN `/api/chat` over Wi-Fi | `src/ai/services/aiCredentials.ts` |
| **On-Device Model Downloader** | Resumable `.litertlm` download, browser page hand-off, local file import, and storage management | `src/ai/services/localModelDownloader.ts`, `src/ai/hooks/useOnDeviceModelManager.ts` |
| **AI Chat, Receipt & Settings UI** | Unified chat thread, hardware-gated model chips, editable Draft Confirmation Cards, Receipt Scanner modal, Provider Priority & BYOK cards | `src/ai/components/AiChatThread.tsx`, `ModelSelectorBar.tsx`, `ReceiptScannerModal.tsx`, `AiRoutingSettingsCard.tsx`, `AiCredentialsSettingsCard.tsx`, `OnDeviceModelManagerCard.tsx` |

---

## 3. Agentic ReAct Loop & Human-in-the-Loop Draft Interception

### Multi-Turn Reasoning Loop (Up to 5 Turns on Server / 3 Turns On-Device)
1. **Context Preload:** Assembles live deterministic UK GBP (`£`) state (accounts, categories, profile, household members) via real NestJS services under caller RLS.
2. **Model Invocation:** Sends system context + rolling history + user prompt to the active provider tier.
3. **Structured Action Parsing:** Parses JSON `{ reply, actions, choices, nextSteps }`:
   - **Read tools** (e.g., `get_dashboard_summary`, `get_debts`, `get_forecast`, `run_what_if`, `get_calendar_events`) execute via `AiToolExecutorService` and feed deterministic integer-pence results back into the next turn.
   - **Write mutations** (e.g., `create_transaction`, `create_budget`, `record_debt_payment`, `create_planned_event`, `update_alert_preferences`) trigger immediate **Draft Interception**.

### Why Draft Interception Is Mandatory (Zero Silent Writes)
LLMs can misread amounts, dates, or couple splits. Cadence **never** writes directly from model output:
1. `AiActionRouter` + `draft-builder.ts` intercept any mutation action, resolve human names to real UUIDs, normalize UK `DD/MM/YYYY` dates and `£` totals, and immediately halt the loop.
2. The mobile app renders an editable Confirmation Draft Card (`TransactionDraftCard`, `AccountDraftCard`, or `UniversalActionDraftCard`).
3. Database writes occur **only** after the human user reviews/edits the fields and explicitly taps **Confirm**, calling `POST /ai/confirm-action` → real domain Service → live `useFinanceRefreshStore` UI refresh.

---

## 4. Four-Provider Routing, On-Device AI & Multimodal Receipt Vision

### Configurable 4-Provider Priority (`public.profiles.ai_provider_order`)
Users choose their priority preset or drag/reorder any combination in **Settings → AI Provider Priority**, persisted per user in Supabase (`profiles.ai_provider_order`, `profiles.ai_local_only`, `profiles.ai_tier_models`, `profiles.selected_ai_model_id`):

- **Phone First:** `Phone (On-Device)` → `Mac / Personal Ollama` → `OpenAI` → `Google Gemini`
- **Mac First:** `Mac / Personal Ollama` → `Phone (On-Device)` → `OpenAI` → `Google Gemini`
- **OpenAI First (Default):** `OpenAI` → `Google Gemini` → `Mac / Personal Ollama` → `Phone (On-Device)`
- **Gemini First:** `Google Gemini` → `OpenAI` → `Mac / Personal Ollama` → `Phone (On-Device)`
- **Local Only Switch (`ai_local_only`):** Hard-blocks all paid cloud providers (`HTTP 503` if neither phone nor local Ollama can answer).

### Active Zero-Deprecation Default Models (`src/ai/core/models.ts`)
- **Tier 1 — Phone (On-Device):** RAM-aware selection — `Gemma 4 E4B` (`>= 11 GB RAM`, e.g., Pixel 11) or `Gemma 4 E2B` (`8 GB RAM`, e.g., Pixel 9a) via **LiteRT-LM**, plus hardware-gated built-in **Gemini Nano 4 [TPU]** (`Full` / `Fast` × `Stable` / `Preview`) on supported Pixel devices (cleanly hidden on Pixel 9a & Expo Go).
- **Tier 2 — Mac / Personal Ollama:** `gemma4:e4b` ↔ `gemma4:e2b` installed-first fallback (`1.5s` LAN probe, `120s` inference timeout).
- **Tier 3 — Paid Cloud:** OpenAI `gpt-5.4-mini` (`gpt-5.4-mini-2026-03-17`) and Google Gemini `gemini-3.8-flash` (plus user-selectable presets or custom model overrides per tier).

### Tier-1 On-Device & Direct LAN Protocol (`/ai/local/context` & `/ai/local/interpret`)
When executing on the phone (`LiteRT-LM` / `AICore`) or directly against a user's home Wi-Fi Ollama (`http://192.168.x.x:11434`):
1. Phone requests deterministic RLS-scoped prompt context via `POST /ai/local/context`.
2. Phone runs local inference (or falls back cleanly to offline general UK finance coaching when disconnected from the internet).
3. Phone sends raw model output to `POST /ai/local/interpret`, which executes any requested read tools or intercepts mutation actions into the exact same editable Confirmation Draft Card used by cloud models.

### Multimodal Receipt Photo Scanner (`POST /ai/receipt/scan`)
- Captures camera or gallery receipts (`expo-image-picker` with biometric background-resume grace window).
- Follows the exact user provider order: **Zero-Upload Tier-1 On-Device Vision** (`LiteRT-LM` / Pixel 11 AICore `ImagePart` → sends JSON-only `rawExtractionJson` to `/ai/receipt/scan`) → **Tier-2 Mac Ollama Gemma 4 Vision** → **Tier-3 Gemini 3.8 Flash / OpenAI Vision** → editable `TransactionDraftCard` (merchant, UK date, `£` total, category, 50/50 couple split hint).

---

## 5. Multi-User Security, `super_admin` Governance & Encrypted BYOK

1. **Request-Scoped RLS Propagation:** Every NestJS request creates a user-scoped Supabase client carrying the caller's JWT. PostgreSQL RLS guarantees an AI call can never view a partner's `scope = 'private'` rows or another household's records.
2. **Role Governance (`public.profiles.role`):**
   - `'super_admin'` (assigned strictly to Eduardo & Monica): permitted to use owner-managed server keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`), owner home Mac Ollama hosts, and host diagnostics.
   - `'user'` (default for all public sign-ups): 100% access to core finance features, free On-Device Phone AI, BYOK cloud keys, and Personal Ollama URLs — **zero access** to owner server keys, home Mac Ollama, or owner diagnostics (`HTTP 503` with plain-English setup guidance if no personal key/URL is configured).
   - Hardened against self-escalation at two layers: `UserService` strips/rejects `role` updates (`HTTP 400`), and PostgreSQL trigger `trg_prevent_profile_role_self_escalation` hard-blocks direct PostgREST `role` writes (`ERRCODE 42501`).
3. **Encrypted BYOK at Rest (`public.user_ai_credentials`):**
   - Strictly owner-only RLS (`auth.uid() = user_id`, `REVOKE ALL FROM anon` — never shared even within a linked household).
   - Cloud API keys are encrypted before storage via **AES-256-GCM** (`v1:<iv>:<authTag>:<ciphertext>` using `AI_CREDENTIALS_ENCRYPTION_KEY`), decrypted strictly in-memory per outbound request, never logged, and never returned in plaintext after save (masked preview such as `sk-p••••7766` + `DELETE` only).
4. **SSRF-Safe Personal Ollama URLs (`src/ai/core/ollama-url-guard.ts`):**
   - Blocks cloud metadata / link-local IPs (`169.254.169.254`, `0.0.0.0`, `metadata.google.internal`), CGNAT, embedded credentials, and plain `http://` public hosts (`HTTP 400`).
   - Private home LAN addresses (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`, `localhost`, `.local`) are classified as `direct_lan` and contacted **exclusively from the user's phone over Wi-Fi** (never dialed by the cloud backend).
   - Public endpoints must use `https://` (`backend_https`) and undergo runtime DNS resolution checks before any backend outbound fetch.
