# Phase 10 (`Milestones 10.1–10.5`) — `curl` Reference

Run against the local compiled NestJS backend (`API_URL=http://127.0.0.1:3979`) with a valid Supabase JWT for Eduardo (`EDUARDO_TOKEN=...`) and Monica (`MONICA_TOKEN=...`).

---

### 1. Security — Unauthenticated Negative Checks (`401 Unauthorized`)
```bash
curl -i http://127.0.0.1:3979/dashboard/summary
curl -i http://127.0.0.1:3979/alerts
curl -i http://127.0.0.1:3979/household
curl -i http://127.0.0.1:3979/savings/resilience
```

### 2. Milestone 10.1 — Dashboard Cockpit v2 (Personal vs Household + Invalid View `400`)
```bash
# Personal view (5 Safe-to-Spend metrics + expandable breakdown + Debt + Emergency Fund)
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" \
  "http://127.0.0.1:3979/dashboard/summary?showAiInsights=false&view=personal" | jq '{safeToSpendToday, availableCashToday, committedBeforePayday, projectedBeforePayday, projectedAfterPayday, breakdownCount: (.safeToSpendBreakdown|length), emergencyFundMonths, partnerDebt}'

# Household view
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" \
  "http://127.0.0.1:3979/dashboard/summary?showAiInsights=false&view=household" | jq '{viewMode, safeToSpendToday, partnerDebt}'

# Negative check: invalid view (400 Bad Request)
curl -i -H "Authorization: Bearer $EDUARDO_TOKEN" \
  "http://127.0.0.1:3979/dashboard/summary?view=invalid"
```

### 3. Milestone 10.1 — Calm Alerts, Household & Joint Top-Up
```bash
# Active calm alerts
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" \
  "http://127.0.0.1:3979/alerts?view=personal" | jq '{counts, firstAlert: .alerts[0].title}'

# Household status & Joint Top-Up
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" http://127.0.0.1:3979/household | jq .
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" http://127.0.0.1:3979/household/joint-topup | jq '{totalJointBalance, totalJointRecurringMonthly, recommendedTotalTopUp}'

# Negative check: zero-amount settlement (400 Bad Request)
curl -i -X POST http://127.0.0.1:3979/settlements \
  -H "Authorization: Bearer $EDUARDO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"amount": 0}'
```

### 4. Milestone 10.2 — Payday Cycle & Calm Alert Preferences
```bash
# Read profile & alert preferences
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" http://127.0.0.1:3979/user/profile | jq '{first_name, payday_day, minimum_safe_buffer, payday_weekend_adjustment, reporting_cycle_mode}'
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" http://127.0.0.1:3979/alerts/preferences | jq .

# Negative checks (400 Bad Request)
curl -i -X PUT http://127.0.0.1:3979/user/profile \
  -H "Authorization: Bearer $EDUARDO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"payday_day": 99}'

curl -i -X PUT http://127.0.0.1:3979/alerts/preferences \
  -H "Authorization: Bearer $EDUARDO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"promo_expiry_notice_days": []}'
```

### 5. Milestone 10.3 — Accounts & Categories Metadata + Negative DTO Checks
```bash
# List accounts with purpose, institution, Safe-to-Spend & joint flags
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" http://127.0.0.1:3979/accounts | jq '.[] | {name, account_purpose, institution, is_joint, included_in_safe_to_spend, balance}'

# Negative check: invalid account_purpose (400 Bad Request)
curl -i -X POST http://127.0.0.1:3979/accounts \
  -H "Authorization: Bearer $EDUARDO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name": "Invalid", "type": "bank", "balance": 10, "account_purpose": "crypto"}'

# Negative check: invalid category type & default_expense_kind (400 Bad Request)
curl -i -X POST http://127.0.0.1:3979/categories \
  -H "Authorization: Bearer $EDUARDO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name": "Invalid", "type": "transfer"}'
```

### 6. Milestone 10.4 — Month-Scoped Budgets, `409 Conflict` Duplicate Guard & Holiday Planner
```bash
# Strictly month-isolated budgets
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" "http://127.0.0.1:3979/budgets?month=12&year=2026" | jq '.[] | {category: .categories.name, month, year, amount, is_shared, expense_kind}'
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" "http://127.0.0.1:3979/budgets?month=11&year=2026" | jq 'length'

# Negative check: duplicate budget in same month (409 Conflict)
curl -i -X POST http://127.0.0.1:3979/budgets \
  -H "Authorization: Bearer $EDUARDO_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"category_id\": \"$EXISTING_DEC_CATEGORY_ID\", \"amount\": 100, \"month\": 12, \"year\": 2026}"

# Holiday Override Plans & Affordability (standardBudgetsModified: false)
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" http://127.0.0.1:3979/temporary-budgets | jq '.[] | {id, name, status, itemCount: (.items|length)}'
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" "http://127.0.0.1:3979/temporary-budgets/$PLAN_ID/affordability" | jq '{availableHolidayBudget, plannedHolidayExpenses, remainingHolidayHeadroom, isAffordable, standardBudgetsModified}'
```

### 7. Milestone 10.5 — Savings Resilience, Contribution History & RLS Privacy Check
```bash
# Personal vs Household Resilience
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" "http://127.0.0.1:3979/savings/resilience?view=personal" | jq '{emergencyFundCoverageMonths, protectedSavings, allocatedSavings, unallocatedSavings, totalSavings, actualNetMonthlySavings}'
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" "http://127.0.0.1:3979/savings/resilience?view=household" | jq '{emergencyFundCoverageMonths, totalSavings}'

# Contribution history
curl -s -H "Authorization: Bearer $EDUARDO_TOKEN" "http://127.0.0.1:3979/savings/$GOAL_ID/contributions" | jq .

# RLS Privacy Shield: Monica must see 0 rows matching Eduardo's private transaction
curl -s -H "Authorization: Bearer $MONICA_TOKEN" "http://127.0.0.1:3979/transactions?month=12&year=2026" | jq '[.[] | select(.note | tostring | contains("Secret Anniversary Gift"))] | length'
# Expected: 0
```
