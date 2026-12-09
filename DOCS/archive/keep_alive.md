> **Archived Historical Document (Phase 14.1):** Kept for historical reference only. See the active architecture guides and `DOCS/PRD.md` for current shipped behavior.

# Keep-Alive System Blueprint (Render Free Tier + Supabase Free Tier)

> **Purpose:** Implementation spec for a future AI agent or developer to prevent both **Render Free Tier** (15-minute idle spin-down) and **Supabase Free Tier** (7-day inactivity auto-pause) from going to sleep, while staying safely inside free-tier limits.

---

## 1. Free-Tier Constraints & Billing Safety

### Render (Free Tier)
- **Idle Spin-Down:** Free web services spin down after **15 minutes** with no inbound HTTP/WebSocket traffic (~30–60s cold start on next request).
- **Monthly Pool:** **750 Free instance hours/month** shared across **all** Free web services in the same Render workspace.
  - Spun-down services do **not** consume Free instance hours.
  - Static sites (e.g. `ed_cv_project`) do **not** count toward the 750 hours.
  - If 750 hours are exhausted, Render **suspends** Free web services until the 1st of the next month (no surprise charges).
- **Recommended Ping Schedule:** **Every 10–14 minutes during daytime hours (`07:00–23:59 UTC`)** → `17 hrs/day × 31 days ≈ 527 hrs/month`. This keeps the Finance App instant all day while leaving **~223 free Render hours/month** of safety headroom if another free service in the workspace (such as `ed-cv-project-microservice`) receives occasional visits. *(If no other free web service is active, 24/7 is ~744 hrs/month, which still fits under 750 hours.)*

### Supabase (Free Tier)
- **Inactivity Auto-Pause:** Projects with **0 database/API activity for 7 consecutive days** are automatically paused until manually restored in the dashboard.
- **Other Free Limits:** 500 MB DB quota (2 GB physical disk cap), 5 GB egress/month. No surprise charges; limits trigger grace periods/restrictions rather than overage bills.
- **Heartbeat Strategy:** Sending **~3–4 tiny `head: true` read queries per day** (one every 6 hours) keeps Supabase permanently active using negligible egress (<1 MB/month).

---

## 2. Why Use cron-job.org / UptimeRobot Instead of GitHub Actions Alone

- **GitHub Actions 60-Day Auto-Disable Trap:** GitHub automatically disables scheduled (`cron`) workflows after **60 days with no repository commits** (confirmed on `ed-cv-project-microservice`). Relying exclusively on GitHub Actions risks silent disablement → Render sleeps → 7 days later Supabase pauses.
- **In-Process `setInterval` / `node-cron` Trap:** An internal timer inside NestJS dies the moment Render spins the container down or restarts it.
- **Recommended External Pinger:** Use a free external uptime monitor — **cron-job.org** (supports exact daytime schedules like `07:00–23:59 UTC`) or **UptimeRobot** — hitting `GET https://<your-render-service>.onrender.com/health` every **10–14 minutes**. Neither auto-disables after 60 days of no commits and neither consumes GitHub Actions minutes.

---

## 3. Architecture Specification (Backend Implementation Guide)

Follow the strict `Controller → Service → Repository` convention documented in `DOCS/Rules.md` and `DOCS/backend_architecture.md`:

### Files to Create

1. **`src/repositories/health.repository.ts`**
   - Inject `@Inject('SUPABASE_CLIENT') private readonly supabase: SupabaseClient`.
   - Implement `pingDatabase(): Promise<boolean>`:
     - Run a minimal read-only query with zero row data transferred:
       ```ts
       const { error } = await this.supabase
         .from('households')
         .select('id', { count: 'exact', head: true })
         .limit(1);
       return !error;
       ```
     - Catch unexpected exceptions and return `false` (never throw raw DB internals to public endpoints).

2. **`src/services/health.service.ts`**
   - Default DB heartbeat throttle interval: `6 * 60 * 60 * 1000` ms (6 hours), optionally overridable via `process.env.HEALTH_DB_PING_INTERVAL_MS`.
   - Store `private lastDbPingAt: number | null = null;` in memory.
   - Implement `checkHealth()` (for `GET /health`):
     - Check whether `this.lastDbPingAt === null || Date.now() - this.lastDbPingAt >= intervalMs`.
     - If due: call `await this.healthRepository.pingDatabase()`.
       - If healthy: update `this.lastDbPingAt = Date.now()` and return `{ status: 'ok', database: 'connected', dbChecked: true, timestamp }`.
       - If unhealthy: do **not** update `lastDbPingAt` (so the next ping retries) and return `{ status: 'ok', database: 'degraded', dbChecked: true, timestamp }` with HTTP `200` (so Render does not enter a restart loop on a transient Supabase hiccup).
     - If within the 6-hour throttle window: skip the DB query and immediately return `{ status: 'ok', database: 'cached', dbChecked: false, timestamp }`.
   - Implement `checkDatabaseHealth()` (for `GET /health/db`):
     - Always call `await this.healthRepository.pingDatabase()`.
     - If healthy: update `this.lastDbPingAt = Date.now()` and return `{ status: 'ok', database: 'connected', timestamp }`.
     - If unhealthy: throw `new ServiceUnavailableException({ status: 'error', database: 'unreachable', timestamp })` (`HTTP 503`).

3. **`src/controllers/health.controller.ts`**
   - Public controller (`@Controller('health')`, no `AuthGuard` so external uptime monitors can access it).
   - `@Get()` → `return this.healthService.checkHealth();`
   - `@Get('db')` → `return this.healthService.checkDatabaseHealth();`
   - **Security requirement:** Never return user data, table counts, env vars, keys, or raw database error strings.

4. **`src/module/health.module.ts`**
   - Import `SupabaseModule`, register `HealthController`, `HealthService`, and `HealthRepository`.

5. **`test/unit/health.service.spec.ts`**
   - Unit test cases (mocking `HealthRepository`):
     1. First `checkHealth()` call invokes `pingDatabase()` and returns `{ status: 'ok', database: 'connected', dbChecked: true }`.
     2. Immediate second `checkHealth()` call within 6 hours skips `pingDatabase()` and returns `{ status: 'ok', database: 'cached', dbChecked: false }`.
     3. `checkHealth()` after advancing time past 6 hours invokes `pingDatabase()` again.
     4. `checkHealth()` returns `{ status: 'ok', database: 'degraded', dbChecked: true }` without throwing when `pingDatabase()` returns `false` (and retries on the next call).
     5. `checkDatabaseHealth()` always calls `pingDatabase()` and throws `ServiceUnavailableException` (`503`) when `pingDatabase()` returns `false`.

### Files to Modify

1. **`src/app.module.ts`**
   - Import and register `HealthModule`.
   - Exclude health routes from `RequestLoggerMiddleware` so 10–14 minute pings do not flood Render logs:
     ```ts
     consumer
       .apply(RequestLoggerMiddleware)
       .exclude('health', 'health/*path')
       .forRoutes('*');
     ```

2. **`DOCS/backend_architecture.md`**
   - Register `health.controller.ts`, `health.service.ts`, `health.repository.ts`, and `health.module.ts`.

3. **Optional Backup Workflow (`.github/workflows/keep-alive.yml`) — only if explicitly requested**
   - Schedule: `*/14 7-23 * * *` + `workflow_dispatch`.
   - Read `${{ secrets.RENDER_BACKEND_URL || vars.RENDER_BACKEND_URL }}` (never hardcode sensitive values).
   - Run `curl -fsS --max-time 60 "${URL%/}/health"`.
   - Remember: GitHub disables cron workflows after 60 days of repo inactivity, so treat this only as a secondary backup to **cron-job.org** or **UptimeRobot**.

---

## 4. External Monitor Setup Steps (After Backend Implementation & Deploy)

1. Push the backend changes to `main` and wait for Render to show **Live**.
2. Verify `https://<your-render-service>.onrender.com/health` returns HTTP `200` with `"database": "connected"` and `"dbChecked": true`.
3. Create a free monitor on **cron-job.org** (recommended for daytime window support) or **UptimeRobot**:
   - **URL:** `https://<your-render-service>.onrender.com/health`
   - **Method:** `GET`
   - **Interval:** Every **14 minutes** (or every **10 minutes** on UptimeRobot)
   - **Schedule (optional on cron-job.org):** Hours `7`–`23` UTC (keeps Render awake 07:00–23:59 UTC ≈ 527 hrs/month, leaving ~223 hrs/month headroom)
   - **Timeout:** `60 seconds` (handles any first cold start cleanly)

---

## 5. Verification Checklist for Future Implementation

Before marking the future task complete (per `DOCS/Rules.md`):
1. Run `npm test` — confirm all unit tests including `test/unit/health.service.spec.ts` pass.
2. Run `npm run lint` and `npm run build` — confirm 0 errors.
3. Boot `PORT=3999 npm run start` locally against live Supabase and verify:
   - 1st `GET /health` → HTTP `200`, `database: "connected"`, `dbChecked: true`.
   - 2nd `GET /health` → HTTP `200`, `database: "cached"`, `dbChecked: false`.
   - `GET /health/db` → HTTP `200`, `database: "connected"`.
   - Confirm no verbose `REQUEST BEGIN` log banners appear for `/health`.
4. Update `DOCS/backend_architecture.md` and completed-tasks logs (`DOCS/backend-completed-tasks.md`, `../finance-app/DOCS/completed-tasks.md`, `../finance-app/DOCS/frontend-completed-tasks.md`) with step-by-step human frontend verification steps.
