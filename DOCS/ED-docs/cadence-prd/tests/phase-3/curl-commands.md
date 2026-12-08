# Phase 3 Live cURL Verification Reference

## 1. Security (401)
```bash
curl -i "$BASE_URL/settlements"
```

## 2. Internal Transfer Trigger & Self-Transfer Guard (Milestones 3.1 & 3.3)
```bash
curl -s -X POST "$BASE_URL/transactions" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_A>","transfer_to_account_id":"<ACC_B>","amount":40,"type":"transfer","date":"2026-12-08","scope":"private"}'

# Negative: Self-transfer -> 400
curl -i -X POST "$BASE_URL/transactions" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_A>","transfer_to_account_id":"<ACC_A>","amount":10,"type":"transfer","date":"2026-12-08"}'
```

## 3. Agreed Responsibility (£0 Debt) vs Reimbursable Split & Settlements (Milestone 3.2)
```bash
curl -s -X POST "$BASE_URL/settlements" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"from_user_id":"<MONICA_ID>","to_user_id":"<EDUARDO_ID>","amount":10,"note":"Settle QA"}'

curl -s -X DELETE "$BASE_URL/settlements?id=<SETTLEMENT_ID>" \
  -H "Authorization: Bearer $EDUARDO_JWT"
```

## 4. Joint Top-Up Calculator (Milestone 3.3)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/household/joint-topup" | jq .
```
