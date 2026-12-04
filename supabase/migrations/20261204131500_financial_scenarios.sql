-- Phase 7, Milestone 7.3: Isolated What-If Financial Scenarios (`public.financial_scenarios` + RLS)
-- Non-destructive additive forward migration (PRD Section 4.1 K).

CREATE TABLE IF NOT EXISTS public.financial_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scenario_type TEXT NOT NULL,
  assumptions_mode TEXT NOT NULL DEFAULT 'expected',
  parameters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  owner_scope TEXT NOT NULL DEFAULT 'personal',
  converted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT financial_scenarios_type_check CHECK (
    scenario_type IN (
      'purchase',
      'vehicle',
      'phone_finance',
      'personal_loan',
      'credit_payoff',
      'balance_transfer',
      'asset_sale',
      'savings_change',
      'holiday',
      'salary_change',
      'income_loss',
      'unexpected_repair',
      'debt_consolidation',
      'composite'
    )
  ),
  CONSTRAINT financial_scenarios_assumptions_mode_check CHECK (
    assumptions_mode IN ('optimistic', 'expected', 'conservative')
  ),
  CONSTRAINT financial_scenarios_owner_scope_check CHECK (
    owner_scope IN ('personal', 'household')
  )
);

CREATE INDEX IF NOT EXISTS idx_financial_scenarios_user_created
  ON public.financial_scenarios (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_financial_scenarios_owner_scope
  ON public.financial_scenarios (owner_scope);

-- Dedicated updated_at trigger
CREATE OR REPLACE FUNCTION public.touch_financial_scenarios_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_scenarios_updated_at ON public.financial_scenarios;
CREATE TRIGGER trg_financial_scenarios_updated_at
  BEFORE UPDATE ON public.financial_scenarios
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_financial_scenarios_updated_at();

-- Strict Row-Level Security (Rules F4 & F6)
ALTER TABLE public.financial_scenarios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view accessible financial scenarios" ON public.financial_scenarios;
CREATE POLICY "Users can view accessible financial scenarios"
  ON public.financial_scenarios
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      owner_scope = 'household'
      AND (
        user_id IN (SELECT public.get_household_member_ids(auth.uid()))
        OR public.are_users_partners(user_id, auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Users can insert own financial scenarios" ON public.financial_scenarios;
CREATE POLICY "Users can insert own financial scenarios"
  ON public.financial_scenarios
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update accessible financial scenarios" ON public.financial_scenarios;
CREATE POLICY "Users can update accessible financial scenarios"
  ON public.financial_scenarios
  FOR UPDATE
  USING (
    user_id = auth.uid()
    OR (
      owner_scope = 'household'
      AND (
        user_id IN (SELECT public.get_household_member_ids(auth.uid()))
        OR public.are_users_partners(user_id, auth.uid())
      )
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (
      owner_scope = 'household'
      AND (
        user_id IN (SELECT public.get_household_member_ids(auth.uid()))
        OR public.are_users_partners(user_id, auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete own financial scenarios" ON public.financial_scenarios;
CREATE POLICY "Users can delete own financial scenarios"
  ON public.financial_scenarios
  FOR DELETE
  USING (user_id = auth.uid());
