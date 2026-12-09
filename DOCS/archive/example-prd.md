> **Archived Historical Document (Phase 14.1):** Kept for historical reference only. See the active architecture guides and `DOCS/PRD.md` for current shipped behavior.

# PRD: PowerBI Replacement Datastore & 4-Hour Sync Worker

**Status:** Draft / Ready for Review  
**Created:** 2026-09-08  
**Author:** Development Team (Pair Programming with Craig / Claude Architecture Guides)  
**Reference Docs:**
- `powerbi-docs/craig-claude-rebuild-guide-for-developer.md` — Full architectural specification for recreating data models
- `powerbi-docs/craig-claude-interim-live-kpis-no-datastore.md` — Verified BigChange REST v1 & Web Services parameters and schemas
- `powerbi-docs/powerbi-data-logic-and-maths.md` — Exact column types, mathematical formulas, and SI/SC netting rules
- `supabase/functions/trigger-monthly-gains/index.ts` — Edge function trigger template
- `supabase/ed-cron-job.sql` — Supabase `pg_cron` + `pg_net` schedule template
- `DOCS/bigchange-live-engine-prd.md` — Structural template and milestone standards
- `/Users/eduardobrito/.gemini/GEMINI.md` — Global Development Protocol & Engineering Rules

---

## 1. Overview & Architecture

### 1.1 The Core Problem
Right now, when users open our **existing frontend pages** (`Dashboard.tsx`, `SalesForecastInteractive.tsx`, `Quotes.tsx`, `KpiExplanation.tsx`, `TvDashboard.tsx`), the backend must make **~565 or more live HTTP calls to BigChange** to fetch deal line items and calculate weighted projections and invoice totals. This introduces massive latency (~15 seconds on a cold load) and risks hitting API rate limits.

### 1.2 The Solution
We are **NOT** creating any new frontend pages. Instead, we are replacing the slow live BigChange queries on our **current frontend pages** with an ultra-fast local PostgreSQL analytical datastore inside Supabase under schema `datastore`.

1. **4-Hour Background Worker:** Every 4 hours, Supabase `pg_cron` calls a Supabase Edge Function (`trigger-datastore-sync`), which calls a backend worker. The worker extracts fresh data from BigChange and saves/upserts it into Supabase under `datastore.*`.
2. **Dedicated Backend `datastore/` Slice:** On the backend, we build a clean vertical slice under a dedicated folder:
   - `src/routes/datastore/`
   - `src/controllers/datastore/`
   - `src/services/datastore/`
3. **Frontend Switching:** The existing frontend pages switch their service calls to these new datastore routes. Page loads drop from 15.6s to **< 50ms**, with **0 live BigChange calls made during user navigation**.

### 1.3 Target Architecture:
```
[ BigChange Cloud (REST & Web Services) ]
                   │
                   │ (Automated 4-hour extraction)
                   ▼
┌──────────────────────────────────────────────────────────────────────────┐
│             unique-security-backend  (src/services/datastore/)           │
│  • DatastoreSyncWorkerService (Extracts BigChange -> Upserts Supabase)   │
│  • DatastorePipelineService   (Queries datastore.sales_ops)              │
│  • DatastoreQuotesService     (Queries datastore.quotes)                 │
│  • DatastoreLedgerService     (Queries datastore.ledger & doc_invoices)  │
└──────────────────────────┬───────────────────────▲───────────────────────┘
                           │                       │
      ┌────────────────────┴────────┐   ┌──────────┴───────────────────────┐
      │ (Upserts data)              │   │ (Reads data in <50ms)            │
      ▼                             │   │                                  │
┌───────────────────────────┐       │   │  Existing Frontend Pages:        │
│   Supabase PostgreSQL     │       │   │  • Dashboard.tsx                 │
│   Schema: "datastore"     │       │   │  • SalesForecastInteractive.tsx  │
│   • sales_ops             │       │   │  • Quotes.tsx                    │
│   • quotes                │       │   │  • KpiExplanation.tsx            │
│   • ledger                │       │   │  • TvDashboard.tsx               │
│   • doc_invoices          │       │   └──────────────────────────────────┘
│   • doc_credits           │       │
└─────────────▲─────────────┘       │ (Trigger every 4h)
              │                     │
┌─────────────┴─────────────┐ ┌─────┴──────────────────────────────────────┐
│   Supabase pg_cron        │─▶   Supabase Edge Function                   │
│   Schedule: 0 */4 * * *   │ │   (trigger-datastore-sync)                 │
└───────────────────────────┘ └────────────────────────────────────────────┘
```

---

## 2. Core Goals & Scope Boundaries

### In Scope
- Creating the `datastore` schema in Supabase with complete tables: `sales_ops`, `quotes`, `ledger`, `doc_invoices`, `doc_credits`, `jobs`, `contacts`, `contracts`, `sync_logs`.
- Creating the Supabase Edge Function `trigger-datastore-sync` and `pg_cron` schedule running every 4 hours (`0 */4 * * *`).
- Creating backend routes, controllers, and services inside a dedicated `datastore/` directory structure.
- Ingesting BigChange data in 1 single Web Services call per domain instead of 565+ individual fan-out calls.
- **Phase 5 (Immediate):** Updating our **current frontend pages** (`Dashboard.tsx`, `SalesForecastInteractive.tsx`, `Quotes.tsx`) to consume these datastore routes so they load instantly (<100ms) without live BigChange dependencies.
- **Phase 6 (Operational & Account Parity):** Building ingestion workers and services for `jobs`, `contacts`, and `contracts` to achieve 100% full mirror parity with Craig's PowerBI guide.
- Applying Craig's accounting rule: excluding `SyncStatus = 'Unsent'` documents from posted invoice totals and isolating them in an `"Awaiting Sync"` card.

### Scope Sequencing (Sequence A Confirmed)
- **Sequence A (Approved):**
  1. Complete Backend Phases 1–4 (Sales Ops, Quotes, Ledger & Invoices) $\rightarrow$ **100% Complete & Verified!**
  2. Wire the 5 existing frontend pages first (**Phase 5**) so the live dashboard instantly loads in <100ms and eliminates the 565 live BigChange calls.
  3. Build Operational & Account Ingestion (**Phase 6: `jobs`, `contacts`, `contracts`**) so that 100% of all PowerBI tables and reports are mirrored and ready.
- **Explicitly Out of Scope for Phase 5:** We are NOT building brand new frontend pages like `Service.tsx`, `Engineers.tsx`, etc. at this stage. We are exclusively powering the **pages we have right now**.
- **No modifying `public` tables:** All new data lives strictly in the `datastore` schema.
- **No breaking changes:** The data models and formulas (Sales OS 70/30/10, SI/SC credit netting) remain identical to the verified business logic.

---

## 3. Mandatory Governance & Correctness Rules

### 3.1 Global Development Protocol Rules (from `GEMINI.md`)
1. **Never Code Without Prior Implementation Plan:** Always create and obtain user approval on an implementation plan before writing any code.
2. **One Task at a Time:**
   - Focus on one clear vertical task.
   - Implement only that task, verify with automated tests.
   - Update completed tasks log and documentation.
   - **Stop and ask for user confirmation before moving on.**
3. **User Confirmation Required:**
   - Every completed task response must end with:  
     `Confirm if you want me to move to the next task.`
4. **Completed Tasks Logs:**
   - Backend: `/project-root/docs/backend-completed-tasks.md`
   - Frontend: `/project-root/docs/frontend-completed-tasks.md`
5. **Frontend Component-Driven Development:**
   - No page file over **500 lines of JSX**. Deconstruct large files into components and custom hooks.
6. **Backend Folder Rules:**
   - Vertical slice layering: `routes/datastore/` $\rightarrow$ `controllers/datastore/` $\rightarrow$ `services/datastore/`. Never place database logic directly in controllers.
7. **Per-Folder README Documentation:**
   - **Every newly created folder must have its own `README.md`** file explaining what the folder is about, its architectural purpose, key files, and exports.
8. **Dedicated Test Suite in `/tests/datastore/`:**
   - **All automated integration tests, benchmark suites, and verification scripts** for the datastore architecture must live inside `tests/datastore/` (with its own `README.md`), never loose in `scripts/` or `tests/`.
9. **Dedicated Operational Scripts in `/scripts/datastore/`:**
   - **All operational CLI scripts, manual runners, and backfill utilities** for the datastore architecture must live inside `scripts/datastore/` (with its own `README.md`).

### 3.2 BigChange Technical & Accounting Rules (Craig / Claude Non-Negotiables)
1. **Rule T1 — US Date Format Parsing:** Parse Web Services dates strictly as US format `MM/DD/YYYY h:mm:ss A` (UK parsing silently swaps day/month).
2. **Rule T2 — Global Quotes Cancellation Filter:** Exclude all quotes where `cancellation_date` is not null.
3. **Rule T3 — Sales Opportunities Status Map:** Map integer statuses strictly: `1 = Open`, `6 = On Hold`, `10 = Completed Won`, `15 = Completed Lost`.
4. **Rule T4 — Craig's Sales OS Policy:** Pipeline weights must be `E30 = 70%`, `E90 = 30%`, `Low = 10%`, `Tender = 0%` (excluded).
5. **Rule T5 — Confidence Score Lockstep:** Confidence scores must use the identical 70/30/10 weights.
6. **Rule T6 — Nominal Categorization on Strings Only:** Match on string codes (`4000`, `4005`, `4010`, `4025`, `4035`, `4850`) — never database ID maps.
7. **Rule T7 — True SI/SC Credit Netting:** SC rows carry negative NetAmount and net off against invoices in the posting month (`InvoiceDate`).
8. **Rule T8 — Unsynced Invoice Values:** Calculate value as $\sum (\text{LineQuantity} \times \text{UnitPrice})$, never $\sum \text{NetPrice}$ (`NetPrice` is gross).
9. **Rule T9 — Dynamic Owner Resolution:** Resolve rep names from custom field metadata labels, never hardcoded lists (un-hiding Sal Ennis & Craig Rollinson).
10. **Rule T10 — Schema Isolation:** All PowerBI datastore tables live in schema `datastore`.
11. **Rule T11 — Idempotent Sync Upserts:** All worker sync queries must use `ON CONFLICT (...) DO UPDATE`.
12. **Rule T12 — Craig's SyncStatus Accounting Segregation:** Invoices carrying `SyncStatus = 'Unsent'` (not in Xero) are **excluded** from `Invoice Total`, `Service`, and `Install` revenue totals, and surfaced in an `"Awaiting Sync"` queue.
13. **Rule T13 — Worker Mutex & Concurrency Guard:** Never allow concurrent duplicate BigChange sync workers. If a synchronization is already in progress, reject or debounce incoming triggers with `status: 'already_running'` and a 15-minute stale-lock auto-clearing breaker.
14. **Rule T14 — Fire-and-Forget Immediate Acknowledgment:** Background cron and manual sync triggers must acknowledge with `HTTP 202 Accepted` in < 50ms to eliminate edge function and gateway timeouts (such as Supabase's 150s idle limit).

---

## 4. Complete SQL Database Schema (`datastore`)

Here is the full SQL DDL to create the schema and tables in Supabase:

```sql
-- 1. Create isolated analytical schema
CREATE SCHEMA IF NOT EXISTS datastore;

-- 2. Worker synchronization logs & audit table
CREATE TABLE IF NOT EXISTS datastore.sync_logs (
    id BIGSERIAL PRIMARY KEY,
    domain VARCHAR(50) NOT NULL,            -- 'sales_ops', 'quotes', 'ledger', 'all'
    source VARCHAR(50) NOT NULL,            -- 'supabase_cron', 'manual', 'edge_function'
    status VARCHAR(20) NOT NULL,            -- 'running', 'completed', 'failed'
    rows_synced INTEGER DEFAULT 0,
    duration_ms INTEGER,
    error_message TEXT,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- 3. Sales Opportunities Mirror Table (Solves the ~565 calls!)
CREATE TABLE IF NOT EXISTS datastore.sales_ops (
    opportunity_id BIGINT PRIMARY KEY,
    reference VARCHAR(100) NOT NULL,
    contact_id BIGINT,
    contact_name VARCHAR(255),
    stage_id BIGINT,
    stage_name VARCHAR(100),
    probability_id BIGINT,
    probability_name VARCHAR(100),
    probability_color VARCHAR(20),
    status VARCHAR(50) NOT NULL,            -- 'Open', 'On Hold', 'Completed Won', 'Completed Lost'
    status_id INTEGER NOT NULL,             -- 1=Open, 6=OnHold, 10=Won, 15=Lost
    close_date TIMESTAMPTZ NOT NULL,
    creation_date TIMESTAMPTZ,
    total_excl_tax NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    total_incl_tax NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    cost NUMERIC(12,2) DEFAULT 0.00,
    owner_id BIGINT,
    owner_name VARCHAR(255),
    notes TEXT,
    synced_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sales_ops_status_close ON datastore.sales_ops (status, close_date);
CREATE INDEX IF NOT EXISTS idx_sales_ops_owner ON datastore.sales_ops (owner_name);
CREATE INDEX IF NOT EXISTS idx_sales_ops_stage ON datastore.sales_ops (stage_name);

-- 4. Quotes Mirror Table
CREATE TABLE IF NOT EXISTS datastore.quotes (
    id BIGINT PRIMARY KEY,
    reference VARCHAR(100) NOT NULL,
    accepted_date TIMESTAMPTZ,
    creation_date TIMESTAMPTZ NOT NULL,
    rejection_date TIMESTAMPTZ,
    cancellation_date TIMESTAMPTZ,          -- Filter: cancellation_date IS NULL
    contact_id BIGINT,
    contact_name VARCHAR(255),
    net_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    invoice_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    invoice_cost NUMERIC(12,2) DEFAULT 0.00,
    vat NUMERIC(12,2) DEFAULT 0.00,
    margin_percentage NUMERIC(6,2) DEFAULT 0.00,
    status VARCHAR(50) NOT NULL,            -- 'Accepted', 'Pending', 'Cancelled', 'Rejected'
    job_id BIGINT,
    contract_id BIGINT,
    customer_owner VARCHAR(255),            -- Dynamically resolved rep name
    description TEXT,
    synced_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quotes_accepted ON datastore.quotes (accepted_date);
CREATE INDEX IF NOT EXISTS idx_quotes_creation ON datastore.quotes (creation_date);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON datastore.quotes (status);
CREATE INDEX IF NOT EXISTS idx_quotes_job_id ON datastore.quotes (job_id);

-- 5. Accounting Ledger Table (SI positive, SC negative)
CREATE TABLE IF NOT EXISTS datastore.ledger (
    id BIGSERIAL PRIMARY KEY,
    reference VARCHAR(100) NOT NULL,        -- 'SI...' or 'SCN...'
    invoice_type VARCHAR(10) NOT NULL,      -- 'SI' (Invoice) or 'SC' (Credit Note)
    net_amount NUMERIC(12,2) NOT NULL,      -- Positive for SI, Negative for SC
    tax_amount NUMERIC(12,2) NOT NULL,
    nominal_code VARCHAR(50),               -- '4000', '4005', '4010', '4025', '4035', '4850'
    invoice_date TIMESTAMPTZ NOT NULL,      -- Accounting posting date
    invoice_id BIGINT,
    account_reference VARCHAR(100),
    synced_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ledger_ref ON datastore.ledger (reference);
CREATE INDEX IF NOT EXISTS idx_ledger_date ON datastore.ledger (invoice_date);
CREATE INDEX IF NOT EXISTS idx_ledger_nominal ON datastore.ledger (nominal_code);

-- 6. Invoice Documents & SyncStatus Table (Craig's Xero Rule)
CREATE TABLE IF NOT EXISTS datastore.doc_invoices (
    reference VARCHAR(100) PRIMARY KEY,
    document_date TIMESTAMPTZ NOT NULL,
    paid_date TIMESTAMPTZ,                  -- Null if unpaid
    net_amount NUMERIC(12,2) NOT NULL,
    vat_amount NUMERIC(12,2) NOT NULL,
    gross_amount NUMERIC(12,2) NOT NULL,
    contact_id BIGINT,
    contact_name VARCHAR(255),
    job_id BIGINT,
    job_group_id BIGINT,
    nominal_code VARCHAR(50),
    sync_status VARCHAR(50) NOT NULL DEFAULT 'Processed', -- 'Processed' (in Xero) vs 'Unsent' (pending)
    synced_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_invoices_paid ON datastore.doc_invoices (paid_date);
CREATE INDEX IF NOT EXISTS idx_doc_invoices_sync ON datastore.doc_invoices (sync_status);

-- 7. Credit Note Documents Table
CREATE TABLE IF NOT EXISTS datastore.doc_credits (
    reference VARCHAR(100) PRIMARY KEY,     -- 'SCN...'
    document_date TIMESTAMPTZ NOT NULL,
    net_amount NUMERIC(12,2) NOT NULL,
    vat_amount NUMERIC(12,2) NOT NULL,
    contact_id BIGINT,
    contact_name VARCHAR(255),
    job_id BIGINT,
    reason TEXT,
    nominal_code VARCHAR(50),
    synced_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Jobs Report Mirror Table (Powers 8 Operational Report Pages)
CREATE TABLE IF NOT EXISTS datastore.jobs (
    job_id BIGINT PRIMARY KEY,
    reference VARCHAR(100) NOT NULL,
    type VARCHAR(100),
    category VARCHAR(100),
    status VARCHAR(50),
    due_date TIMESTAMPTZ,
    scheduled_date TIMESTAMPTZ,
    real_start TIMESTAMPTZ,
    real_end TIMESTAMPTZ,
    resource_name VARCHAR(255),
    current_flag VARCHAR(100),              -- e.g. 'Job Ready'
    status_comment TEXT,
    res_note TEXT,
    postcode VARCHAR(20),
    synced_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_jobs_status_due ON datastore.jobs (status, due_date);
CREATE INDEX IF NOT EXISTS idx_jobs_resource ON datastore.jobs (resource_name);

-- 9. Contacts Mirror Table (Powers Key Account Parent/Child Multi-Site Trees)
CREATE TABLE IF NOT EXISTS datastore.contacts (
    contact_id BIGINT PRIMARY KEY,
    contact_name VARCHAR(255) NOT NULL,
    parent_id BIGINT,                       -- References parent company
    parent_name VARCHAR(255),
    group_id BIGINT,
    group_name VARCHAR(100),
    address_postcode VARCHAR(20),
    synced_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contacts_parent ON datastore.contacts (parent_id);

-- 10. Maintenance Contracts Mirror Table (Powers Annual Maintenance Renewals)
CREATE TABLE IF NOT EXISTS datastore.contracts (
    contract_id BIGINT PRIMARY KEY,
    reference VARCHAR(100) NOT NULL,
    contact_id BIGINT,
    contact_name VARCHAR(255),
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    renewal_date TIMESTAMPTZ,
    annual_value NUMERIC(12,2) DEFAULT 0.00,
    status VARCHAR(50),
    notes TEXT,
    synced_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contracts_contact ON datastore.contracts (contact_id);

-- 11. SQL Views for Fast Joins & SyncStatus Segregation
CREATE OR REPLACE VIEW datastore.combined_invoices AS
SELECT 
    d.reference,
    d.document_date,
    d.paid_date,
    d.job_id,
    d.job_group_id,
    d.contact_id,
    d.contact_name,
    d.sync_status,
    l.invoice_type,
    l.nominal_code,
    COALESCE(l.net_amount, d.net_amount) AS net_amount,
    COALESCE(l.tax_amount, d.vat_amount) AS tax_amount,
    COALESCE(l.invoice_date, d.document_date) AS invoice_date
FROM datastore.doc_invoices d
LEFT JOIN datastore.ledger l ON d.reference = l.reference;

CREATE OR REPLACE VIEW datastore.combined_credits AS
SELECT 
    c.reference,
    c.document_date,
    c.job_id,
    c.contact_id,
    c.contact_name,
    c.reason,
    l.nominal_code,
    COALESCE(l.net_amount, c.net_amount) AS net_amount,
    COALESCE(l.tax_amount, c.vat_amount) AS tax_amount,
    COALESCE(l.invoice_date, c.document_date) AS invoice_date
FROM datastore.doc_credits c
LEFT JOIN datastore.ledger l ON c.reference = l.reference;

CREATE OR REPLACE VIEW datastore.combined_quotes AS
SELECT 
    q.id AS document_id,
    q.reference,
    q.accepted_date,
    q.creation_date,
    q.rejection_date,
    q.cancellation_date,
    q.contact_id,
    q.contact_name,
    q.net_amount,
    q.invoice_total,
    q.invoice_cost,
    q.vat,
    q.margin_percentage,
    q.status,
    q.job_id,
    q.contract_id,
    q.customer_owner,
    q.description,
    c.parent_id AS contact_parent_id,
    c.parent_name AS contact_parent_name
FROM datastore.quotes q
LEFT JOIN datastore.contacts c ON q.contact_id = c.contact_id;
```

---

## 5. Backend Datastore Vertical Slice Layout

All new datastore logic is organized under a dedicated `datastore/` parent, with each domain isolated in its own subfolder:

```
unique-security-backend/src/
  routes/
    datastore/
      sales-ops/
        sales-ops.routes.ts           # Routes for sales opportunities & forecast
      quotes/
        quotes.routes.ts              # Routes for quotations table & search
      ledger/
        ledger.routes.ts              # Routes for invoices, credits & SyncStatus
      jobs/
        jobs.routes.ts                # (Phase 6) Routes for operational jobs presets
      contacts/
        contacts.routes.ts            # (Phase 6) Routes for key account parent hierarchy
      contracts/
        contracts.routes.ts           # (Phase 6) Routes for maintenance contract renewals
      sync/
        sync.routes.ts                # 4-hour worker trigger endpoints (/api/worker/datastore-sync/*)
      datastore.routes.ts             # Master index router aggregating all datastore sub-routes

  controllers/
    datastore/
      sales-ops/
        sales-ops.controller.ts       # Serves Sales Forecast / Opportunities queries
      quotes/
        quotes.controller.ts          # Serves Quotes list & search queries
      ledger/
        ledger.controller.ts          # Serves Invoice totals, Service/Install, & Awaiting Sync
      jobs/
        jobs.controller.ts            # (Phase 6) Serves Operational jobs presets
      contacts/
        contacts.controller.ts        # (Phase 6) Serves Key Account hierarchy
      contracts/
        contracts.controller.ts       # (Phase 6) Serves Maintenance contracts
      sync/
        sync.controller.ts            # Handles 4-hour cron worker triggers from Edge Function

  services/
    datastore/
      sales-ops/
        sales-ops.service.ts          # Reads datastore.sales_ops & computes Sales OS 70/30/10 weights
      quotes/
        quotes.service.ts             # Reads datastore.quotes (accepted MTD, search, owner parsing)
      ledger/
        ledger.service.ts             # Reads datastore.combined_invoices with Craig's SyncStatus rule
      jobs/
        jobs.service.ts               # (Phase 6) Reads datastore.jobs for operational presets
      contacts/
        contacts.service.ts           # (Phase 6) Reads datastore.contacts for parent/site trees
      contracts/
        contracts.service.ts          # (Phase 6) Reads datastore.contracts for maintenance renewals
      sync/
        sales-ops-sync.service.ts     # Ingests BigChange Action=SalesOpportunitylist -> datastore.sales_ops
        quotes-sync.service.ts        # Ingests BigChange quotes -> datastore.quotes
        ledger-sync.service.ts        # Ingests BigChange ledger & docs -> datastore.ledger/doc_invoices
        jobs-sync.service.ts          # (Phase 6) Ingests BigChange Action=Jobs -> datastore.jobs
        contacts-sync.service.ts      # (Phase 6) Ingests BigChange Action=ContactListByGroupPaged -> datastore.contacts
        contracts-sync.service.ts     # (Phase 6) Ingests BigChange Action=ContractsList -> datastore.contracts
        sync-orchestrator.service.ts  # Master 4h worker coordinating domains & logging to sync_logs

unique-security-backend/tests/
  datastore/
    sync-sales-ops.test.ts            # Automated tests for sales_ops synchronization
    query-sales-ops.test.ts           # Automated tests for sales_ops queries
    sync-quotes.test.ts               # Automated tests for quotes sync
    query-quotes.test.ts              # Automated tests for quotes queries
    sync-ledger.test.ts               # Automated tests for ledger sync & SyncStatus
    query-ledger.test.ts              # Automated tests for ledger queries
    sync-jobs.test.ts                 # (Phase 6) Automated tests for jobs sync
    sync-contacts.test.ts             # (Phase 6) Automated tests for contacts sync
    sync-contracts.test.ts            # (Phase 6) Automated tests for contracts sync
    README.md                         # Documentation for the datastore test suite

unique-security-backend/scripts/
  datastore/
    run-sync-sales-ops.ts             # Operational CLI script to trigger sales_ops sync
    run-sync-quotes.ts                # Operational CLI script to trigger quotes sync
    run-sync-ledger.ts                # Operational CLI script to trigger ledger sync
    run-sync-jobs.ts                  # (Phase 6) Operational CLI script to trigger jobs sync
    run-sync-contacts.ts              # (Phase 6) Operational CLI script to trigger contacts sync
    run-sync-contracts.ts             # (Phase 6) Operational CLI script to trigger contracts sync
    README.md                         # Documentation for operational datastore scripts
```

---

## 6. Phased Milestones (Baby Steps Plan)

The milestones are strictly partitioned into **Backend Tasks (Primary Focus)** and **Frontend Wiring Tasks**. We complete and verify the backend ingestion and query pipelines first before touching any frontend files.

---

### PART A: BACKEND TASKS (Primary Immediate Focus)

#### 🟢 Phase 1: Database Setup & Infrastructure (Baby Step 1 Foundation)
- [x] **Milestone 1.1: Deploy Supabase Datastore Schema & Tables**
  - Run `supabase/datastore/01_create_datastore_schema_and_tables.sql` in Supabase SQL Editor.
  - Verifies schema `datastore` and all 9 tables + 3 SQL merge views exist with correct indexes.
- [x] **Milestone 1.2: Deploy Supabase Edge Function (`trigger-datastore-sync`)**
  - Deploy `supabase/datastore/02_edge_function_trigger_datastore_sync.ts` to Supabase Functions.
  - Set secret `BACKEND_URL` in Supabase.
- [x] **Milestone 1.3: Activate Supabase `pg_cron` 4-Hour Schedule**
  - Run `supabase/datastore/03_schedule_4h_cron_job.sql` in Supabase SQL Editor to activate `0 */4 * * *`.

---

#### 🟢 Phase 2: Pipeline Domain Sync (`sales_ops`) — Eliminating the ~565 Calls
*Goal: Solve the highest-priority performance bottleneck immediately on the backend.*

- [x] **Milestone 2.1: Implement Pipeline Sync Worker (`src/services/datastore/sync/sales-ops-sync.service.ts`)**
  - Uses BigChange Web Services `Action=SalesOpportunitylist` (retrieves all ~565 open ops in 1 single call).
  - Maps status integers (`1=Open, 6=OnHold, 10=Won, 15=Lost`).
  - Upserts to `datastore.sales_ops` via `supabaseAdmin`.
  - Add `src/services/datastore/sync/README.md`.
- [x] **Milestone 2.2: Backend Worker Trigger Controller & Route**
  - Implement `src/controllers/datastore/sync/sync.controller.ts` and `src/routes/datastore/sync/sync.routes.ts`.
  - Register `POST /api/worker/datastore-sync/sales-ops` and `POST /api/worker/datastore-sync/run`.
  - Add `src/controllers/datastore/sync/README.md` and `src/routes/datastore/sync/README.md`.
  - Add automated test suite `tests/datastore/sync-sales-ops.test.ts` verifying BigChange bulk extraction and sync.
- [x] **Milestone 2.3: Datastore Pipeline Query Service, Controller & Route**
  - Implement `src/services/datastore/sales-ops/sales-ops.service.ts` querying `datastore.sales_ops`.
  - Compute Craig's Sales OS 70/30/10 weighted pipeline and confidence scores in 5ms.
  - Expose `GET /api/datastore/sales-ops/monthly` via `src/controllers/datastore/sales-ops/sales-ops.controller.ts` and `src/routes/datastore/sales-ops/sales-ops.routes.ts`.
  - Add `README.md` in each new folder.
  - Automated test: benchmark response time (< 50ms) and verify 100% mathematical parity against live numbers.


---

#### 🟢 Phase 3: Quotes Domain Sync (`quotes`)
*Goal: Decouple quotes table, quote search, and Quote Accepts MTD from live BigChange REST pagination.*

- [x] **Milestone 3.1: Quotes Ingestion Worker (`src/services/datastore/sync/quotes-sync.service.ts`)**
  - Ingest quotes via BigChange REST `/v1/finance/quotes` or WS `Quotations`.
  - Extract owner labels (`Kathryn Fenton`, `Sal Ennis`) and descriptions; upsert into `datastore.quotes`.
- [x] **Milestone 3.2: Datastore Quotes Query Service, Controller & Route**
  - Implement `src/services/datastore/quotes/quotes.service.ts` querying `datastore.quotes`.
  - Expose `GET /api/datastore/quotes` and `GET /api/datastore/quotes/search` via `src/controllers/datastore/quotes/quotes.controller.ts` and `src/routes/datastore/quotes/quotes.routes.ts`.
  - Add `README.md` in each new folder.

---

#### 🟢 Phase 4: Financial Ledger & Invoices Sync (`ledger`, `doc_invoices`, `doc_credits`)
*Goal: Permanent historical mirroring of all accounting entries and invoice documents with Craig's SyncStatus segregation.*

- [x] **Milestone 4.1: Ledger & Documents Ingestion Worker (`src/services/datastore/sync/ledger-sync.service.ts`)**
  - Ingest `Action=Invoices&syncstatus=4` (SI positive, SC negative).
  - Ingest `Action=InvoicesWithItemsByPeriod` (`type=3` and `type=5`).
  - Extract and store `SyncStatus` ('Processed' vs 'Unsent') on each invoice document.
  - Upsert into `datastore.ledger`, `datastore.doc_invoices`, `datastore.doc_credits`.
- [x] **Milestone 4.2: Datastore Ledger Query Service, Controller & Route**
  - Implement `src/services/datastore/ledger/ledger.service.ts` querying `datastore.combined_invoices`.
  - Exclude `Unsent` invoices from `Invoice Total MTD`, `Service Total`, and `Install Total`.
  - Expose `GET /api/datastore/ledger/mtd` and `GET /api/datastore/ledger/awaiting-sync`.
  - Add `README.md` in each new folder.

---

### PART B: FRONTEND WIRING TASKS (Immediate Focus per Sequence A)

*Goal: Update our existing frontend pages to consume the new fast datastore routes with ZERO JSX redesigns.*

- [x] **Milestone 5.1: Wire Dashboard & Sales Forecast Pages**
  - Update `forecastApi.ts` and `dashboardApi.ts` to query `/api/datastore/sales-ops/monthly`.
  - Verify `Dashboard.tsx` and `SalesForecastInteractive.tsx` load in < 50ms with identical KPI values.
- [x] **Milestone 5.2: Wire Quotes Page & Search**
  - Update `quotesApi.ts` to query `/api/datastore/quotes`.
  - Verify `Quotes.tsx` search, pagination, and status filters work instantly.
- [x] **Milestone 5.3: Wire Financial Invoices & Awaiting Sync Badge**
  - Update `dashboardApi.ts` to consume `/api/datastore/ledger/mtd`.
  - Surface optional `"Awaiting Sync"` card on `Dashboard.tsx`.
- [x] **Milestone 5.4: Frontend Manual Sync Button with Real-Time Progress Bar & Mutex Guard (`Dashboard.tsx`)**
  - **4-Hour Worker Real-Time Detection:** The frontend must clearly show whenever the 4-hour synchronization worker is running, regardless of whether it was triggered by the automated 4-hour cron / Supabase Edge Function or by a manual button click.
  - **Concurrency Mutex (Anti-Collision Guard):** Ensure only 1 synchronization worker can run at a time across all domains. If a sync is already running when a user clicks the button or an automated cron fires, return `status: 'already_running'` with the active progress payload, completely preventing duplicate runs.
  - **15-Minute Stale Lock Breaker:** If a sync lock is held for > 15 minutes without completion (e.g. unexpected server restart mid-sync), automatically clear the lock to prevent permanent deadlock.
  - **Progress State Machine (`GET /api/worker/datastore-sync/status`):** Expose real-time progress payload:
    - `isRunning: boolean`
    - `currentDomain`: `'sales_ops' | 'quotes' | 'ledger' | 'idle'`
    - `step`: `1 | 2 | 3` (e.g., Step 1/3 Sales Ops, Step 2/3 Quotes, Step 3/3 Ledger)
    - `percentage`: `33% | 66% | 100%`
    - `message`: Detailed status message (e.g. `"Syncing Sales Opportunities (Step 1/3)..."`, `"Syncing Quotes (Step 2/3)..."`, `"Syncing Financial Ledger & Invoices (Step 3/3)..."`)
    - `elapsedSeconds`: Running duration in seconds
    - `triggeredBy`: `'supabase_cron' | 'manual_button' | 'dashboard'`
  - **Frontend UI Component on Dashboard (`Dashboard.tsx`):**
    - Place a dedicated `"Sync BigChange Data"` button directly in the main Dashboard header (`Dashboard.tsx`).
    - When idle, show the button and a status badge: `"Last synced: X mins ago"`.
    - When the 4-hour worker (or manual sync) is running:
      - Automatically display an active system banner / animated progress bar showing the current step (`Step 1/3: Sales Ops`, `Step 2/3: Quotes`, `Step 3/3: Ledger`) and percentage.
      - Disable the button with a spinning indicator to prevent duplicate parallel runs.
      - Poll `GET /api/worker/datastore-sync/status` every 3 seconds while `isRunning === true`, and every 30 seconds when idle so background 4-hour cron runs are detected automatically.
    - On completion, automatically trigger a refresh of the dashboard financial metrics and update the badge to `"Last synced: Just now"`.

---

### PART C: OPERATIONAL & ACCOUNT REPORTING DOMAINS (Phase 6 — Follow-up after Phase 5)

*Goal: Complete 100% data mirroring for all remaining tables from Craig's PowerBI guide (`jobs`, `contacts`, `contracts`).*

- [ ] **Milestone 6.1: Jobs Ingestion Worker & Delta Sync (`jobs-sync.service.ts`)**
  - Use BigChange WebServices `Action=Jobs` (`start`, `end`, `includecustomfields=1`, `usecreateddate=0`).
  - Implement delta sync via `statusDate` ("only jobs with a changed status since this date") and nightly full sync.
  - Ingest operational fields: `current_flag`, `status_comment`, `res_note`, `scheduled_date`, `real_start`, `real_end`, `postcode`, `resource_name`.
  - Batch upsert into `datastore.jobs`.
  - Expose `POST /api/worker/datastore-sync/jobs` and wire into master `syncAll()`.
  - Add automated test suite `tests/datastore/sync-jobs.test.ts`.

- [ ] **Milestone 6.2: Contacts Hierarchy Ingestion Worker (`contacts-sync.service.ts`)**
  - Use BigChange WebServices `Action=ContactGroups` $\rightarrow$ per group `ContactListByGroupPaged` (`groupid`, `page`, `pagesize`).
  - Fix the PBIX bug by looping `page` until empty instead of stopping at page 0.
  - Ingest parent/child site account hierarchy (`parent_id`, `parent_name`, `group_id`, `group_name`).
  - Batch upsert into `datastore.contacts`.
  - Expose `POST /api/worker/datastore-sync/contacts` and wire into master `syncAll()`.
  - Add automated test suite `tests/datastore/sync-contacts.test.ts`.

- [ ] **Milestone 6.3: Maintenance Contracts Ingestion Worker (`contracts-sync.service.ts`)**
  - Use BigChange WebServices `Action=ContractsList`.
  - Ingest annual contract renewal dates and maintenance coverage.
  - Batch upsert into `datastore.contracts`.
  - Expose `POST /api/worker/datastore-sync/contracts` and wire into master `syncAll()`.
  - Add automated test suite `tests/datastore/sync-contracts.test.ts`.

- [ ] **Milestone 6.4: Operational Jobs & Account Query Services (Craig's B4, B5, B6 APIs)**
  - Implement `DatastoreJobsService` exposing Craig's 8 operational presets:
    - `maintenance_due` (Service Page 4)
    - `followups` (Followup Reasons Page 5)
    - `blank_due_dates` (Blank Due Dates Page 6)
    - `install_funnel` (Install Page 7)
    - `engineer` (Engineers Page 8)
    - `completed_installs` (Completed Installs Page 9)
    - `not_being_done` (Jobs Not Being Done Page 17)
    - `install_not_ready` (Installs Not Job-Ready Page 19)
  - Implement `QuotesWithoutJobsService` (`GET /api/datastore/views/quotes-without-jobs?minAgeDays=14`).
  - Expose routes via `src/routes/datastore/jobs/jobs.routes.ts`.

---

## 7. Verification & Parity Testing Protocol

For each baby step:
1. **Schema Validation:** Ensure tables have proper primary keys, foreign keys, not-null constraints, and indexes.
2. **Sync Idempotency:** Running the sync multiple times produces the exact same row count (upsert logic works cleanly without duplicates).
3. **Data Parity Check:** Compare values computed from `datastore.*` against the existing BigChange Live engine (e.g., September MTD sales £63.8k, accepted quotes £9.6k, pipeline £25.5k).
4. **SyncStatus Verification:** Confirm that `Unsent` documents are strictly excluded from invoice totals and isolated in the awaiting sync queue.
5. **Performance Benchmark:** Verify cold-load latency drops under 50ms.
6. **No Regressions:** Verify all existing frontend pages continue working seamlessly without errors.

---

## 8. Edge Cases & Resilience

- **BigChange API 429 Rate Limiting:** The 4-hour worker runs off-peak or in small batches, respecting BigChange's pace limits.
- **Worker Timeouts:** The Edge function triggers the worker asynchronously, and the backend handles long-running syncs safely with transaction chunking.
- **Clock Drift / US Date Formats:** All Web Services dates are parsed explicitly as US format `MM/DD/YYYY` as proven in the rebuild guide.
- **Failed Ingestion Recovery:** If a 4-hour sync fails due to network outage, the previous data in `datastore.*` remains fully intact, ensuring zero dashboard downtime. Error details are recorded in `datastore.sync_logs`.
