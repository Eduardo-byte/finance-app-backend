# Implementation Plan — Portfolio `README.md` Refresh (`Cadence v1.1.0`)

## Goal
Upgrade both public GitHub repository front pages ([`finance-app-backend/README.md`](file:///Users/eduardobrito/Desktop/finance-app-backend/README.md) and [`finance-app/README.md`](file:///Users/eduardobrito/Desktop/finance-app/README.md)) so hiring managers and engineers immediately see the full production scope of **Cadence v1.1.0**, with zero broken links, real Dark Mode app screenshots, accurate verified metrics, and direct links to Eduardo Brito's live CV & portfolio ([ed-cv-project.onrender.com](https://ed-cv-project.onrender.com/)).

---

## Proposed Changes

### 1. Backend Repository — `/Users/eduardobrito/Desktop/finance-app-backend/README.md`
- **Header & Badges:** Update badges to reflect `Cadence v1.1.0` (`NestJS 11`, `TypeScript 5.7`, `PostgreSQL 17 RLS`, `37 Migrations`, `331 Jest Tests`, `AES-256-GCM BYOK`, `Integer Pence`) and add a clean portfolio bar linking to **Eduardo Brito — Full Stack Developer** (`https://ed-cv-project.onrender.com/`), GitHub (`https://github.com/Eduardo-byte`), and the companion mobile app (`https://github.com/Eduardo-byte/finance-app` — fixing the broken `../finance-app` 404 link).
- **Architecture & Highlights:** Update the Mermaid diagram and engineering highlights to cover all shipped Phase 0–14 capabilities:
  - Integer-pence accounting (`bigint` / `*_minor`), Safe-to-Spend v2, UK Bank Holiday & payday cycle engine (UTC/GMT/BST invariant).
  - Couples Ledger & strict PostgreSQL 17 RLS isolation across 37 forward-only migrations.
  - Debt Management & 0% Balance Transfer Simulator, Financial Calendar, Universal UK Bank PDF/CSV Statement Parser with duplicate-blocked reconciliation, and 24-Month Cash Flow Forecast + What-If Simulator.
  - 1:1 Human-in-the-Loop AI Copilot (`POST /ai/confirm-action`), encrypted BYOK credentials (`AES-256-GCM` in `user_ai_credentials`), `super_admin` AI governance, and SSRF-guarded Ollama routing.
  - Production security hardening (`helmet`, `@nestjs/throttler`, `AllExceptionsFilter`, mobile-first CORS, `ALLOW_PUBLIC_SIGNUP`, fail-closed RLS client validation, Pino log redaction, and link to [`SECURITY.md`](./SECURITY.md)).
- **Accurate Tables & Setup:**
  - Expand the **API Surface Summary** table to all **24 REST controllers** (`/debts`, `/calendar`, `/imports`, `/forecast`, `/scenarios`, `/alerts`, `/expense-natures`, `/ai-chat`, `/ai-credentials`, etc.).
  - Update **Project Structure** (`24` controllers, `37` SQL migrations, `45` Jest suites / `331` tests, `src/ai/`).
  - Update **Environment Variables** table with `AI_CREDENTIALS_ENCRYPTION_KEY`, `ALLOW_PUBLIC_SIGNUP`, and accurate mobile-first `FRONTEND_URL` description.
- **Author & Portfolio Footer:** Link to Eduardo Brito's live CV (`https://ed-cv-project.onrender.com/`), GitHub profile, and companion mobile repository.

### 2. Frontend Repository — `/Users/eduardobrito/Desktop/finance-app/README.md`
- **Header & Badges:** Update to `Cadence v1.1.0` (`Expo SDK 55`, `React Native 0.83.10`, `React 19.2`, `TypeScript 5.9`, `expo-doctor 20/20`, `Kotlin Native AI`, `142 Jest Tests`) and fix the broken `../finance-app-backend` link to `https://github.com/Eduardo-byte/finance-app-backend`, plus link to Eduardo Brito's live CV (`https://ed-cv-project.onrender.com/`).
- **App Screenshot Showcase (Dark Mode Grid):** Embed 6 verified, zero-PII Obsidian & Emerald Dark Mode Android screenshots already committed in the repo (using relative paths so GitHub renders them natively without duplicating image assets):
  1. **Safe-to-Spend Cockpit** (`./DOCS/ED-docs/cadence-prd/tests/phase-10/screenshots/11-dashboard-dark-mode.png`)
  2. **24-Month Cash Flow Forecast** (`./DOCS/ED-docs/cadence-prd/tests/milestone-11-6/screenshots/09-forecast-whatif-dark-mode.png`)
  3. **Debt Management & 0% Transfer Hub** (`./DOCS/ED-docs/cadence-prd/tests/milestone-11-2/screenshots/08-debts-dark-mode.png`)
  4. **Financial Calendar** (`./DOCS/ED-docs/cadence-prd/tests/milestone-11-1/screenshots/08-calendar-dark-mode.png`)
  5. **UK Bank PDF/CSV Statement Importer** (`./DOCS/ED-docs/cadence-prd/tests/milestone-11-4/screenshots/08-import-dark-mode.png`)
  6. **On-Device Phone AI (Gemma 4 / LiteRT-LM)** (`./DOCS/ED-docs/cadence-prd/tests/milestone-13-2/screenshots/07-settings-on-device-dark.png`)
- **Architecture & Highlights:**
  - Update Mermaid diagram to show the 4-tier hybrid AI architecture: **Tier-1 On-Device Android (`modules/expo-local-ai` Kotlin: LiteRT-LM Gemma 4 E4B/E2B + Pixel Gemini Nano 4 TPU)** → **Tier-2 Direct Phone-to-LAN Ollama** → **Tier-3/4 Encrypted Cloud BYOK (Gemini / OpenAI)**.
  - Highlight multimodal camera/gallery receipt scanner, UK bank PDF/CSV statement import, Debt 0% transfer simulator, 24-month forecast & What-If simulator, hardware-backed biometric unlock, cloud-synced preferences (zero local storage for prefs), and enforced quality guards (`<500`-line files, zero emojis, zero direct `supabase.from()`).
- **Project Structure, Quality Gates & Security:**
  - Document `modules/expo-local-ai/` (4 Kotlin files + Expo config plugin), `src/ai/`, `src/tests/` (`29` suites / `142` tests), `expo-doctor 20/20`, and link [`SECURITY.md`](./SECURITY.md).
- **Author & Portfolio Footer:** Link to Eduardo Brito's live CV (`https://ed-cv-project.onrender.com/`), GitHub profile, and companion backend repository.

### 3. Logs & Git Sync
- Update `DOCS/backend-completed-tasks.md` (backend) and `DOCS/frontend-completed-tasks.md` + `DOCS/completed-tasks.md` (frontend) with verification proof and a plain-English human testing guide.
- Commit cleanly and push `develop` and `main` on both repositories over SSH.

---

## Verification Plan
1. **Path & Link Integrity:** Confirm every relative file/image path in both `README.md` files resolves to an existing tracked file on disk and zero `../finance-app*` broken links or personal emails/secrets appear.
2. **Automated Checks:**
   - Backend: `npm run lint`, `npm run build`, `npm test` (`45/45` suites, `331/331` tests).
   - Frontend: `npx tsc --noEmit`, `npm test` (`29/29` suites, `142/142` tests, including `phase14QualityGuards.spec.ts`), `npx expo lint`.
3. **Human Verification:** Open both public GitHub repos in a browser to verify the badges, Mermaid diagrams, 6 Dark Mode screenshots, cross-repo links, and live CV link (`https://ed-cv-project.onrender.com/`) render cleanly.
