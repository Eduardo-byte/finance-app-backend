-- Phase 5, Milestone 5.1: Financial Calendar (`planned_events`) & Shared Recurring Bills
-- Non-destructive additive forward migration with strict PostgreSQL RLS (Rules F6 & F8).

-- 1. Create public.planned_events table (PRD Section 4.1 G)
CREATE TABLE IF NOT EXISTS public.planned_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  recurring_id UUID REFERENCES public.recurring_transactions(id) ON DELETE SET NULL,
  income_source_id UUID REFERENCES public.income_sources(id) ON DELETE SET NULL,
  debt_id UUID,
  reconciled_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'outflow',
  amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned',
  responsibility_type TEXT NOT NULL DEFAULT 'personal',
  scope TEXT NOT NULL DEFAULT 'shared',
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT planned_events_event_type_check CHECK (
    event_type IN (
      'income',
      'direct_debit',
      'standing_order',
      'bill',
      'credit_card_payment',
      'loan_repayment',
      'planned_shopping',
      'fuel',
      'holiday',
      'one_off',
      'savings_contribution',
      'promo_expiry',
      'loan_completion'
    )
  ),
  CONSTRAINT planned_events_direction_check CHECK (
    direction IN ('inflow', 'outflow', 'transfer', 'milestone')
  ),
  CONSTRAINT planned_events_status_check CHECK (
    status IN ('planned', 'due', 'paid', 'overdue', 'cancelled', 'skipped')
  ),
  CONSTRAINT planned_events_responsibility_type_check CHECK (
    responsibility_type IN ('personal', 'agreed_responsibility', 'reimbursable_split')
  ),
  CONSTRAINT planned_events_scope_check CHECK (
    scope IN ('private', 'shared', 'household')
  )
);

-- Indexes & idempotency constraints for recurring/income materialization (Rule F8)
CREATE INDEX IF NOT EXISTS idx_planned_events_user_due_date
  ON public.planned_events (user_id, due_date);

CREATE UNIQUE INDEX IF NOT EXISTS idx_planned_events_recurring_due
  ON public.planned_events (recurring_id, due_date)
  WHERE recurring_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_planned_events_income_due
  ON public.planned_events (income_source_id, due_date)
  WHERE income_source_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planned_events_reconciled_tx
  ON public.planned_events (reconciled_transaction_id)
  WHERE reconciled_transaction_id IS NOT NULL;

ALTER TABLE public.planned_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own and shared household planned events" ON public.planned_events;
CREATE POLICY "Users can view own and shared household planned events"
  ON public.planned_events
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      scope <> 'private'
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Users can insert own planned events" ON public.planned_events;
CREATE POLICY "Users can insert own planned events"
  ON public.planned_events
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (account_id IS NULL OR public.can_access_account(account_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Users can update own and shared household planned events" ON public.planned_events;
CREATE POLICY "Users can update own and shared household planned events"
  ON public.planned_events
  FOR UPDATE
  USING (
    user_id = auth.uid()
    OR (
      scope <> 'private'
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (
      scope <> 'private'
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Users can delete own planned events" ON public.planned_events;
CREATE POLICY "Users can delete own planned events"
  ON public.planned_events
  FOR DELETE
  USING (user_id = auth.uid());

-- 2. Link real transactions back to reconciled planned events (1-to-1 audit trail)
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS linked_planned_event_id UUID REFERENCES public.planned_events(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_linked_planned_event_id
  ON public.transactions (linked_planned_event_id)
  WHERE linked_planned_event_id IS NOT NULL;

-- 3. Extend recurring_transactions for household sharing & calendar metadata
ALTER TABLE public.recurring_transactions
  ADD COLUMN IF NOT EXISTS is_shared BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS responsibility_type TEXT NOT NULL DEFAULT 'personal',
  ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'bill';

ALTER TABLE public.recurring_transactions
  DROP CONSTRAINT IF EXISTS recurring_transactions_responsibility_type_check,
  ADD CONSTRAINT recurring_transactions_responsibility_type_check
    CHECK (responsibility_type IN ('personal', 'agreed_responsibility', 'reimbursable_split')),
  DROP CONSTRAINT IF EXISTS recurring_transactions_event_type_check,
  ADD CONSTRAINT recurring_transactions_event_type_check
    CHECK (
      event_type IN (
        'income',
        'direct_debit',
        'standing_order',
        'bill',
        'credit_card_payment',
        'loan_repayment',
        'planned_shopping',
        'fuel',
        'holiday',
        'one_off',
        'savings_contribution',
        'promo_expiry',
        'loan_completion'
      )
    );

-- Upgrade recurring_transactions RLS so shared bills are visible/updatable by household partner
DROP POLICY IF EXISTS "Users can manage their own recurring transactions" ON public.recurring_transactions;
DROP POLICY IF EXISTS "Users can view own and shared household recurring transactions" ON public.recurring_transactions;
DROP POLICY IF EXISTS "Users can insert own recurring transactions" ON public.recurring_transactions;
DROP POLICY IF EXISTS "Users can update own and shared household recurring transactions" ON public.recurring_transactions;
DROP POLICY IF EXISTS "Users can delete own recurring transactions" ON public.recurring_transactions;

CREATE POLICY "Users can view own and shared household recurring transactions"
  ON public.recurring_transactions
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      is_shared = true
      AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    )
  );

CREATE POLICY "Users can insert own recurring transactions"
  ON public.recurring_transactions
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_account(account_id, auth.uid())
  );

CREATE POLICY "Users can update own and shared household recurring transactions"
  ON public.recurring_transactions
  FOR UPDATE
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

CREATE POLICY "Users can delete own recurring transactions"
  ON public.recurring_transactions
  FOR DELETE
  USING (user_id = auth.uid());
