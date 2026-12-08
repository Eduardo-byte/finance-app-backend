# Phase 9 Live cURL Verification Reference

## 1. Security (401)
```bash
curl -i "$BASE_URL/analytics"
curl -i "$BASE_URL/alerts"
curl -i "$BASE_URL/alerts/preferences"
```

## 2. Financial Analytics v2 Across 3 Scopes & Payday Cycle (Milestone 9.1)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/analytics?month=12&year=2026&filter=my_share&cycle_mode=calendar" | jq '{summary,fixedVsVariable,essentialVsDiscretionary,topMerchantsCount:(.topMerchants|length),insights}'
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/analytics?month=12&year=2026&filter=household&cycle_mode=calendar" | jq .summary
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/analytics?month=12&year=2026&filter=combined&cycle_mode=payday" | jq .summary

# Negative: invalid filter -> 400
curl -i -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/analytics?filter=invalid_scope"
```

## 3. Calm Alerts & Preferences (Milestone 9.2)
```bash
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/alerts?view=personal" | jq .
curl -s -H "Authorization: Bearer $EDUARDO_JWT" "$BASE_URL/alerts/preferences" | jq .

# Negative: empty promo notice array -> 400
curl -i -X PUT "$BASE_URL/alerts/preferences" \
  -H "Authorization: Bearer $EDUARDO_JWT" -H "Content-Type: application/json" \
  -d '{"promo_expiry_notice_days":[]}'
```
