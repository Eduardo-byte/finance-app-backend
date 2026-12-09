# Security Policy — Cadence Backend (`finance-app-backend`)

## Security Architecture

- **PostgreSQL Row-Level Security (RLS) by Default:** Every request uses a request-scoped Supabase client (`src/db/supabase.service.ts`) authenticated with the caller's Bearer JWT. A fail-closed guard explicitly rejects `sb_secret_*` keys and `service_role` JWTs from ever entering request-scoped queries.
- **Role Governance & Anti-Escalation:** `public.profiles.role` (`super_admin` vs `user`) is protected at both the NestJS DTO layer and a PostgreSQL `BEFORE INSERT OR UPDATE` trigger (`ERRCODE 42501`). Server-hosted AI keys and owner Ollama hosts are restricted strictly to `super_admin`.
- **Encrypted BYOK Credentials:** User-supplied AI API keys in `public.user_ai_credentials` use strictly owner-only RLS (`auth.uid() = user_id`, `REVOKE ALL FROM anon`) and are encrypted at rest with **AES-256-GCM** (`AI_CREDENTIALS_ENCRYPTION_KEY`), never logged, and never returned in plaintext after save.
- **SSRF Protection:** Personal Ollama URLs are validated by `src/ai/core/ollama-url-guard.ts`, blocking cloud metadata/link-local IPs (`169.254.169.254`, `0.0.0.0`), CGNAT ranges, embedded credentials, and plain HTTP public hosts, with DNS resolution checks prior to backend HTTPS requests.
- **HTTP Hardening & Rate Limiting:** `helmet` HTTP security headers, mobile-first CORS (blocking unauthorized cross-origin browser requests), global `AllExceptionsFilter` (sanitizing unhandled `500` responses), and `@nestjs/throttler` rate limiting (`100 req/min` global, strict brute-force limits on `/auth/*`, and `20 req/min` on `/ai/*`).
- **Self-Hosting Lockdown:** Set `ALLOW_PUBLIC_SIGNUP=false` in production environment variables (and disable public signup in Supabase Auth settings) to lock down private personal deployments.
- **Integer-Pence Financial Integrity:** All financial calculations run deterministically in integer minor units (`bigint` pence) and `Date.UTC` date windows; AI Copilot mutations always require explicit human confirmation (`POST /ai/confirm-action`).

## Secret Hygiene
Never commit `.env`, API keys, JWT secrets, or personal financial statements. Use environment variables managed by your hosting platform (e.g. Render Environment Variables).

## Reporting a Vulnerability
If you discover a security vulnerability, please do not open a public issue with exploit details. Contact the repository maintainer privately via GitHub security advisories.
