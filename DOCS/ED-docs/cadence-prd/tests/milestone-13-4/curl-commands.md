# Milestone 13.4 — Repeatable `curl` Verification Commands

Start the freshly compiled backend against Supabase Cloud on an isolated verification port:

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
npm run build
PORT=3979 node dist/main.js
```

Run the automated 7-check live multimodal vision, Draft Parity & cross-partner RLS verification script (uses local Mac Ollama `gemma4:latest` vision with `0` paid cloud spend):

```bash
VERIFY_API_URL=http://127.0.0.1:3979 node DOCS/ED-docs/cadence-prd/tests/milestone-13-4/run-milestone-13-4-live-verification.mjs
```

Manual `curl` checks (replace `$EDUARDO_JWT` with a Supabase access token):

```bash
# 1. Unauthenticated security guard -> HTTP 401
curl -i -X POST http://127.0.0.1:3979/ai/receipt/scan \
  -H "Content-Type: application/json" \
  -d '{"rawExtractionJson":"{\"merchant\":\"Tesco\",\"amount\":5.55}"}'

# 2. Zero-upload on-device vision JSON -> editable TransactionDraft (0 silent DB writes)
curl -i -X POST http://127.0.0.1:3979/ai/receipt/scan \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d '{"rawExtractionJson":"{\"merchant\":\"Tesco Express\",\"amount\":5.55,\"date\":\"09/12/2026\",\"categoryName\":\"Groceries\"}","note":"Split 50/50 with Monica","providerUsed":"on_device","modelUsed":"Gemini Nano 4 Full [TPU]"}'

# 3. Live multimodal vision scan of sample-uk-receipt.png via free local Mac Ollama
B64=$(base64 < DOCS/ED-docs/cadence-prd/tests/milestone-13-4/sample-uk-receipt.png | tr -d '\n')
curl -i -X POST http://127.0.0.1:3979/ai/receipt/scan \
  -H "Authorization: Bearer $EDUARDO_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"imageBase64\":\"$B64\",\"mimeType\":\"image/png\",\"provider\":\"auto\",\"providerOrder\":[\"ollama\"],\"strictProviderOrder\":true}"
```
