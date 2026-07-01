# 🗄️ Premium Finance App - Database Schema Master Reference

This document is the absolute "Source of Truth" for the PostgreSQL/Supabase database schema of the **Finance App** project. It details every table, column, trigger, and security policy to ensure full alignment for future database migrations and AI context integrations.

---

## 🧭 1. Database Architecture & RLS Philosophy

Our database sits strictly inside **Supabase (PostgreSQL)**. All access is controlled using a request-scoped Supabase client that propagates the user's JWT. 
*   **Row-Level Security (RLS)** is enabled on every table to isolate user data.
*   **Default Schema**: `public`
*   **Primary Keys**: Standard `uuid` with `gen_random_uuid()` generation.
*   **Bidirectional Sync Trigger**: Keeps legacy columns like `is_hidden` and the new, expanded `scope` column completely synchronized without update locks or recursion.

---

## 📂 2. Full Table & Column Registry

### 📁 `public.profiles` (User Profiles)
Stores core information about registered users. Extends the default `auth.users` schema.
*   **`id`** (`uuid`, Primary Key): References `auth.users(id) ON DELETE CASCADE`.
*   **`email`** (`text`): User email address.
*   **`first_name`** (`text`, Nullable): User's first name.
*   **`last_name`** (`text`, Nullable): User's last name.
*   **`payday_day`** (`integer`, Default `1`, Nullable): Day of the month of the user's payday.
*   **`minimum_safe_buffer`** (`numeric`, Default `0`, Nullable): Cash buffer subtracted from "Safe to Spend" calculations.
*   **`created_at`** (`timestamp with time zone`): Default `now()`.

### 📁 `public.accounts` (Financial Accounts)
Stores bank accounts, cash balances, or credit card accounts.
*   **`id`** (`uuid`, Primary Key): Default `gen_random_uuid()`.
*   **`user_id`** (`uuid`): References `public.profiles(id) ON DELETE CASCADE`.
*   **`name`** (`text`): Custom name (e.g. 'HSBC Main', 'Monzo Pot').
*   **`type`** (`text`): Account type (e.g. 'bank', 'cash', 'credit').
*   **`balance`** (`numeric`): Current available funds. Default `0`.
*   **`included_in_safe_to_spend`** (`boolean`): Default `true`. If false, excluded from Safe-to-Spend.
*   **`created_at`** (`timestamp with time zone`): Default `now()`.

### 📁 `public.categories` (Transaction Categories)
Stores transaction classification nodes (e.g. 'Groceries', 'Rent').
*   **`id`** (`uuid`, Primary Key): Default `gen_random_uuid()`.
*   **`user_id`** (`uuid`): References `public.profiles(id) ON DELETE CASCADE`.
*   **`name`** (`text`): Category name.
*   **`type`** (`text`): Type constraint (`'income'` or `'expense'`).
*   **`icon`** (`text`, Nullable): Lucide icon identifier.
*   **`created_at`** (`timestamp with time zone`): Default `now()`.

### 📁 `public.transactions` (The Financial Ledger)
The primary ledger of income, expense, transfer, or saving events.
*   **`id`** (`uuid`, Primary Key): Default `gen_random_uuid()`.
*   **`user_id`** (`uuid`): References `public.profiles(id) ON DELETE CASCADE`.
*   **`account_id`** (`uuid`): References `public.accounts(id) ON DELETE CASCADE`.
*   **`category_id`** (`uuid`, Nullable): References `public.categories(id) ON DELETE CASCADE`.
*   **`amount`** (`numeric`): Transaction value in £.
*   **`type`** (`text`): Class constraint (`'income'` or `'expense'`).
*   **`expense_nature`** (`text`, Nullable): Classification (`'one-off'`, `'recurring'`, `'essential'`, `'extra'`).
*   **`date`** (`date`): Date the transaction occurred.
*   **`note`** (`text`, Nullable): Free-text comment or merchant info.
*   **`scope`** (`text`): The privacy source of truth (`'private'`, `'shared'`, or `'household'`). Default `'shared'`.
*   **`is_hidden`** (`boolean`): Legacy/compatibility indicator. Automatically kept in sync with `scope = 'private'` via DB triggers. Default `false`.
*   **`created_at`** (`timestamp with time zone`): Default `now()`.

### 📁 `public.budgets` (Spending Limits)
Sets budget limits for specific category targets in specific months.
*   **`id`** (`uuid`, Primary Key): Default `gen_random_uuid()`.
*   **`user_id`** (`uuid`): References `public.profiles(id) ON DELETE CASCADE`.
*   **`category_id`** (`uuid`): References `public.categories(id) ON DELETE CASCADE`.
*   **`amount`** (`numeric`): The spending limit in £.
*   **`month`** (`integer`): Month target (`1` to `12`).
*   **`year`** (`integer`): Year target (e.g. `2026`).
*   **`created_at`** (`timestamp with time zone`): Default `now()`.
*   **Constraints**: Unique composite constraint: `unique(user_id, category_id, month, year)`.

### 📁 `public.recurring_transactions` (Subscriptions & Bills)
Tracks recurring monthly, weekly, or yearly bills.
*   **`id`** (`uuid`, Primary Key): Default `gen_random_uuid()`.
*   **`user_id`** (`uuid`): References `public.profiles(id) ON DELETE CASCADE`.
*   **`account_id`** (`uuid`, Nullable): References `public.accounts(id) ON DELETE CASCADE`.
*   **`category_id`** (`uuid`, Nullable): References `public.categories(id) ON DELETE CASCADE`.
*   **`amount`** (`numeric`): Transaction cost.
*   **`type`** (`text`): Constraint (`'income'` or `'expense'`).
*   **`expense_nature`** (`text`, Nullable): Classification nature.
*   **`note`** (`text`, Nullable): Bill description.
*   **`frequency`** (`text`): Recurrence cadence (`'weekly'`, `'monthly'`, `'yearly'`).
*   **`next_run_date`** (`date`): The next billing cycle date.
*   **`is_active`** (`boolean`): Default `true`. If false, transaction cycle is suspended.
*   **`created_at`** (`timestamp with time zone`): Default `now()`.

### 📁 `public.saving_goals` (Savings Pots)
Stores the goals, targets, and accumulated values of savings jars.
*   **`id`** (`uuid`, Primary Key): Default `gen_random_uuid()`.
*   **`user_id`** (`uuid`): References `public.profiles(id) ON DELETE CASCADE`.
*   **`name`** (`text`): Goal title (e.g. 'New Car Pot', 'Holiday').
*   **`target_amount`** (`numeric`): Financial goal value.
*   **`current_amount`** (`numeric`): Currently saved amount in £.
*   **`target_date`** (`date`, Nullable): Date target.
*   **`icon`** (`text`, Nullable): Custom icon representation.
*   **`color`** (`text`, Nullable): Custom color hex identifier.
*   **`is_shared`** (`boolean`): Default `false`. If true, is visible to partner.
*   **`created_at`** (`timestamp with time zone`): Default `now()`.

---

## ⚡ 3. Row-Level Security (RLS) & Triggers

### 🔄 Bidirectional Privacy Sync Trigger
To prevent legacy `is_hidden` values from conflicting with the expanded `scope` column and causing update locks, the trigger function `public.sync_transaction_hidden_and_scope()` evaluates changes bidirectionally:

```sql
CREATE OR REPLACE FUNCTION public.sync_transaction_hidden_and_scope()
RETURNS trigger AS $$
BEGIN
  -- 1. Handle INSERT
  IF TG_OP = 'INSERT' THEN
    IF NEW.scope = 'private' THEN
      NEW.is_hidden := true;
    ELSIF NEW.is_hidden = true THEN
      NEW.scope := 'private';
    ELSE
      NEW.is_hidden := false;
    END IF;

  -- 2. Handle UPDATE: Ensure lockless bidirectional checks
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.scope IS DISTINCT FROM OLD.scope THEN
      IF NEW.scope = 'private' THEN
        NEW.is_hidden := true;
      ELSE
        NEW.is_hidden := false;
      END IF;
    ELSIF NEW.is_hidden IS DISTINCT FROM OLD.is_hidden THEN
      IF NEW.is_hidden = true THEN
        NEW.scope := 'private';
      ELSE
        IF NEW.scope = 'private' THEN
          NEW.scope := 'shared';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---
*Last Updated: 2026-07-01 (Database Schema Audit complete)*
