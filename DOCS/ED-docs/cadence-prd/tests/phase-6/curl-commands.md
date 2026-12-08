# Phase 6 Live cURL Verification Reference

## 1. Security (401)
```bash
curl -i "$BASE_URL/debts"
curl -i "$BASE_URL/debts/summary"
```

## 2. Debt Portfolio Summary & CRUD (Milestones 6.1–6.2)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/debts/summary?view=personal" | jq .
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/debts/summary?view=household" | jq .

# Negative: invalid view -> 400
curl -i -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/debts/summary?view=invalid"

# Record payment & mark paid off
curl -s -X POST "$BASE_URL/debts/<DEBT_ID>/payments" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"amount":200,"payment_kind":"overpayment","payment_date":"2026-12-08","create_transaction":false}'

curl -s -X POST "$BASE_URL/debts/<DEBT_ID>/mark-paid" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"payment_date":"2026-12-08","record_final_payment":true}'
```

## 3. Deterministic 0% Balance Transfer Simulator (Milestone 6.3)
```bash
curl -s -X POST "$BASE_URL/debts/simulate-balance-transfer" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"creditor":"Barclaycard 0%","outstanding_balance":2000,"current_apr_percent":24.9,"current_monthly_payment":150,"transfer_fee_percent":3.0,"new_promo_apr_percent":0,"new_promo_months":18,"post_promo_apr_percent":24.9}' | jq '{mutatedRealData,transferFee:.comparisons.balanceTransfer.transferFee,unconfirmedAssumptions}'
```
