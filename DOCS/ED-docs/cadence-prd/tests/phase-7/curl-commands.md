# Phase 7 Live cURL Verification Reference

## 1. Security (401)
```bash
curl -i "$BASE_URL/savings/resilience"
curl -i "$BASE_URL/forecast"
curl -i "$BASE_URL/scenarios"
```

## 2. Savings Resilience & Internal Transfer Contributions (Milestone 7.1)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/savings/resilience?view=personal" | jq .
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/savings/resilience?view=household" | jq .
```

## 3. 24-Month Deterministic Cash Flow Forecast (Milestone 7.2)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/forecast?months=24&mode=optimistic&view=personal" | jq .endingSnapshot
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/forecast?months=24&mode=expected&view=personal" | jq .endingSnapshot
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/forecast?months=24&mode=conservative&view=personal" | jq .endingSnapshot
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/forecast?months=24&mode=expected&view=household" | jq .endingSnapshot

# Negative: invalid mode -> 400
curl -i -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/forecast?months=24&mode=wild_guess"
```

## 4. Isolated What-If Scenario Simulator (Milestone 7.3)
```bash
curl -s -X POST "$BASE_URL/scenarios" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"name":"New Sofa","scenario_type":"purchase","assumptions_mode":"expected","owner_scope":"personal","parameters":{"total_cost_minor":90000,"start_date":"2027-02-01"}}'

curl -s -X POST "$BASE_URL/scenarios/simulate" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"scenario_id":"<SCENARIO_ID>","view":"personal","mode":"expected","months":24}' | jq '{baseline:.baseline.endingSnapshot,scenario:.scenario.endingSnapshot}'
```
