-- Migration: Shared Budgets & Temporary Holiday Monthly Budget Overrides (Phase 4, Milestone 4.2)
-- Created at: 20261201163500

-- =========================================================================
-- 1. Extend public.budgets With Shared Flag, Expense Kind & Partner RLS
-- =========================================================================

ALTER TABLE public.budgets
  ADD COLUMN IF NOT EXISTS is_shared BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS expense_kind TEXT NOT NULL DEFAULT 'variable';

ALTER TABLE public.budgets
  DROP CONSTRAINT IF EXISTS budgets_expense_kind_check,
  ADD CONSTRAINT budgets_expense_kind_check
    CHECK (expense_kind IN ('fixed', 'variable'));

DROP POLICY IF EXISTS "Users manage own budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users can view own or shared budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users can insert own budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users can update own or shared budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users can delete own budgets" ON public.budgets;

CREATE POLICY "Users can view own or shared budgets"
  ON public.budgets FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      is_shared = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

CREATE POLICY "Users can insert own budgets"
  ON public.budgets FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own or shared budgets"
  ON public.budgets FOR UPDATE
  USING (
    user_id = auth.uid()
    OR (
      is_shared = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (
      is_shared = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

CREATE POLICY "Users can delete own budgets"
  ON public.budgets FOR DELETE
  USING (user_id = auth.uid());


-- =========================================================================
-- 2. Temporary Holiday / Event Monthly Budget Overrides (Rule F11)
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.temporary_budget_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cycle_start DATE NOT NULL,
  cycle_end DATE NOT NULL,
  safety_buffer_minor BIGINT NOT NULL DEFAULT 0 CHECK (safety_buffer_minor >= 0),
  savings_contribution_minor BIGINT NOT NULL DEFAULT 0 CHECK (savings_contribution_minor >= 0),
  expected_income_override_minor BIGINT CHECK (expected_income_override_minor IS NULL OR expected_income_override_minor >= 0),
  fixed_commitments_override_minor BIGINT CHECK (fixed_commitments_override_minor IS NULL OR fixed_commitments_override_minor >= 0),
  is_shared BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (cycle_end >= cycle_start)
);

CREATE TABLE IF NOT EXISTS public.temporary_budget_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.temporary_budget_plans(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  label TEXT NOT NULL,
  item_kind TEXT NOT NULL DEFAULT 'override_expense'
    CHECK (item_kind IN ('override_expense', 'holiday_expense', 'travel_fixed_bill')),
  planned_amount_minor BIGINT NOT NULL CHECK (planned_amount_minor >= 0),
  planned_date DATE,
  replaces_standard_category BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_temporary_budget_plans_user_cycle
  ON public.temporary_budget_plans (user_id, cycle_start, cycle_end);

CREATE INDEX IF NOT EXISTS idx_temporary_budget_items_plan_id
  ON public.temporary_budget_items (plan_id);


-- =========================================================================
-- 3. Non-Recursive RLS Policies for Temporary Budget Plans & Items
-- =========================================================================

CREATE OR REPLACE FUNCTION public.can_access_temporary_budget_plan(
  target_plan_id uuid,
  usr_id uuid
)
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.temporary_budget_plans p
    WHERE p.id = target_plan_id
      AND (
        p.user_id = usr_id
        OR (
          p.is_shared = true
          AND p.user_id IN (SELECT public.get_household_member_ids(usr_id))
        )
      )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER TABLE public.temporary_budget_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.temporary_budget_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own or shared temporary budget plans" ON public.temporary_budget_plans;
CREATE POLICY "Users can view own or shared temporary budget plans"
  ON public.temporary_budget_plans FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      is_shared = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Users can insert own temporary budget plans" ON public.temporary_budget_plans;
CREATE POLICY "Users can insert own temporary budget plans"
  ON public.temporary_budget_plans FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own or shared temporary budget plans" ON public.temporary_budget_plans;
CREATE POLICY "Users can update own or shared temporary budget plans"
  ON public.temporary_budget_plans FOR UPDATE
  USING (
    user_id = auth.uid()
    OR (
      is_shared = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (
      is_shared = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Users can delete own temporary budget plans" ON public.temporary_budget_plans;
CREATE POLICY "Users can delete own temporary budget plans"
  ON public.temporary_budget_plans FOR DELETE
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can manage items on accessible temporary budget plans" ON public.temporary_budget_items;
CREATE POLICY "Users can manage items on accessible temporary budget plans"
  ON public.temporary_budget_items FOR ALL
  USING (public.can_access_temporary_budget_plan(plan_id, auth.uid()))
  WITH CHECK (public.can_access_temporary_budget_plan(plan_id, auth.uid()));
