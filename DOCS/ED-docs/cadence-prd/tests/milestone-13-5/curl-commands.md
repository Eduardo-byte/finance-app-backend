# Milestone 13.5 — Repeatable `curl` Verification Commands

> **Base URL (local verification build):** `http://127.0.0.1:3979`  
> **Auth:** Export `$TOKEN` (Eduardo `super_admin` JWT) and `$PUBLIC_TOKEN` (isolated standard `'user'` JWT).

## 1. Unauthenticated Security Guard (`401`)

```bash
curl -i http://127.0.0.1:3979/ai/credentials
curl -i -X PUT http://127.0.0.1:3979/ai/credentials \
  -H 'Content-Type: application/json' \
  -d '{"provider":"openai","apiKey":"sk-test-1234567890"}'
curl -i -X POST http://127.0.0.1:3979/ai/credentials/test \
  -H 'Content-Type: application/json' \
  -d '{"provider":"openai"}'
curl -i -X DELETE http://127.0.0.1:3979/ai/credentials/openai
```

## 2. Role & Credentials Status (`super_admin` vs `'user'`)

```bash
curl -s http://127.0.0.1:3979/user/profile -H "Authorization: Bearer $TOKEN"
curl -s http://127.0.0.1:3979/ai/credentials -H "Authorization: Bearer $TOKEN"
curl -s http://127.0.0.1:3979/ai/credentials -H "Authorization: Bearer $PUBLIC_TOKEN"
```

## 3. Zero Diagnostic & Owner Quota Leakage (Public User)

```bash
# Should show openai.configured=false, gemini.configured=false, ollama.reachable=false, activeHost=null
curl -s http://127.0.0.1:3979/ai/models -H "Authorization: Bearer $PUBLIC_TOKEN"

# Should return HTTP 503 with plain-English BYOK / On-Device guidance (zero owner LLM spend)
curl -i -X POST http://127.0.0.1:3979/ai/chat \
  -H "Authorization: Bearer $PUBLIC_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"message":"How much did I spend this month?","provider":"auto"}'
```

## 4. Anti-Escalation Guard (`400`)

```bash
curl -i -X PUT http://127.0.0.1:3979/user/profile \
  -H "Authorization: Bearer $PUBLIC_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"role":"super_admin"}'
```

## 5. Encrypted BYOK Save, SSRF Guard, LAN Ollama Test & Delete

```bash
# Save encrypted OpenAI BYOK key (returns masked preview only)
curl -s -X PUT http://127.0.0.1:3979/ai/credentials \
  -H "Authorization: Bearer $PUBLIC_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"provider":"openai","apiKey":"sk-proj-example-key-99887766"}'

# SSRF block -> HTTP 400
curl -i -X PUT http://127.0.0.1:3979/ai/credentials \
  -H "Authorization: Bearer $PUBLIC_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"provider":"ollama","baseUrl":"http://169.254.169.254/latest/meta-data"}'

# Save LAN Personal Ollama URL -> connectionMode: "direct_lan"
curl -s -X PUT http://127.0.0.1:3979/ai/credentials \
  -H "Authorization: Bearer $PUBLIC_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"provider":"ollama","baseUrl":"http://192.168.1.55:11434"}'

# 1-Tap Test Connection
curl -s -X POST http://127.0.0.1:3979/ai/credentials/test \
  -H "Authorization: Bearer $PUBLIC_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"provider":"ollama"}'

# Remove keys
curl -s -X DELETE http://127.0.0.1:3979/ai/credentials/openai -H "Authorization: Bearer $PUBLIC_TOKEN"
curl -s -X DELETE http://127.0.0.1:3979/ai/credentials/ollama -H "Authorization: Bearer $PUBLIC_TOKEN"
```
