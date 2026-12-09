# Finance App — Keep-Alive Cron Job Setup (`cron-job.org`)

Quick reminder of where the keep-alive monitor lives and exactly how it is configured so you never lose track of it.

---

## 1. Where to Manage It

- **Dashboard URL:** https://console.cron-job.org/jobs
- **Homepage:** https://cron-job.org
- **Job Title:** `wake-up-finance-app`

---

## 2. Active Configuration

| Setting | Value |
|---|---|
| **Target URL** | `https://your-backend.onrender.com/health` |
| **HTTP Method** | `GET` |
| **Header** | `Accept: application/json` |
| **Crontab Schedule** | `*/14 7-23 * * *` *(Every 14 minutes from `07:00` to `23:59`)* |
| **Timezone** | `Europe/London` |
| **Timeout (Advanced Tab)** | `30s` *(maximum allowed on free tier)* |
| **Status** | Enabled |

### Copy-Paste Import Line (for `Import from cURL` on cron-job.org)

```text
*/14 7-23 * * * curl -X GET 'https://your-backend.onrender.com/health' -H 'Accept: application/json'
```

*(Backup ultra-light schedule if you ever want to save Render hours and only keep Supabase awake: `0 8 * * *` — runs once daily at 08:00 UK, ~8 Render hrs/month.)*

---

## 3. What This Single Job Does

1. **Keeps Render Awake During the Day:** Pinging every **14 minutes** prevents Render Free Tier's 15-minute idle spin-down from `07:00` to `23:59` UK (`~527 hrs/month`, leaving `~223` free hours/month headroom out of Render's 750-hour workspace pool).
2. **Keeps Supabase Free Tier Awake Automatically:** Inside `finance-app-backend`, `GET /health` (`src/services/health.service.ts`) runs one tiny `head: true` read query against Supabase **at most once every 6 hours** (`HEALTH_DB_PING_INTERVAL_MS`), preventing Supabase's 7-day inactivity auto-pause with negligible database load.
3. **Zero Log Spam:** `GET /health` and `GET /health/db` are excluded from `RequestLoggerMiddleware` in `src/app.module.ts`.

---

## 4. Quick Manual Verification Commands

After pushing `finance-app-backend` to `main` and confirming Render shows **Live**:

```bash
# 1st call: triggers 6-hour Supabase heartbeat (expects dbChecked: true, database: "connected")
curl -i https://your-backend.onrender.com/health

# 2nd call right after: served from 6-hour cache (expects dbChecked: false, database: "cached")
curl -i https://your-backend.onrender.com/health

# Direct DB readiness check (always queries Supabase; 200 connected or 503 unreachable)
curl -i https://your-backend.onrender.com/health/db
```

---

## 5. Related Architecture Blueprint

- Full free-tier math and architecture reference (archived): [`DOCS/archive/keep_alive.md`](./archive/keep_alive.md)
