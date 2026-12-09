# Milestone 13.5 Evidence — Public Multi-User AI Governance, Super Admin Role & BYOK

- **Branch:** `feat/13.5-super-admin-ai-governance-byok`
- **Migration Applied to Supabase Cloud (`your-supabase-project-ref`):** `20261209130000_ai_governance_super_admin_and_byok.sql`
- **Verification Date:** 2026-12-09

## Phase 1 — Automated Static Checks & Tests
- `npm run lint`: **0 errors, 0 warnings**
- `npm run build` (`nest build`): **0 errors**
- `npm test && TZ=Europe/London npm test`: **44/44 test suites passed, 327/327 tests passed, 0 failed, 0 skipped** (including `test/unit/ai-governance-byok.spec.ts` covering AES-256-GCM encryption/tamper rejection, SSRF URL blocking/classification, `super_admin` vs `'user'` execution isolation, BYOK masking, and anti-escalation).

## Phase 2 — Live Runtime, RLS & Anti-Escalation Verification
Executed `node DOCS/ED-docs/cadence-prd/tests/milestone-13-5/run-milestone-13-5-live-verification.mjs` against compiled `dist/main.js` (`PORT=3979`) connected to Supabase Cloud:
- **Result:** **11/11 checks passed, 0 failed** (see `milestone-13-5-live-verification-output.json`).
- **Key Security & RLS Proofs:**
  1. `401` enforced on all 4 `/ai/credentials` endpoints without a valid JWT.
  2. Eduardo & Monica confirmed as `role = 'super_admin'` with `canUseOwnerManagedAi = true`.
  3. Fresh public QA user defaulted to `role = 'user'` with `canUseOwnerManagedAi = false`.
  4. `GET /ai/models` for public user returned `openai.configured = false`, `gemini.configured = false`, `ollama.reachable = false`, `activeHost = null` (zero owner key or Mac Ollama leakage).
  5. **Anti-Escalation (API + PostgreSQL Trigger):** `PUT /user/profile` with `{ "role": "super_admin" }` returned `HTTP 400`, and direct PostgREST `UPDATE public.profiles SET role = 'super_admin'` was rejected with PostgreSQL `ERRCODE 42501` (`insufficient_privilege`).
  6. **Zero Owner Quota Leakage:** Public user without BYOK received `HTTP 503` across `POST /ai/chat` (auto & direct OpenAI) and `POST /ai/receipt/scan` (0 owner LLM calls).
  7. **Encrypted BYOK at Rest:** `PUT /ai/credentials` stored AES-256-GCM ciphertext (`v1:...`) in `public.user_ai_credentials`, never embedding plaintext in DB or API response (`maskedPreview: "sk-p••••7766"`).
  8. **Strict Owner-Only RLS Matrix:** `anon` (`0`/revoked), Eduardo (`0`), and Monica (`0`) could NOT see the QA user's row in `public.user_ai_credentials`; only the QA owner saw their own `1` row.
  9. **SSRF Protection:** Blocked `http://169.254.169.254/latest/meta-data`, plain HTTP public host `http://ollama.public.example.com:11434`, and embedded credentials `http://user:pass@192.168.1.55:11434` with `HTTP 400`.
  10. **Direct LAN Ollama + Cleanup:** Normalized `http://192.168.1.55:11434/api/chat` -> `http://192.168.1.55:11434` (`direct_lan`), passed 1-tap test without dialing private IP from backend, and cleanly removed both credentials.

## Phase 3 — Defect Caught & Fixed During Live Verification
- **Caught:** Sending `PUT /user/profile` with `{ "role": "super_admin" }` stripped `role` via global `ValidationPipe({ whitelist: true })`, producing `{}` and causing `UserRepository.updateProfile` to execute an empty Supabase `.update({})` call (`HTTP 500`) instead of `HTTP 400`.
- **Root Cause Fix:** Added an empty-update guard in `src/services/user/user.service.ts` returning `400 BadRequestException('No valid profile fields were provided to update.')`, added regression test in `test/unit/ai-governance-byok.spec.ts`, and re-ran Phase 1 + Phase 2 from scratch (**11/11 PASS**).

## Zero-Leftover Teardown Proof
- Temporary QA auth user deleted (`e821c019-9ea5-4611-9e8c-65daa39e05e5`): `leftoverQaCredentials: 0`, `leftoverQaProfiles: 0`, `leftoverQaAuthUser: false` (`status: "CLEANED"`).
