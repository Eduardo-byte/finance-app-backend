# Phase 9B (Part B2) Live cURL Verification Reference

## 1. Security (401)
```bash
curl -i "$BASE_URL/ai/models"
curl -i -X POST "$BASE_URL/ai/confirm-action" -H "Content-Type: application/json" -d '{}'
curl -i -X POST "$BASE_URL/ai/chat" -H "Content-Type: application/json" -d '{}'
```

## 2. Active Model Discovery & Provider Priority Presets (Milestone 9B.1)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/ai/models" | jq '{defaultProviderOrder,ollama:.providers.ollama,modelCount:(.models|length)}'
```

## 3. Cloud AI Preferences in Supabase public.profiles (Milestone 9B.4)
```bash
curl -s -X PUT "$BASE_URL/user/profile" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"ai_provider_order":["openai","gemini","ollama"],"selected_ai_model_id":"auto","show_ai_insights":true}' | jq '{ai_provider_order,selected_ai_model_id,show_ai_insights}'
```

## 4. Universal Draft Confirmation — 1:1 Service Parity & 409 Guard (Milestones 9B.3 & 9B.5)
```bash
# Negative: unsupported actionType -> 400
curl -i -X POST "$BASE_URL/ai/confirm-action" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"actionType":"unknown_magic_action","payload":{}}'

# Happy: create_account through real AccountsService
curl -s -X POST "$BASE_URL/ai/confirm-action" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"actionType":"create_account","domain":"accounts","riskLevel":"normal","needsConfirmation":true,"payload":{"name":"QA AI Account","type":"savings","balance":75,"account_purpose":"savings","included_in_safe_to_spend":false,"institution":"monzo"}}'

# Negative: duplicate create_budget -> 409 Conflict
curl -i -X POST "$BASE_URL/ai/confirm-action" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"actionType":"create_budget","domain":"budgets","riskLevel":"normal","payload":{"category_id":"<EXISTING_DEC_CAT_ID>","amount":120,"month":12,"year":2026}}'
```
