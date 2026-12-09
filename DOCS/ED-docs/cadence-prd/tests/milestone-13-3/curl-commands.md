# Milestone 13.3 — Repeatable `curl` Verification Commands

Start the freshly compiled backend against Supabase Cloud on an isolated verification port:

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm run build
PORT=3979 node dist/main.js
```

Run the automated 12-check HTTP + cross-partner RLS verification script (includes zero-leftover teardown):

```bash
VERIFY_API_URL=http://127.0.0.1:3979 node DOCS/ED-docs/cadence-prd/tests/milestone-13-3/run-milestone-13-3-live-verification.mjs
```

Manual `curl` checks (replace `$EDUARDO_JWT` with a Supabase access token):

```bash
# 1. Unauthenticated security guard -> HTTP 401
curl -i -X POST http://127.0.0.1:3979/ai/local/context \
  -H "Content-Type: application/json" \
  -d '{"includeDashboardSummary":true}'

# 2. Fetch privacy-safe RLS financial context for on-device inference (0 cloud LLM spend)
curl -i -X POST http://127.0.0.1:3979/ai/local/context \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d '{"includeDashboardSummary":true,"requestedTools":[{"type":"get_debts","parameters":{"view":"personal"}}]}'

# 3. Interpret a raw phone-LLM mutation into an editable AiActionDraft (0 silent DB writes)
curl -i -X POST http://127.0.0.1:3979/ai/local/interpret \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d '{"rawResponse":"{\"reply\":\"Prepared £18.75 groceries expense.\",\"actions\":[{\"type\":\"create_transaction\",\"parameters\":{\"amount\":18.75,\"type\":\"expense\",\"category_name\":\"Groceries\",\"note\":\"Tesco\"}}]}","providerUsed":"on_device","modelUsed":"Gemma 4 E4B (Phone)"}'

# 4. Strict segment routing guard (never silently bills OpenAI/Gemini) -> HTTP 503
curl -i -X POST http://127.0.0.1:3979/ai/chat \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d '{"message":"Routing guard check","history":[],"provider":"auto","model":"default","providerOrder":["on_device"],"strictProviderOrder":true}'
```
