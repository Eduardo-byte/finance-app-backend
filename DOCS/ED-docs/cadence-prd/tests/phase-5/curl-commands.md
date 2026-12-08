# Phase 5 Live cURL Verification Reference

## 1. Security (401)
```bash
curl -i "$BASE_URL/calendar/events"
curl -i "$BASE_URL/calendar/projection"
```

## 2. Materialized Events & Planned Event Lifecycle (Milestones 5.1–5.2)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/calendar/events?from=2026-12-01&to=2026-12-31&view=personal&include_materialized=true" | jq .

curl -s -X POST "$BASE_URL/calendar/events" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"account_id":"<ACC_ID>","title":"Car Service","event_type":"one_off","direction":"outflow","amount":15,"due_date":"2026-12-22","status":"planned","scope":"private"}'

# Reconcile 1-to-1 with a posted transaction
curl -s -X POST "$BASE_URL/calendar/events/<EVENT_ID>/reconcile" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"create_transaction":true,"account_id":"<ACC_ID>","amount":15,"date":"2026-12-08"}'
```

## 3. Daily Projected Balance Engine & Negative Range Guard (Milestone 5.3)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/calendar/projection?from=2026-12-01&to=2026-12-31&view=personal" | jq '{openingBalance,lowestBalance,daysCount:(.days|length)}'

# Negative: inverted date range -> 400
curl -i -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/calendar/projection?from=2026-12-31&to=2026-12-01"
```
