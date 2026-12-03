-- Phase 7, Milestone 7.1: Savings Resilience (`saving_goals` v2 extensions + `saving_goal_contributions` + RLS)
-- Non-destructive additive forward migration (PRD Section 4.1 I).

-- 1. Extend public.saving_goals with resilience & contribution planning columns
ALTER TABLE public.saving_goals
  ADD COLUMN IF NOT EXISTS goal_type TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS monthly_contribution_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS priority INT NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS linked_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_protected BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.saving_goals
  DROP CONSTRAINT IF EXISTS saving_goals_goal_type_check,
  ADD CONSTRAINT saving_goals_goal_type_check CHECK (
    goal_type IN (
      'emergency_fund',
      'holiday',
      'general',
      'vehicle',
      'annual_mot',
      'christmas',
      'house_deposit',
      'custom'
    )
  ),
  DROP CONSTRAINT IF EXISTS saving_goals_monthly_contribution_check,
  ADD CONSTRAINT saving_goals_monthly_contribution_check CHECK (
    monthly_contribution_minor >= 0
  ),
  DROP CONSTRAINT IF EXISTS saving_goals_priority_check,
  ADD CONSTRAINT saving_goals_priority_check CHECK (
    priority BETWEEN 1 AND 5
  );

CREATE INDEX IF NOT EXISTS idx_saving_goals_linked_account_id
  ON public.saving_goals (linked_account_id)
  WHERE linked_account_id IS NOT NULL;

-- Safe backfill: classify existing default emergency fund goals as protected emergency_fund
UPDATE public.saving_goals
SET
  goal_type = 'emergency_fund',
  is_protected = true
WHERE goal_type = 'general'
  AND lower(name) LIKE '%emergency%';

-- Upgrade saving_goals partner RLS to honor canonical households alongside legacy partner shares
DROP POLICY IF EXISTS "Users can view shared partner saving goals" ON public.saving_goals;
CREATE POLICY "Users can view shared partner saving goals"
  ON public.saving_goals
  FOR SELECT
  USING (
    is_shared = true
    AND (
      user_id IN (SELECT public.get_household_member_ids(auth.uid()))
      OR public.are_users_partners(user_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update shared partner saving goals" ON public.saving_goals;
CREATE POLICY "Users can update shared partner saving goals"
  ON public.saving_goals
  FOR UPDATE
  USING (
    is_shared = true
    AND (
      user_id IN (SELECT public.get_household_member_ids(auth.uid()))
      OR public.are_users_partners(user_id, auth.uid())
    )
  )
  WITH CHECK (
    is_shared = true
    AND (
      user_id IN (SELECT public.get_household_member_ids(auth.uid()))
      OR public.are_users_partners(user_id, auth.uid())
    )
  );

-- 2. Non-recursive SECURITY DEFINER helper for saving_goal_contributions RLS
CREATE OR REPLACE FUNCTION public.can_access_saving_goal(p_goal_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.saving_goals g
    WHERE g.id = p_goal_id
      AND (
        g.user_id = p_user_id
        OR (
          g.is_shared = true
          AND (
            g.user_id IN (SELECT public.get_household_member_ids(p_user_id))
            OR public.are_users_partners(g.user_id, p_user_id)
          )
        )
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.can_access_saving_goal(UUID, UUID) TO authenticated;

-- 3. Create public.saving_goal_contributions ledger table (positive = contribution, negative = withdrawal)
CREATE TABLE IF NOT EXISTS public.saving_goal_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.saving_goals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor <> 0),
  reason_kind TEXT NOT NULL DEFAULT 'goal_transfer',
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT saving_goal_contributions_reason_kind_check CHECK (
    reason_kind IN ('goal_transfer', 'emergency_use', 'ordinary_spending_cover')
  )
);

CREATE INDEX IF NOT EXISTS idx_saving_goal_contributions_goal_created
  ON public.saving_goal_contributions (goal_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_saving_goal_contributions_user_created
  ON public.saving_goal_contributions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_saving_goal_contributions_tx_id
  ON public.saving_goal_contributions (transaction_id)
  WHERE transaction_id IS NOT NULL;

ALTER TABLE public.saving_goal_contributions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view contributions on accessible saving goals" ON public.saving_goal_contributions;
CREATE POLICY "Users can view contributions on accessible saving goals"
  ON public.saving_goal_contributions
  FOR SELECT
  USING (public.can_access_saving_goal(goal_id, auth.uid()));

DROP POLICY IF EXISTS "Users can insert contributions on accessible saving goals" ON public.saving_goal_contributions;
CREATE POLICY "Users can insert contributions on accessible saving goals"
  ON public.saving_goal_contributions
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_saving_goal(goal_id, auth.uid())
    AND (account_id IS NULL OR public.can_access_account(account_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Users can update own saving goal contributions" ON public.saving_goal_contributions;
CREATE POLICY "Users can update own saving goal contributions"
  ON public.saving_goal_contributions
  FOR UPDATE
  USING (
    user_id = auth.uid()
    AND public.can_access_saving_goal(goal_id, auth.uid())
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_saving_goal(goal_id, auth.uid())
  );

DROP POLICY IF EXISTS "Users can delete own saving goal contributions" ON public.saving_goal_contributions;
CREATE POLICY "Users can delete own saving goal contributions"
  ON public.saving_goal_contributions
  FOR DELETE
  USING (
    user_id = auth.uid()
    AND public.can_access_saving_goal(goal_id, auth.uid())
  );
