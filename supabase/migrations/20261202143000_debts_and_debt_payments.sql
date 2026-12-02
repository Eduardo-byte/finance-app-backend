-- Phase 6, Milestone 6.1: Debt & Credit Management Schema (`debts`, `debt_payments`) + RLS
-- Non-destructive additive forward migration enforcing integer-pence math & personal vs household isolation (Rules F1, F4, F6).

-- 1. Create public.debts table (PRD Section 4.1 H)
CREATE TABLE IF NOT EXISTS public.debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  linked_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  creditor TEXT NOT NULL,
  debt_type TEXT NOT NULL,
  repayment_structure TEXT NOT NULL,
  owner_scope TEXT NOT NULL DEFAULT 'personal',
  original_amount_minor BIGINT NOT NULL CHECK (original_amount_minor >= 0),
  outstanding_balance_minor BIGINT NOT NULL CHECK (outstanding_balance_minor >= 0),
  credit_limit_minor BIGINT DEFAULT NULL CHECK (credit_limit_minor IS NULL OR credit_limit_minor >= 0),
  apr_bps INT NOT NULL DEFAULT 0 CHECK (apr_bps >= 0),
  promo_apr_bps INT DEFAULT NULL CHECK (promo_apr_bps IS NULL OR promo_apr_bps >= 0),
  promo_expiry_date DATE,
  min_monthly_payment_minor BIGINT NOT NULL DEFAULT 0 CHECK (min_monthly_payment_minor >= 0),
  agreed_monthly_payment_minor BIGINT NOT NULL DEFAULT 0 CHECK (agreed_monthly_payment_minor >= 0),
  payment_day INT CHECK (payment_day IS NULL OR (payment_day BETWEEN 1 AND 31)),
  expected_completion_date DATE,
  early_settlement_minor BIGINT DEFAULT NULL CHECK (early_settlement_minor IS NULL OR early_settlement_minor >= 0),
  transfer_fee_bps INT DEFAULT 0 CHECK (transfer_fee_bps IS NULL OR transfer_fee_bps >= 0),
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT debts_debt_type_check CHECK (
    debt_type IN (
      'credit_card',
      'personal_loan',
      'vehicle_finance',
      'interest_free_instalment',
      'bnpl',
      'family_loan',
      'overdraft',
      'other'
    )
  ),
  CONSTRAINT debts_repayment_structure_check CHECK (
    repayment_structure IN ('revolving', 'fixed_term')
  ),
  CONSTRAINT debts_owner_scope_check CHECK (
    owner_scope IN ('personal', 'household')
  ),
  CONSTRAINT debts_status_check CHECK (
    status IN ('active', 'paid_off', 'transferred', 'closed')
  )
);

CREATE INDEX IF NOT EXISTS idx_debts_user_status
  ON public.debts (user_id, status);

CREATE INDEX IF NOT EXISTS idx_debts_promo_expiry
  ON public.debts (promo_expiry_date)
  WHERE promo_expiry_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_debts_linked_account
  ON public.debts (linked_account_id)
  WHERE linked_account_id IS NOT NULL;

-- 2. Non-recursive SECURITY DEFINER helper enforcing strict personal vs household debt access
CREATE OR REPLACE FUNCTION public.can_access_debt(p_debt_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.debts d
    WHERE d.id = p_debt_id
      AND (
        d.user_id = p_user_id
        OR (
          d.owner_scope = 'household'
          AND d.user_id IN (SELECT public.get_household_member_ids(p_user_id))
        )
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.can_access_debt(UUID, UUID) TO authenticated;

-- 3. Enable RLS on public.debts (Rules F4 & F6)
ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own and household debts" ON public.debts;
CREATE POLICY "Users can view own and household debts"
  ON public.debts
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      owner_scope = 'household'
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Users can insert own debts" ON public.debts;
CREATE POLICY "Users can insert own debts"
  ON public.debts
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (linked_account_id IS NULL OR public.can_access_account(linked_account_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Users can update own and household debts" ON public.debts;
CREATE POLICY "Users can update own and household debts"
  ON public.debts
  FOR UPDATE
  USING (
    user_id = auth.uid()
    OR (
      owner_scope = 'household'
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (
      owner_scope = 'household'
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Users can delete own debts" ON public.debts;
CREATE POLICY "Users can delete own debts"
  ON public.debts
  FOR DELETE
  USING (user_id = auth.uid());

-- 4. Create public.debt_payments table (PRD Section 4.1 H)
CREATE TABLE IF NOT EXISTS public.debt_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id UUID NOT NULL REFERENCES public.debts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  payment_date DATE NOT NULL,
  total_minor BIGINT NOT NULL CHECK (total_minor > 0),
  principal_minor BIGINT NOT NULL CHECK (principal_minor >= 0),
  interest_minor BIGINT NOT NULL DEFAULT 0 CHECK (interest_minor >= 0),
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  payment_kind TEXT NOT NULL DEFAULT 'scheduled',
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT debt_payments_kind_check CHECK (
    payment_kind IN ('scheduled', 'overpayment', 'partial', 'settlement', 'balance_transfer')
  ),
  CONSTRAINT debt_payments_breakdown_sum_check CHECK (
    principal_minor + interest_minor + fee_minor = total_minor
  )
);

CREATE INDEX IF NOT EXISTS idx_debt_payments_debt_date
  ON public.debt_payments (debt_id, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_debt_payments_transaction_id
  ON public.debt_payments (transaction_id)
  WHERE transaction_id IS NOT NULL;

-- 5. Enable RLS on public.debt_payments
ALTER TABLE public.debt_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view accessible debt payments" ON public.debt_payments;
CREATE POLICY "Users can view accessible debt payments"
  ON public.debt_payments
  FOR SELECT
  USING (public.can_access_debt(debt_id, auth.uid()));

DROP POLICY IF EXISTS "Users can insert payments on accessible debts" ON public.debt_payments;
CREATE POLICY "Users can insert payments on accessible debts"
  ON public.debt_payments
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_debt(debt_id, auth.uid())
  );

DROP POLICY IF EXISTS "Users can update own debt payments" ON public.debt_payments;
CREATE POLICY "Users can update own debt payments"
  ON public.debt_payments
  FOR UPDATE
  USING (
    user_id = auth.uid()
    AND public.can_access_debt(debt_id, auth.uid())
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_debt(debt_id, auth.uid())
  );

DROP POLICY IF EXISTS "Users can delete own debt payments" ON public.debt_payments;
CREATE POLICY "Users can delete own debt payments"
  ON public.debt_payments
  FOR DELETE
  USING (
    user_id = auth.uid()
    AND public.can_access_debt(debt_id, auth.uid())
  );

-- 6. Attach deferred FK from public.planned_events.debt_id -> public.debts(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'planned_events_debt_id_fkey'
      AND conrelid = 'public.planned_events'::regclass
  ) THEN
    ALTER TABLE public.planned_events
      ADD CONSTRAINT planned_events_debt_id_fkey
      FOREIGN KEY (debt_id) REFERENCES public.debts(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_planned_events_debt_id
  ON public.planned_events (debt_id)
  WHERE debt_id IS NOT NULL;
