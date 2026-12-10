# Milestone 15.1 — Repeatable Live `curl` Verification Commands

Set `BASE_URL` (e.g. `http://127.0.0.1:3979`) and `TOKEN` (a valid Supabase user JWT for a `super_admin` QA account):

```bash
export BASE_URL="http://127.0.0.1:3979"
export TOKEN="<your-qa-supabase-jwt>"
```

## 1. Health Check (Expected: `200 OK`)

```bash
curl -i "$BASE_URL/health"
```

## 2. Negative Security Checks — Unauthenticated Access (Expected: `401 Unauthorized`)

```bash
curl -i "$BASE_URL/ai/models"

curl -i -X POST "$BASE_URL/ai/chat" \
  -H "Content-Type: application/json" \
  -d '{"message":"Hello","history":[]}'
```

## 3. Model Discovery — Verify Mac Ollama Default is `gemma4:latest` (Expected: `200 OK`)

```bash
curl -s "$BASE_URL/ai/models" \
  -H "Authorization: Bearer $TOKEN" | jq '{
    ollamaDefault: .providers.ollama.defaultModel,
    ollamaReachable: .providers.ollama.reachable,
    installedModels: .providers.ollama.installedModels,
    firstOllama: (.models | map(select(.provider == "ollama")) | .[0])
  }'
```

Expected:
- `ollamaDefault`: `"gemma4:latest"`
- `ollamaReachable`: `true`
- `firstOllama.id`: `"ollama-gemma4-latest"` (`isDefault: true`, `available: true`)

## 4. Live Local Ollama Chat — Default Model Resolves to `gemma4:latest` (Expected: `201 Created`)

```bash
curl -s -X POST "$BASE_URL/ai/chat" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"Reply in one short sentence greeting me in GBP.","history":[],"provider":"ollama"}' | jq '{
    providerUsed,
    modelUsed,
    reply
  }'
```

Expected:
- `providerUsed`: `"ollama"`
- `modelUsed`: `"gemma4:latest"`
- Non-empty GBP reply string.

## 5. Negative Missing-Model Check (Expected: `503 Service Unavailable`)

```bash
curl -i -X POST "$BASE_URL/ai/chat" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"Hello","history":[],"provider":"ollama","model":"nonexistent-model:99b"}'
```

Expected: `503` with an honest message listing the installed models on the Mac Ollama host.
