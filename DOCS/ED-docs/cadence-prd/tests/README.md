# Cadence Backend — Master PRD Proof-of-Work Evidence Index (Phases 0–13.5)

- **Updated:** 2026-12-09
- **Branch:** `feat/13.5-super-admin-ai-governance-byok (branched off develop)`
- **Completed PRD Scope Covered:** **49 / 49 completed backend-verified milestones** (`Phases 0–10` + `Milestone 11.1` + `Milestone 11.1B` + `Milestone 13.2` + `Milestone 13.3` + `Milestone 13.4` + `Milestone 13.5`)
- **Automated Static & Unit Gate:** ESLint `0/0` · `nest build` clean · Jest **44/44 suites (327/327 tests)** in both UTC & `TZ=Europe/London`
- **Live HTTP + Supabase Cloud RLS + Local Ollama Gate:** **`213/213` live checks PASSED (`0` failed, `0` leftover QA records, `0` unintended external cloud AI calls)**

---

## Per-Phase Proof-of-Work Evidence Matrix

| Phase Folder | PRD Milestones | Live Checks | Teardown | Artifacts |
| :--- | :--- | :---: | :---: | :--- |
| **phase-0-to-2** | Milestones 0.1–0.6, 1.1–1.3, 2.1–2.3 | `22/22` PASS | `CLEANED` | [Evidence](./phase-0-to-2/phase-0-to-2-evidence.md) · [Runner](./phase-0-to-2/run-phase-0-to-2-live-verification.mjs) · [cURL](./phase-0-to-2/curl-commands.md) · [JSON](./phase-0-to-2/phase-0-to-2-live-verification-output.json) |
| **phase-3** | Milestones 3.1–3.3 | `9/9` PASS | `CLEANED` | [Evidence](./phase-3/phase-3-evidence.md) · [Runner](./phase-3/run-phase-3-live-verification.mjs) · [cURL](./phase-3/curl-commands.md) · [JSON](./phase-3/phase-3-live-verification-output.json) |
| **phase-4** | Milestones 4.1–4.3 | `16/16` PASS | `CLEANED` | [Evidence](./phase-4/phase-4-evidence.md) · [Runner](./phase-4/run-phase-4-live-verification.mjs) · [cURL](./phase-4/curl-commands.md) · [JSON](./phase-4/phase-4-live-verification-output.json) |
| **phase-5** | Milestones 5.1–5.3 | `13/13` PASS | `CLEANED` | [Evidence](./phase-5/phase-5-evidence.md) · [Runner](./phase-5/run-phase-5-live-verification.mjs) · [cURL](./phase-5/curl-commands.md) · [JSON](./phase-5/phase-5-live-verification-output.json) |
| **phase-6** | Milestones 6.1–6.3 | `13/13` PASS | `CLEANED` | [Evidence](./phase-6/phase-6-evidence.md) · [Runner](./phase-6/run-phase-6-live-verification.mjs) · [cURL](./phase-6/curl-commands.md) · [JSON](./phase-6/phase-6-live-verification-output.json) |
| **phase-7** | Milestones 7.1–7.3 | `14/14` PASS | `CLEANED` | [Evidence](./phase-7/phase-7-evidence.md) · [Runner](./phase-7/run-phase-7-live-verification.mjs) · [cURL](./phase-7/curl-commands.md) · [JSON](./phase-7/phase-7-live-verification-output.json) |
| **phase-8** | Milestones 8.1–8.3 | `13/13` PASS | `CLEANED` | [Evidence](./phase-8/phase-8-evidence.md) · [Runner](./phase-8/run-phase-8-live-verification.mjs) · [cURL](./phase-8/curl-commands.md) · [JSON](./phase-8/phase-8-live-verification-output.json) |
| **phase-9** | Milestones 9.1–9.2 | `13/13` PASS | `CLEANED` | [Evidence](./phase-9/phase-9-evidence.md) · [Runner](./phase-9/run-phase-9-live-verification.mjs) · [cURL](./phase-9/curl-commands.md) · [JSON](./phase-9/phase-9-live-verification-output.json) |
| **phase-9b** | Milestones 9B.1–9B.5 | `9/9` PASS | `CLEANED` | [Evidence](./phase-9b/phase-9b-evidence.md) · [Runner](./phase-9b/run-phase-9b-live-verification.mjs) · [cURL](./phase-9b/curl-commands.md) · [JSON](./phase-9b/phase-9b-live-verification-output.json) |
| **phase-10** | Milestones 10.1–10.5 | `38/38` PASS | `CLEANED` | [Evidence](./phase-10/phase-10-evidence.md) · [Runner](./phase-10/run-phase-10-live-verification.mjs) · [cURL](./phase-10/curl-commands.md) · [JSON](./phase-10/phase-10-live-verification-output.json) |
| **milestone-11-1b** | Milestone 11.1B (Local Ollama Reliability, MLX/num_ctx, Honest 503 & 120s Timeout) | `10/10` PASS | `CLEANED` | [Evidence](./milestone-11-1b/milestone-11-1b-evidence.md) · [Runner](./milestone-11-1b/run-milestone-11-1b-live-verification.mjs) · [cURL](./milestone-11-1b/curl-commands.md) · [JSON](./milestone-11-1b/milestone-11-1b-live-verification-output.json) |
| **milestone-13-2** | Milestone 13.2 (4-Provider AI Order `on_device` vs `ollama`, `ai_local_only`, `ai_tier_models` JSONB & Cross-Partner RLS Isolation) | `13/13` PASS | `CLEANED` | [Evidence](./milestone-13-2/milestone-13-2-evidence.md) · [Runner](./milestone-13-2/run-milestone-13-2-live-verification.mjs) · [cURL](./milestone-13-2/curl-commands.md) · [JSON](./milestone-13-2/milestone-13-2-live-verification-output.json) |
| **milestone-13-3** | Milestone 13.3 (RLS-Safe `/ai/local/context` & `/ai/local/interpret`, 100% Rule F17 Draft Interception, Strict Hybrid Segment Routing & Clean `503` Local Only Guard) | `12/12` PASS | `CLEANED` | [Evidence](./milestone-13-3/milestone-13-3-evidence.md) · [Runner](./milestone-13-3/run-milestone-13-3-live-verification.mjs) · [cURL](./milestone-13-3/curl-commands.md) · [JSON](./milestone-13-3/milestone-13-3-live-verification-output.json) |
| **milestone-13-4** | Milestone 13.4 (Multimodal Receipt Vision `POST /ai/receipt/scan` via Mac Ollama Gemma 4, Gemini 3.8 Flash, OpenAI & Zero-Upload On-Device JSON → `TransactionDraft` + Cross-Partner RLS) | `7/7` PASS | `CLEANED` | [Evidence](./milestone-13-4/milestone-13-4-evidence.md) · [Runner](./milestone-13-4/run-milestone-13-4-live-verification.mjs) · [cURL](./milestone-13-4/curl-commands.md) · [JSON](./milestone-13-4/milestone-13-4-live-verification-output.json) |
| **milestone-13-5** | Milestone 13.5 (Public Multi-User AI Governance, `profiles.role` Anti-Escalation Trigger, AES-256-GCM BYOK `user_ai_credentials` Owner-Only RLS, SSRF-Safe Personal Ollama & Zero Owner Quota Leakage) | `11/11` PASS | `CLEANED` | [Evidence](./milestone-13-5/milestone-13-5-evidence.md) · [Runner](./milestone-13-5/run-milestone-13-5-live-verification.mjs) · [cURL](./milestone-13-5/curl-commands.md) · [JSON](./milestone-13-5/milestone-13-5-live-verification-output.json) |

---

## How to Re-Run Any Phase Live

Each verification script is self-contained (boots local compiled `dist/main.js` on isolated port `3979`, authenticates Eduardo & Monica against live Supabase Cloud, runs happy + negative + RLS checks, deletes all temporary QA rows, and verifies `0 leftover`):

```bash
npm run build
node docs/ED-docs/cadence-prd/tests/phase-10/run-phase-10-live-verification.mjs
```

Shared harness: [`_lib/live-harness.mjs`](./_lib/live-harness.mjs) · Protocol: [`docs/verification-protocol.md`](../../../verification-protocol.md)
