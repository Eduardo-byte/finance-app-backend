# Milestone 11.1B — Reproducible Local Ollama Verification `curl` Commands

> Replace `<BASE_URL>` (e.g. `http://127.0.0.1:3020`) and `<EDUARDO_JWT>` with a live Supabase access token. Never commit raw tokens.

### 1. Security Negative — Unauthenticated AI Routes (`401`)
```bash
curl -i "<BASE_URL>/ai/models"
curl -i -X POST "<BASE_URL>/ai/chat" -H "Content-Type: application/json" -d '{"message":"hello"}'
```

### 2. DTO Negative — Empty Message (`400`)
```bash
curl -i -X POST "<BASE_URL>/ai/chat" \
  -H "Authorization: Bearer <EDUARDO_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"message":"","provider":"ollama","model":"gemma4:latest"}'
```

### 3. Installed-First Local Ollama Model Discovery (`200`)
```bash
curl -s "<BASE_URL>/ai/models" \
  -H "Authorization: Bearer <EDUARDO_JWT>" | jq '.providers.ollama, [.models[] | select(.provider=="ollama") | {model, available}]'
```

### 4. Honest Explicit Uninstalled Model Selection (`503`, Zero Raw `500`)
```bash
curl -i -X POST "<BASE_URL>/ai/chat" \
  -H "Authorization: Bearer <EDUARDO_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"message":"hello","history":[],"provider":"ollama","model":"gemma4:e4b"}'
```

### 5. Direct Installed Local Model (`gemma4:latest`) Greeting (`201`, Non-Empty Reply)
```bash
curl -s -X POST "<BASE_URL>/ai/chat" \
  -H "Authorization: Bearer <EDUARDO_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"message":"hello","history":[],"provider":"ollama","model":"gemma4:latest"}' | jq '{providerUsed, modelUsed, reply}'
```

### 6. Auto / Default Local Ollama Fallback (`201`)
```bash
curl -s -X POST "<BASE_URL>/ai/chat" \
  -H "Authorization: Bearer <EDUARDO_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"message":"Say hi in one short sentence.","history":[],"provider":"ollama","model":"default"}' | jq '{providerUsed, modelUsed, reply}'
```

### 7. Live GBP Financial Query via `gemma4:latest` (`201`, Exact GBP Balances)
```bash
curl -s -X POST "<BASE_URL>/ai/chat" \
  -H "Authorization: Bearer <EDUARDO_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"message":"What are my bank account balances and total net worth in GBP?","history":[],"provider":"ollama","model":"gemma4:latest"}' | jq '{providerUsed, modelUsed, reply}'
```

### 8. Apple MLX Local Models (`gemma4:12b` & `qwen3.5:4b`) Within 120s Timeout (`201`)
```bash
curl -s -X POST "<BASE_URL>/ai/chat" \
  -H "Authorization: Bearer <EDUARDO_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"message":"Hello there, what can you help me with in Cadence?","history":[],"provider":"ollama","model":"gemma4:12b"}' | jq '{providerUsed, modelUsed, reply}'

curl -s -X POST "<BASE_URL>/ai/chat" \
  -H "Authorization: Bearer <EDUARDO_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"message":"Hello there, what can you do for me?","history":[],"provider":"ollama","model":"qwen3.5:4b"}' | jq '{providerUsed, modelUsed, reply}'
```
