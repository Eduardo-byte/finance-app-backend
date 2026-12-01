-- Migration: Income Sources & Profile Payday-Cycle Preferences (Phase 4, Milestone 4.1)
-- Created at: 20261201143500

-- =========================================================================
-- 1. Profile Payday-Cycle & Reporting Preferences (public.profiles)
-- =========================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS payday_weekend_adjustment TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS reporting_cycle_mode TEXT NOT NULL DEFAULT 'payday';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_payday_weekend_adjustment_check,
  ADD CONSTRAINT profiles_payday_weekend_adjustment_check
    CHECK (payday_weekend_adjustment IN ('none', 'previous_working_day', 'next_working_day')),
  DROP CONSTRAINT IF EXISTS profiles_reporting_cycle_mode_check,
  ADD CONSTRAINT profiles_reporting_cycle_mode_check
    CHECK (reporting_cycle_mode IN ('payday', 'calendar'));


-- =========================================================================
-- 2. Income Sources Table (public.income_sources)
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.income_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  expected_amount_minor BIGINT NOT NULL CHECK (expected_amount_minor > 0),
  frequency TEXT NOT NULL DEFAULT 'monthly'
    CHECK (frequency IN ('weekly', 'biweekly', 'monthly', 'yearly')),
  payday_day INT NOT NULL CHECK (payday_day BETWEEN 1 AND 31),
  weekend_adjustment TEXT NOT NULL DEFAULT 'none'
    CHECK (weekend_adjustment IN ('none', 'previous_working_day', 'next_working_day')),
  next_expected_date DATE NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  is_household_visible BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_income_sources_user_id
  ON public.income_sources (user_id);

CREATE INDEX IF NOT EXISTS idx_income_sources_active_next_date
  ON public.income_sources (user_id, next_expected_date)
  WHERE is_active = true;


-- =========================================================================
-- 3. Strict RLS Policies (Rule F4: Partner Salary Privacy by Default)
-- =========================================================================

ALTER TABLE public.income_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own or household-visible income sources" ON public.income_sources;
CREATE POLICY "Users can view own or household-visible income sources"
  ON public.income_sources FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      is_household_visible = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Users can insert own income sources" ON public.income_sources;
CREATE POLICY "Users can insert own income sources"
  ON public.income_sources FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (
      account_id IS NULL
      OR public.can_access_account(account_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update own income sources" ON public.income_sources;
CREATE POLICY "Users can update own income sources"
  ON public.income_sources FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (
      account_id IS NULL
      OR public.can_access_account(account_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can delete own income sources" ON public.income_sources;
CREATE POLICY "Users can delete own income sources"
  ON public.income_sources FOR DELETE
  USING (user_id = auth.uid());
