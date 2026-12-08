# Phase 8 Live cURL Verification Reference

## 1. Security (401) & Invalid Institution Guard (400)
```bash
curl -i "$BASE_URL/imports"

curl -i -X POST "$BASE_URL/imports/parse" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_ID>","institution":"unknown_bank","file_name":"bad.csv","file_format":"csv","csv_text":"a,b,c"}'
```

## 2. Parse UK Bank CSVs (HSBC / Chase / Revolut — Local-Only Node Engine)
```bash
# Chase UK CSV (skips Declined rows & reconciles balance diff = 0p)
curl -s -X POST "$BASE_URL/imports/parse" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_ID>","institution":"chase","file_name":"chase-aug.csv","file_format":"csv","csv_text":"Date,Transaction Description,Transaction Type,Amount (GBP),Currency,Balance\n2026-08-02,Interest Paid,Interest,8.42,GBP,1508.42\n2026-08-04,Tesco Express,Purchase,-24.50,GBP,1483.92\n2026-08-05,Failed Merchant,Declined,-99.00,GBP,1483.92"}' | jq .

# Review queue edit & cleanup
curl -s -X PATCH "$BASE_URL/imports/<IMPORT_ID>/rows/<ROW_ID>" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"merchant_normalized":"Chase Savings Interest","row_status":"ready"}'

curl -s -X DELETE "$BASE_URL/imports/<IMPORT_ID>" -H "Authorization: Bearer $EDUARDO_JWT"
```
