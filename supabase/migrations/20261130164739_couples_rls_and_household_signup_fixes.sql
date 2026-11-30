-- Migration: Couples RLS Privacy Shield, Partner Allocations Writes, Account Types Policy & Signup Household Trigger
-- Created at: 20261130164739

-- =========================================================================
-- 1. Non-Recursive SECURITY DEFINER Helper Functions
--    (Breaks RLS cycles between transactions <-> transaction_allocations
--     and household_members <-> account_types)
-- =========================================================================

CREATE OR REPLACE FUNCTION public.get_household_member_ids(usr_id uuid)
RETURNS TABLE(member_user_id uuid) AS $$
BEGIN
  RETURN QUERY
  SELECT DISTINCT hm.user_id
  FROM public.household_members hm
  WHERE hm.household_id IN (
    SELECT hm2.household_id
    FROM public.household_members hm2
    WHERE hm2.user_id = usr_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.user_has_transaction_allocation(tx_id uuid, usr_id uuid)
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.transaction_allocations ta
    WHERE ta.transaction_id = tx_id
      AND ta.user_id = usr_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_transaction_visible_to_user(tx_id uuid, usr_id uuid)
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.transactions t
    WHERE t.id = tx_id
      AND (
        t.user_id = usr_id
        OR (
          t.is_hidden = false
          AND t.scope <> 'private'
          AND (
            EXISTS (
              SELECT 1
              FROM public.account_members am
              WHERE am.account_id = t.account_id
                AND am.user_id = usr_id
            )
            OR EXISTS (
              SELECT 1
              FROM public.transaction_allocations ta
              WHERE ta.transaction_id = t.id
                AND ta.user_id = usr_id
            )
          )
        )
      )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.can_manage_transaction_allocations(tx_id uuid, usr_id uuid)
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.transactions t
    WHERE t.id = tx_id
      AND (
        t.user_id = usr_id
        OR (
          t.is_hidden = false
          AND t.scope <> 'private'
          AND EXISTS (
            SELECT 1
            FROM public.account_members am
            WHERE am.account_id = t.account_id
              AND am.user_id = usr_id
          )
        )
      )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- =========================================================================
-- 2. Harden public.transactions RLS Policies (Strict scope = 'private' Shield)
-- =========================================================================

-- Drop legacy policy from 20260603213000 that bypassed account_members and scope
DROP POLICY IF EXISTS "Users can view transactions if they have access to the account" ON public.transactions;
DROP POLICY IF EXISTS "Owners have full access to transactions" ON public.transactions;
DROP POLICY IF EXISTS "Members can read visible transactions" ON public.transactions;
DROP POLICY IF EXISTS "Users can insert transactions into accounts they have access to" ON public.transactions;
DROP POLICY IF EXISTS "Users can update transactions on accounts they have access to" ON public.transactions;
DROP POLICY IF EXISTS "Users can delete transactions on accounts they have access to" ON public.transactions;

CREATE POLICY "Members can read visible transactions"
  ON public.transactions FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      is_hidden = false
      AND scope <> 'private'
      AND (
        EXISTS (
          SELECT 1
          FROM public.account_members am
          WHERE am.account_id = public.transactions.account_id
            AND am.user_id = auth.uid()
        )
        OR public.user_has_transaction_allocation(public.transactions.id, auth.uid())
      )
    )
  );

CREATE POLICY "Users can insert transactions into accounts they have access to"
  ON public.transactions FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (
      EXISTS (
        SELECT 1
        FROM public.account_members am
        WHERE am.account_id = public.transactions.account_id
          AND am.user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1
        FROM public.accounts a
        WHERE a.id = public.transactions.account_id
          AND a.user_id = auth.uid()
      )
    )
  );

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
      user_id = auth.uid()
      AND (
        EXISTS (
          SELECT 1
          FROM public.account_members am
          WHERE am.account_id = public.transactions.account_id
            AND am.user_id = auth.uid()
        )
        OR EXISTS (
          SELECT 1
          FROM public.accounts a
          WHERE a.id = public.transactions.account_id
            AND a.user_id = auth.uid()
        )
      )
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
  );

CREATE POLICY "Users can delete transactions on accounts they have access to"
  ON public.transactions FOR DELETE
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
  );


-- =========================================================================
-- 3. Upgrade public.transaction_allocations RLS Policies (Partner Split Writes)
-- =========================================================================

DROP POLICY IF EXISTS "Users can view allocations in their household" ON public.transaction_allocations;
DROP POLICY IF EXISTS "Users can manage allocations in their household" ON public.transaction_allocations;
DROP POLICY IF EXISTS "Users can insert allocations in their household" ON public.transaction_allocations;
DROP POLICY IF EXISTS "Users can update allocations in their household" ON public.transaction_allocations;
DROP POLICY IF EXISTS "Users can delete allocations in their household" ON public.transaction_allocations;

CREATE POLICY "Users can view allocations in their household"
  ON public.transaction_allocations FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      user_id IN (SELECT public.get_household_member_ids(auth.uid()))
      AND public.is_transaction_visible_to_user(transaction_id, auth.uid())
    )
  );

CREATE POLICY "Users can insert allocations in their household"
  ON public.transaction_allocations FOR INSERT
  WITH CHECK (
    public.can_manage_transaction_allocations(transaction_id, auth.uid())
    AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
  );

CREATE POLICY "Users can update allocations in their household"
  ON public.transaction_allocations FOR UPDATE
  USING (
    public.can_manage_transaction_allocations(transaction_id, auth.uid())
    AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
  )
  WITH CHECK (
    public.can_manage_transaction_allocations(transaction_id, auth.uid())
    AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
  );

CREATE POLICY "Users can delete allocations in their household"
  ON public.transaction_allocations FOR DELETE
  USING (
    public.can_manage_transaction_allocations(transaction_id, auth.uid())
    AND user_id IN (SELECT public.get_household_member_ids(auth.uid()))
  );


-- =========================================================================
-- 4. Fix public.account_types Partner SELECT Policy (user_id vs household_id bug)
-- =========================================================================

DROP POLICY IF EXISTS "Users can view partner account types" ON public.account_types;
CREATE POLICY "Users can view partner account types"
  ON public.account_types FOR SELECT
  USING (
    user_id IN (SELECT public.get_household_member_ids(auth.uid()))
  );


-- =========================================================================
-- 5. Update handle_new_user() to Auto-Provision Personal Household + Backfill
-- =========================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
DECLARE
  new_household_id uuid;
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (new.id, new.email)
  ON CONFLICT (id) DO NOTHING;

  -- Automatically provision a personal canonical household for every new signup
  IF NOT EXISTS (
    SELECT 1 FROM public.household_members WHERE user_id = new.id
  ) THEN
    INSERT INTO public.households DEFAULT VALUES RETURNING id INTO new_household_id;
    INSERT INTO public.household_members (household_id, user_id, role)
    VALUES (new_household_id, new.id, 'member')
    ON CONFLICT (household_id, user_id) DO NOTHING;
  END IF;

  -- Seed default natures
  PERFORM public.seed_default_natures(new.id);

  -- Seed default account types
  PERFORM public.seed_default_account_types(new.id);

  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Idempotent backfill: ensure every existing profile belongs to at least one household
DO $$
DECLARE
  profile_rec RECORD;
  new_household_id uuid;
BEGIN
  FOR profile_rec IN
    SELECT p.id
    FROM public.profiles p
    WHERE NOT EXISTS (
      SELECT 1 FROM public.household_members hm WHERE hm.user_id = p.id
    )
  LOOP
    INSERT INTO public.households DEFAULT VALUES RETURNING id INTO new_household_id;
    INSERT INTO public.household_members (household_id, user_id, role)
    VALUES (new_household_id, profile_rec.id, 'member')
    ON CONFLICT (household_id, user_id) DO NOTHING;
  END LOOP;
END;
$$;
