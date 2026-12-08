# Phase 4 Live cURL Verification Reference

## 1. Security (401)
```bash
curl -i "$BASE_URL/income-sources"
curl -i "$BASE_URL/temporary-budgets"
curl -i "$BASE_URL/dashboard/summary"
```

## 2. Payday Cycle & Income Sources (Milestone 4.1)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/income-sources/cycle?mode=payday" | jq .
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/income-sources" | jq .

# Negative: negative amount -> 400
curl -i -X POST "$BASE_URL/income-sources" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"name":"Bad Income","expected_amount":-50,"payday_day":25}'
```

## 3. Holiday Override Planner — PRD Section 19 Exact Scenario (Milestone 4.2)
```bash
curl -s -X POST "$BASE_URL/temporary-budgets" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"name":"Algarve Holiday","cycle_start":"2027-08-01","cycle_end":"2027-08-31","expected_income_override":2440,"fixed_commitments_override":866.73,"savings_contribution":500,"safety_buffer":100,"items":[{"label":"Groceries & Nappies","item_kind":"override_expense","planned_amount":270,"replaces_standard_category":true},{"label":"Fuel","item_kind":"override_expense","planned_amount":40,"replaces_standard_category":true},{"label":"Other planned","item_kind":"override_expense","planned_amount":50,"replaces_standard_category":false}]}'

curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/temporary-budgets/<PLAN_ID>/affordability" | jq .
```

## 4. Safe-to-Spend v2 Dual Cycle & View Isolation (Milestone 4.3)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/dashboard/summary?showAiInsights=false&view=personal&cycle=payday" | jq '{viewMode,cycleMode:.cycleWindow.cycleMode,safeToSpendToday,availableCashToday,committedBeforePayday}'
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/dashboard/summary?showAiInsights=false&view=household&cycle=payday" | jq '{viewMode,safeToSpendToday,partnerDebt}'
```
