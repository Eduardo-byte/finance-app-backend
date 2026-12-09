# Milestone 13.2 — Repeatable `curl` Verification Commands

Base URL (isolated local verification server): `http://127.0.0.1:3979`

## 1. Unauthenticated Guard (`401`)
```bash
curl -i http://127.0.0.1:3979/ai/models
curl -i -X PUT http://127.0.0.1:3979/user/profile \
  -H "Content-Type: application/json" \
  -d '{"ai_local_only":true}'
```

## 2. Discover 4-Provider Presets & Catalog (`200`)
```bash
curl -s http://127.0.0.1:3979/ai/models \
  -H "Authorization: Bearer $EDUARDO_JWT" | jq '{defaultProviderOrder, presets: [.providerOrderPresets[].id]}'
```

## 3. Persist Phone First + Local Only + Per-Tier Models (`200`)
```bash
curl -s -X PUT http://127.0.0.1:3979/user/profile \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "ai_provider_order": ["on_device", "ollama", "openai", "gemini"],
    "ai_local_only": true,
    "ai_tier_models": {
      "on_device": "gemma-4-e4b",
      "ollama": "gemma4:12b",
      "openai": "gpt-5.4-pro",
      "gemini": "gemini-4-neon"
    }
  }' | jq '{ai_provider_order, ai_local_only, ai_tier_models}'
```

## 4. Negative Validation (`400`)
```bash
curl -i -X PUT http://127.0.0.1:3979/user/profile \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d '{"ai_provider_order":["anthropic","openai"]}'

curl -i -X PUT http://127.0.0.1:3979/user/profile \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d '{"ai_tier_models":{"unknown_tier":"foo"}}'
```
