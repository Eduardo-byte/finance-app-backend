# Phase 0–2 (Part A) Live cURL Verification Reference

Replace `$BASE_URL` (default `http://127.0.0.1:3979`), `$EDUARDO_JWT`, and `$MONICA_JWT` with active local session tokens.

## 1. Public Health & Keep-Alive (Milestone 1.2)
```bash
curl -i "$BASE_URL/health"
curl -i "$BASE_URL/health/db"
```

## 2. Security: 401 Unauthenticated & Removed Dead Route (Milestone 1.1)
```bash
curl -i "$BASE_URL/accounts"
curl -i "$BASE_URL/transactions"
curl -i "$BASE_URL/household"
curl -i "$BASE_URL/analytics"
curl -i -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/all"   # Expected: 404
```

## 3. Canonical Household Sync & Couples Private Scope Shield (Milestones 2.1–2.2)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/household" | jq .
curl -s -H "Authorization: Bearer $MONICA_JWT"  "$BASE_URL/household" | jq .
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/transactions?month=12&year=2026" | jq .
curl -s -H "Authorization: Bearer $MONICA_JWT"  "$BASE_URL/transactions?month=12&year=2026" | jq .
```

## 4. Atomic 50/50 Odd-Penny Split (£10.01 -> 501p/500p), Refund & Negative 400 (Milestone 2.3)
```bash
curl -s -X POST "$BASE_URL/transactions" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_ID>","category_id":"<CAT_ID>","amount":10.01,"type":"expense","date":"2026-12-08","scope":"shared","responsibility_type":"reimbursable_split","allocation_mode":"equal_split"}'

curl -s -X POST "$BASE_URL/transactions" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_ID>","category_id":"<CAT_ID>","amount":10.01,"type":"refund","date":"2026-12-08","scope":"shared","responsibility_type":"personal","allocation_mode":"mine"}'

# Negative: Invalid transaction type -> 400
curl -i -X POST "$BASE_URL/transactions" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_ID>","amount":5,"type":"crypto_swap","date":"2026-12-08"}'
```

## 5. Analytics Filter Modes Baseline (Milestone 0.5)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/analytics?month=12&year=2026&filter=my_share" | jq .summary
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/analytics?month=12&year=2026&filter=household" | jq .summary
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/analytics?month=12&year=2026&filter=combined" | jq .summary
```
