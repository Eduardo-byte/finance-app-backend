-- Migration: Schema extensions for Transfers, Settlements, Account Purposes & Responsibility Modes (Phase 3, Milestone 3.1)
-- Created at: 20261201114500

-- =========================================================================
-- 1. Account Classification & Credit/Overdraft Guardrails (public.accounts)
-- =========================================================================

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS account_purpose TEXT NOT NULL DEFAULT 'spending',
  ADD COLUMN IF NOT EXISTS credit_limit_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS overdraft_limit_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS institution TEXT;

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_account_purpose_check,
  ADD CONSTRAINT accounts_account_purpose_check
    CHECK (account_purpose IN ('spending', 'savings', 'emergency_fund', 'credit_card', 'investment')),
  DROP CONSTRAINT IF EXISTS accounts_credit_limit_minor_check,
  ADD CONSTRAINT accounts_credit_limit_minor_check
    CHECK (credit_limit_minor >= 0),
  DROP CONSTRAINT IF EXISTS accounts_overdraft_limit_minor_check,
  ADD CONSTRAINT accounts_overdraft_limit_minor_check
    CHECK (overdraft_limit_minor >= 0),
  DROP CONSTRAINT IF EXISTS accounts_institution_check,
  ADD CONSTRAINT accounts_institution_check
    CHECK (institution IS NULL OR institution IN ('hsbc', 'chase', 'revolut', 'lloyds', 'monzo', 'other'));

-- Backfill account_purpose for pre-existing accounts based on legacy type
UPDATE public.accounts
SET account_purpose = CASE
  WHEN lower(type) = 'savings' THEN 'savings'
  WHEN lower(type) IN ('credit', 'credit_card') THEN 'credit_card'
  WHEN lower(type) IN ('investment', 'isa') THEN 'investment'
  ELSE account_purpose
END
WHERE account_purpose = 'spending';


-- =========================================================================
-- 2. Transaction Extensions: Transfers, Responsibility, Status & Import Prep
-- =========================================================================

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS transfer_to_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS linked_recurring_id UUID REFERENCES public.recurring_transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS responsibility_type TEXT NOT NULL DEFAULT 'personal',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'posted',
  ADD COLUMN IF NOT EXISTS merchant_normalized TEXT,
  ADD COLUMN IF NOT EXISTS import_fingerprint TEXT;

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_responsibility_type_check,
  ADD CONSTRAINT transactions_responsibility_type_check
    CHECK (responsibility_type IN ('personal', 'agreed_responsibility', 'reimbursable_split')),
  DROP CONSTRAINT IF EXISTS transactions_status_check,
  ADD CONSTRAINT transactions_status_check
    CHECK (status IN ('pending', 'posted')),
  DROP CONSTRAINT IF EXISTS transactions_transfer_distinct_accounts_check,
  ADD CONSTRAINT transactions_transfer_distinct_accounts_check
    CHECK (transfer_to_account_id IS NULL OR transfer_to_account_id <> account_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_account_import_fingerprint
  ON public.transactions (account_id, import_fingerprint)
  WHERE import_fingerprint IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_transfer_to_account_id
  ON public.transactions (transfer_to_account_id)
  WHERE transfer_to_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_linked_recurring_id
  ON public.transactions (linked_recurring_id)
  WHERE linked_recurring_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_pending_status
  ON public.transactions (status)
  WHERE status = 'pending';

-- Backfill existing cross-partner split transactions so Couple Ledger balances stay intact
UPDATE public.transactions t
SET responsibility_type = 'reimbursable_split'
WHERE t.responsibility_type = 'personal'
  AND t.type IN ('expense', 'refund')
  AND t.paid_by_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.transaction_allocations ta
    WHERE ta.transaction_id = t.id
      AND ta.user_id <> t.paid_by_id
      AND ta.amount_minor > 0
  );


-- =========================================================================
-- 3. Settlements Extensions & RLS Hardening (public.settlements)
-- =========================================================================

ALTER TABLE public.settlements
  ADD COLUMN IF NOT EXISTS to_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS note TEXT;

ALTER TABLE public.settlements
  DROP CONSTRAINT IF EXISTS settlements_distinct_accounts_check,
  ADD CONSTRAINT settlements_distinct_accounts_check
    CHECK (from_account_id IS NULL OR to_account_id IS NULL OR from_account_id <> to_account_id);

DROP POLICY IF EXISTS "Users can create settlements they are part of" ON public.settlements;
CREATE POLICY "Users can create settlements they are part of"
  ON public.settlements FOR INSERT
  WITH CHECK (
    created_by_id = auth.uid()
    AND (from_user_id = auth.uid() OR to_user_id = auth.uid())
    AND from_user_id IN (SELECT public.get_household_member_ids(auth.uid()))
    AND to_user_id IN (SELECT public.get_household_member_ids(auth.uid()))
  );

DROP POLICY IF EXISTS "Users can delete settlements they are part of" ON public.settlements;
CREATE POLICY "Users can delete settlements they are part of"
  ON public.settlements FOR DELETE
  USING (
    created_by_id = auth.uid()
    OR from_user_id = auth.uid()
    OR to_user_id = auth.uid()
  );


-- =========================================================================
-- 4. Transfer Destination RLS Guard Helper & Transactions Write Policies
-- =========================================================================

CREATE OR REPLACE FUNCTION public.can_access_account(target_account_id uuid, usr_id uuid)
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.accounts a
    WHERE a.id = target_account_id
      AND a.user_id = usr_id
  ) OR EXISTS (
    SELECT 1
    FROM public.account_members am
    WHERE am.account_id = target_account_id
      AND am.user_id = usr_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS "Users can insert transactions into accounts they have access to" ON public.transactions;
CREATE POLICY "Users can insert transactions into accounts they have access to"
  ON public.transactions FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_account(public.transactions.account_id, auth.uid())
    AND (
      public.transactions.transfer_to_account_id IS NULL
      OR public.can_access_account(public.transactions.transfer_to_account_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update transactions on accounts they have access to" ON public.transactions;
CREATE POLICY "Users can update transactions on accounts they have access to"
  ON public.transactions FOR UPDATE
  USING (
    user_id = auth.uid()
    OR (
      is_hidden = false
      AND scope <> 'private'
      AND EXISTS (
        SELECT 1
        FROM public.account_members am
        WHERE am.account_id = public.transactions.account_id
          AND am.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    (
      (
        user_id = auth.uid()
        AND public.can_access_account(public.transactions.account_id, auth.uid())
      )
      OR (
        is_hidden = false
        AND scope <> 'private'
        AND EXISTS (
          SELECT 1
          FROM public.account_members am
          WHERE am.account_id = public.transactions.account_id
            AND am.user_id = auth.uid()
        )
      )
    )
    AND (
      public.transactions.transfer_to_account_id IS NULL
      OR public.can_access_account(public.transactions.transfer_to_account_id, auth.uid())
    )
  );


-- =========================================================================
-- 5. Upgrade update_account_balance() for Transfers, Refunds & Posted Status
-- =========================================================================

CREATE OR REPLACE FUNCTION public.update_account_balance()
RETURNS trigger AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    IF (NEW.status = 'posted') THEN
      IF (NEW.type = 'transfer') THEN
        UPDATE public.accounts
        SET balance = balance - NEW.amount
        WHERE id = NEW.account_id;

        IF (NEW.transfer_to_account_id IS NOT NULL) THEN
          UPDATE public.accounts
          SET balance = balance + NEW.amount
          WHERE id = NEW.transfer_to_account_id;
        END IF;
      ELSIF (NEW.type IN ('income', 'refund')) THEN
        UPDATE public.accounts
        SET balance = balance + NEW.amount
        WHERE id = NEW.account_id;
      ELSE
        UPDATE public.accounts
        SET balance = balance - NEW.amount
        WHERE id = NEW.account_id;
      END IF;
    END IF;

  ELSIF (TG_OP = 'UPDATE') THEN
    -- Reverse old balance impact when previously posted
    IF (OLD.status = 'posted') THEN
      IF (OLD.type = 'transfer') THEN
        UPDATE public.accounts
        SET balance = balance + OLD.amount
        WHERE id = OLD.account_id;

        IF (OLD.transfer_to_account_id IS NOT NULL) THEN
          UPDATE public.accounts
          SET balance = balance - OLD.amount
          WHERE id = OLD.transfer_to_account_id;
        END IF;
      ELSIF (OLD.type IN ('income', 'refund')) THEN
        UPDATE public.accounts
        SET balance = balance - OLD.amount
        WHERE id = OLD.account_id;
      ELSE
        UPDATE public.accounts
        SET balance = balance + OLD.amount
        WHERE id = OLD.account_id;
      END IF;
    END IF;

    -- Apply new balance impact when currently posted
    IF (NEW.status = 'posted') THEN
      IF (NEW.type = 'transfer') THEN
        UPDATE public.accounts
        SET balance = balance - NEW.amount
        WHERE id = NEW.account_id;

        IF (NEW.transfer_to_account_id IS NOT NULL) THEN
          UPDATE public.accounts
          SET balance = balance + NEW.amount
          WHERE id = NEW.transfer_to_account_id;
        END IF;
      ELSIF (NEW.type IN ('income', 'refund')) THEN
        UPDATE public.accounts
        SET balance = balance + NEW.amount
        WHERE id = NEW.account_id;
      ELSE
        UPDATE public.accounts
        SET balance = balance - NEW.amount
        WHERE id = NEW.account_id;
      END IF;
    END IF;

  ELSIF (TG_OP = 'DELETE') THEN
    IF (OLD.status = 'posted') THEN
      IF (OLD.type = 'transfer') THEN
        UPDATE public.accounts
        SET balance = balance + OLD.amount
        WHERE id = OLD.account_id;

        IF (OLD.transfer_to_account_id IS NOT NULL) THEN
          UPDATE public.accounts
          SET balance = balance - OLD.amount
          WHERE id = OLD.transfer_to_account_id;
        END IF;
      ELSIF (OLD.type IN ('income', 'refund')) THEN
        UPDATE public.accounts
        SET balance = balance - OLD.amount
        WHERE id = OLD.account_id;
      ELSE
        UPDATE public.accounts
        SET balance = balance + OLD.amount
        WHERE id = OLD.account_id;
      END IF;
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
