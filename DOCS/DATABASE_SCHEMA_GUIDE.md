# Cadence — Database Schema Master Reference (Supabase PostgreSQL 17)

> **Source of Truth:** Synced to all **37 sequential Supabase migrations** (`20260531223613_initial_schema.sql` through `20261209130000_ai_governance_super_admin_and_byok.sql`) live on Supabase Cloud (`your-supabase-project-ref`).

---

## 1. Database Architecture & Security Principles

- **Database Engine:** Supabase PostgreSQL 17 (`public` schema), UUID primary keys (`gen_random_uuid()`).
- **Integer-Pence Financial Math:** Every monetary ledger/account/debt/budget/forecast table pairs human-readable `numeric` GBP (`£`) values with synchronized integer-pence `bigint` (`*_minor`) columns maintained by database triggers (`20260731190000_add_minor_unit_sync_triggers.sql`).
- **Strict Row-Level Security (RLS):** Every table has RLS enabled and enforced via the caller's Supabase JWT injected into NestJS's request-scoped `SupabaseService`.
  - **Household Sharing:** Linked partners share household-scoped rows (`scope IN ('shared', 'household')`, joint accounts, shared categories/budgets/goals/bills/debts) via `public.households` & `public.household_members`.
  - **Strict Personal Privacy:** `scope = 'private'` rows and non-owner personal accounts remain invisible to linked partners; `public.user_ai_credentials` is strictly owner-only (`auth.uid() = user_id`, `REVOKE ALL FROM anon`) even inside a linked household.
  - **Role Anti-Escalation:** `public.profiles.role` (`'super_admin' | 'user'`) is locked by `BEFORE INSERT OR UPDATE` trigger `trg_prevent_profile_role_self_escalation`, throwing PostgreSQL `42501` if any `authenticated` or `anon` session attempts to alter `role`.

---

## 2. Complete Table Registry (29 Tables)

### Core Identity, Profiles & Household Linking
| Table | Purpose & Key Columns |
| :--- | :--- |
| **`public.profiles`** | Extends `auth.users`: `id`, `email`, `first_name`, `last_name`, `role` (`'super_admin' \| 'user'`, default `'user'`), `payday_day` (`1..31`), `minimum_safe_buffer`, `payday_weekend_adjustment` (`'none' \| 'previous_working_day' \| 'next_working_day'`), `reporting_cycle_mode` (`'payday' \| 'calendar'`), `show_ai_insights`, `ai_provider_order` (`text[]`), `ai_local_only` (`boolean`), `ai_tier_models` (`jsonb`), `selected_ai_model_id`, `theme_mode` (`'light' \| 'dark'`). Zero user preferences live in mobile local storage. |
| **`public.households`** | Canonical couple/personal household container (`id`, `name`, `created_at`). |
| **`public.household_members`** | Links users to their canonical household (`household_id`, `user_id`, `role`). |
| **`public.profile_shares`** | Case-insensitive partner invite & linking workflow (`owner_id`, `shared_with_email`, `status`, `accepted_at`). |
| **`public.user_ai_credentials`** | Strictly owner-only BYOK store (`user_id`, `provider` `'openai' \| 'gemini' \| 'ollama'`, `encrypted_secret` AES-256-GCM `v1:...`, `masked_preview`, `custom_base_url`, `connection_mode` `'direct_lan' \| 'backend_https'`, `last_tested_at`, `last_test_status`, `last_test_message`). |

### Accounts, Categories & Ledger
| Table | Purpose & Key Columns |
| :--- | :--- |
| **`public.accounts`** | Bank/cash/savings/credit accounts: `balance`, `balance_minor`, `type`, `account_purpose` (`'spending' \| 'savings' \| 'emergency_fund' \| 'credit_card' \| 'investment'`), `institution` (`'hsbc' \| 'chase' \| 'revolut' \| 'lloyds' \| 'monzo' \| 'other'`), `credit_limit_minor`, `overdraft_limit_minor`, `is_joint`, `included_in_safe_to_spend`, `scope`. |
| **`public.account_members`** | Explicit account ownership shares (`account_id`, `user_id`, `role` `'owner' \| 'joint_owner'`, `ownership_pct` `100` or `50`). |
| **`public.account_shares`** | Legacy/auxiliary account sharing links synced with household access. |
| **`public.account_types`** | Dynamic user/household account type lookup (`name`, `icon`). |
| **`public.categories`** | Income & expense categories with case-insensitive deduplication (`name`, `type`, `icon`, `default_cost_nature`, `default_necessity`). |
| **`public.expense_natures`** | Dynamic expense classifications (`one-off`, `recurring`, `essential`, `extra`, custom). |
| **`public.transactions`** | Primary ledger: `account_id`, `transfer_to_account_id`, `category_id`, `amount`, `amount_minor`, `type` (`'expense' \| 'income' \| 'transfer' \| 'refund'`), `status` (`'pending' \| 'posted'`), `scope` (`'private' \| 'shared' \| 'household'`), `is_hidden` (trigger-synced), `responsibility_type` (`'personal' \| 'agreed_responsibility' \| 'reimbursable_split'`), `created_by_id`, `paid_by_id`, `linked_recurring_id`, `merchant_normalized`, `import_fingerprint`, `date`, `note`. |
| **`public.transaction_allocations`** | Per-user integer-pence spending splits (`transaction_id`, `user_id`, `amount_minor`). Deferred constraint trigger ensures allocations sum strictly to `transactions.amount_minor`. |
| **`public.settlements`** | Couple reimbursement settlements (`from_user_id`, `to_user_id`, `from_account_id`, `to_account_id`, `amount`, `amount_minor`, `note`, `settled_at`). |

### Budgets, Income, Calendar & Savings
| Table | Purpose & Key Columns |
| :--- | :--- |
| **`public.budgets`** | Standard monthly category limits (`category_id`, `amount`, `amount_minor`, `scope`, `household_id`). |
| **`public.temporary_budget_plans`** | Holiday / temporary month override headers (`name`, `start_date`, `end_date`, `scope`, `safety_buffer_minor`, `savings_target_minor`, `status`) — never overwrites standard monthly budgets. |
| **`public.temporary_budget_items`** | Category overrides inside a temporary plan (`plan_id`, `category_id`, `override_amount_minor`). |
| **`public.income_sources`** | Recurring salary / side-income definitions (`name`, `amount_minor`, `frequency`, `pay_day`, `weekend_adjustment`, `scope`, `account_id`, `is_active`). |
| **`public.recurring_transactions`** | Recurring bills, direct debits & standing orders (`name`, `amount_minor`, `frequency`, `next_due_date`, `day_of_month`, `account_id`, `category_id`, `scope`, `responsibility_type`, `is_active`). |
| **`public.planned_events`** | Forward calendar entries across all 13 event types (expected bills, salaries, annual MOT/renewals, holiday spend, loan endings, promo expiries, transfers, reminders) (`title`, `event_type`, `event_date`, `amount_minor`, `direction`, `scope`, `status`, `account_id`). |
| **`public.saving_goals`** | Personal & shared savings pots with resilience classification (`name`, `target_amount`, `current_amount`, `monthly_contribution_minor`, `is_shared`, `is_emergency_fund`, `target_date`, `account_id`). |
| **`public.saving_goal_contributions`** | Explicit deposit & withdrawal history (`goal_id`, `user_id`, `amount_minor`, `direction` `'deposit' \| 'withdrawal'`, `reason`, `contributed_at`) supporting emergency-fund withdrawal tracking. |

### Debt Management, Forecasting, Statement Imports & Alerts
| Table | Purpose & Key Columns |
| :--- | :--- |
| **`public.debts`** | Revolving credit cards & fixed-term loans (`name`, `lender`, `debt_type` `'credit_card' \| 'personal_loan' \| 'car_finance' \| 'bnpl' \| 'overdraft' \| 'other'`, `balance_minor`, `original_balance_minor`, `credit_limit_minor`, `apr_bps`, `minimum_payment_minor`, `planned_monthly_payment_minor`, `promo_apr_bps`, `promo_expiry_date`, `payoff_end_date`, `scope`, `status`). |
| **`public.debt_payments`** | Recorded repayments linked to debts & optional funding accounts (`debt_id`, `amount_minor`, `payment_date`, `account_id`, `note`). |
| **`public.financial_scenarios`** | Saved isolated What-If scenarios (`name`, `template_key`, `scope`, `assumptions` `jsonb`, `adjustments` `jsonb`, `horizon_months`) — never mutates real accounts/transactions unless explicitly converted to `planned_events`. |
| **`public.statement_imports`** | UK bank statement upload batches (`account_id`, `institution` `'hsbc' \| 'chase' \| 'revolut' \| 'generic'`, `file_format` `'csv' \| 'pdf'`, `file_name`, `opening_balance_minor`, `closing_balance_minor`, `status`, `imported_count`, `duplicate_count`). |
| **`public.statement_import_rows`** | Staged parsed rows (`import_id`, `row_index`, `tx_date`, `merchant_raw`, `merchant_normalized`, `amount_minor`, `type`, `suggested_category_id`, `fingerprint`, `duplicate_status`, `review_status`, `final_transaction_id`). |
| **`public.financial_alerts`** | Deduplicated calm proactive notices (`alert_type`, `severity`, `title`, `message`, `dedupe_key`, `due_date`, `is_read`, `is_dismissed`, `metadata`). |
| **`public.alert_preferences`** | Per-user alert threshold & toggle settings (`user_id`, `low_buffer_threshold_minor`, `promo_notice_days`, `bill_due_days`, `enable_promo_alerts`, `enable_overdraft_alerts`, `enable_emergency_withdrawal_alerts`, `enable_planned_event_alerts`). |

---

## 3. Critical Triggers & RPC Functions

- **`public.update_account_balance()`:** Adjusts `accounts.balance` strictly for `status = 'posted'` rows: `expense` debits `account_id`; `income` and `refund` credit `account_id`; `transfer` atomically debits `account_id` and credits `transfer_to_account_id`, reversing cleanly on `UPDATE`, `DELETE`, or `pending ↔ posted` transitions.
- **`public.sync_transaction_hidden_and_scope()`:** Keeps legacy `is_hidden` synchronized with `scope = 'private'`.
- **`public.verify_transaction_allocations_total()`:** Deferred constraint trigger enforcing `SUM(transaction_allocations.amount_minor) = transactions.amount_minor` on expenses & refunds.
- **`public.replace_transaction_allocations(p_transaction_id uuid, p_allocations jsonb)`:** `SECURITY INVOKER` atomic RPC replacing split allocations inside a single SQL transaction while enforcing caller RLS.
- **`public.can_access_account(target_account_id uuid, usr_id uuid)`:** `SECURITY DEFINER` RLS helper preventing transfers targeting unauthorized accounts.
- **`public.prevent_profile_role_self_escalation()`:** `BEFORE INSERT OR UPDATE` trigger preventing any `authenticated` or `anon` JWT from escalating `profiles.role`.

---

## 4. Migration Workflow

```bash
cd /Users/eduardobrito/Desktop/finance-app-backend
supabase migration new <descriptive_snake_case_name>
supabase db push --dry-run
supabase db push --remote --yes
supabase migration list
```
