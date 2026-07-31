-- Migration: Add Absolute Partner Allocations, Households, and Settlements
-- Created at: 20260731170000

-- 1. Create Households and Members
CREATE TABLE IF NOT EXISTS public.households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.household_members (
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  joined_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  PRIMARY KEY (household_id, user_id)
);

-- 2. Create Account Memberships
CREATE TABLE IF NOT EXISTS public.account_members (
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner',
  ownership_percentage integer NOT NULL DEFAULT 100 CHECK (ownership_percentage >= 0 AND ownership_percentage <= 100),
  PRIMARY KEY (account_id, user_id)
);

-- 3. Create Settlements
CREATE TABLE IF NOT EXISTS public.settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  from_account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  settled_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  created_by_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  CHECK (from_user_id <> to_user_id)
);

-- 4. Alter accounts and transactions safely with staged migration (Keep legacy, add nullable minor-unit columns)
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS balance_minor bigint;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS is_joint boolean DEFAULT false NOT NULL;

ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS amount_minor bigint;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS paid_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS created_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 5. Create Transaction Allocations
CREATE TABLE IF NOT EXISTS public.transaction_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE (transaction_id, user_id)
);

-- 6. Retroactive Backfill Calculations (Staged backfill)
-- Backfill balance_minor
UPDATE public.accounts SET balance_minor = ROUND(balance * 100) WHERE balance_minor IS NULL;
ALTER TABLE public.accounts ALTER COLUMN balance_minor SET NOT NULL;

-- Backfill transactions.amount_minor, paid_by_id, and created_by_id
UPDATE public.transactions SET amount_minor = ROUND(amount * 100) WHERE amount_minor IS NULL;
UPDATE public.transactions SET paid_by_id = user_id WHERE paid_by_id IS NULL;
UPDATE public.transactions SET created_by_id = user_id WHERE created_by_id IS NULL;

ALTER TABLE public.transactions ALTER COLUMN amount_minor SET NOT NULL;
ALTER TABLE public.transactions ALTER COLUMN created_by_id SET NOT NULL;

-- Backfill account_members for existing accounts (All existing accounts default to 100% ownership)
INSERT INTO public.account_members (account_id, user_id, role, ownership_percentage)
SELECT id, user_id, 'owner', 100 FROM public.accounts
ON CONFLICT (account_id, user_id) DO NOTHING;

-- Backfill transaction_allocations for existing transactions (All existing transactions allocated 100% to creator)
INSERT INTO public.transaction_allocations (transaction_id, user_id, amount_minor)
SELECT id, user_id, amount_minor FROM public.transactions
ON CONFLICT (transaction_id, user_id) DO NOTHING;

-- 7. Backfill Canonical Households based on accepted profile shares
DO $$
DECLARE
  share RECORD;
  new_household_id uuid;
BEGIN
  FOR share IN 
    SELECT DISTINCT sharer_id, shared_with_user_id 
    FROM public.profile_shares 
    WHERE status = 'accepted' AND shared_with_user_id IS NOT NULL
  LOOP
    -- Check if either user is already in a household
    SELECT household_id INTO new_household_id 
    FROM public.household_members 
    WHERE user_id = share.sharer_id OR user_id = share.shared_with_user_id 
    LIMIT 1;

    IF new_household_id IS NULL THEN
      INSERT INTO public.households (id) VALUES (gen_random_uuid()) RETURNING id INTO new_household_id;
    END IF;

    INSERT INTO public.household_members (household_id, user_id, role)
    VALUES (new_household_id, share.sharer_id, 'member')
    ON CONFLICT (household_id, user_id) DO NOTHING;

    INSERT INTO public.household_members (household_id, user_id, role)
    VALUES (new_household_id, share.shared_with_user_id, 'member')
    ON CONFLICT (household_id, user_id) DO NOTHING;
  END LOOP;
END;
$$;

-- Create households for single users not in any household yet
DO $$
DECLARE
  user_rec RECORD;
  new_household_id uuid;
BEGIN
  FOR user_rec IN 
    SELECT id FROM public.profiles 
    WHERE id NOT IN (SELECT user_id FROM public.household_members)
  LOOP
    INSERT INTO public.households (id) VALUES (gen_random_uuid()) RETURNING id INTO new_household_id;
    INSERT INTO public.household_members (household_id, user_id, role)
    VALUES (new_household_id, user_rec.id, 'member');
  END LOOP;
END;
$$;

-- 8. Add Deferred Allocation-Total Sum Check Constraint Trigger
CREATE OR REPLACE FUNCTION public.verify_transaction_allocations_total()
RETURNS trigger AS $$
DECLARE
  alloc_sum bigint;
  tx_amount bigint;
  tx_type text;
  tx_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    tx_id := OLD.transaction_id;
  ELSE
    tx_id := NEW.transaction_id;
  END IF;

  -- Retrieve transaction details
  SELECT amount_minor, type INTO tx_amount, tx_type
  FROM public.transactions
  WHERE id = tx_id;

  -- Only check expenses
  IF tx_type = 'expense' THEN
    SELECT COALESCE(SUM(amount_minor), 0) INTO alloc_sum
    FROM public.transaction_allocations
    WHERE transaction_id = tx_id;

    IF alloc_sum <> tx_amount THEN
      RAISE EXCEPTION 'Transaction allocations total (%) does not equal transaction amount_minor (%) for transaction %', alloc_sum, tx_amount, tx_id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS verify_transaction_allocations_trigger ON public.transaction_allocations;
CREATE CONSTRAINT TRIGGER verify_transaction_allocations_trigger
  AFTER INSERT OR UPDATE OR DELETE ON public.transaction_allocations
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_transaction_allocations_total();

-- 9. Complete Row-Level Security (RLS) Configuration
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;

-- Households Policies
DROP POLICY IF EXISTS "Users can view households they belong to" ON public.households;
CREATE POLICY "Users can view households they belong to" ON public.households
  FOR SELECT USING (
    exists (
      select 1 from public.household_members
      where household_id = public.households.id and user_id = auth.uid()
    )
  );

-- Household Members Policies
DROP POLICY IF EXISTS "Members can view household member lists" ON public.household_members;
CREATE POLICY "Members can view household member lists" ON public.household_members
  FOR SELECT USING (
    exists (
      select 1 from public.household_members hm
      where hm.household_id = public.household_members.household_id and hm.user_id = auth.uid()
    )
  );

-- Account Members Policies
DROP POLICY IF EXISTS "Members can view account memberships" ON public.account_members;
CREATE POLICY "Members can view account memberships" ON public.account_members
  FOR SELECT USING (
    exists (
      select 1 from public.household_members hm
      where hm.user_id = public.account_members.user_id and hm.household_id in (
        select household_id from public.household_members where user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can manage own account memberships" ON public.account_members;
CREATE POLICY "Users can manage own account memberships" ON public.account_members
  FOR ALL USING (
    user_id = auth.uid()
  );

-- Transaction Allocations Policies
DROP POLICY IF EXISTS "Users can view allocations in their household" ON public.transaction_allocations;
CREATE POLICY "Users can view allocations in their household" ON public.transaction_allocations
  FOR SELECT USING (
    exists (
      select 1 from public.household_members hm
      where hm.user_id = public.transaction_allocations.user_id and hm.household_id in (
        select household_id from public.household_members where user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can manage allocations in their household" ON public.transaction_allocations;
CREATE POLICY "Users can manage allocations in their household" ON public.transaction_allocations
  FOR ALL USING (
    exists (
      select 1 from public.household_members hm
      where hm.user_id = public.transaction_allocations.user_id and hm.user_id = auth.uid()
    )
  );

-- Settlements Policies
DROP POLICY IF EXISTS "Users can view settlements they are part of" ON public.settlements;
CREATE POLICY "Users can view settlements they are part of" ON public.settlements
  FOR SELECT USING (
    from_user_id = auth.uid() OR to_user_id = auth.uid() OR created_by_id = auth.uid()
  );

DROP POLICY IF EXISTS "Users can create settlements they are part of" ON public.settlements;
CREATE POLICY "Users can create settlements they are part of" ON public.settlements
  FOR INSERT WITH CHECK (
    created_by_id = auth.uid() AND (from_user_id = auth.uid() OR to_user_id = auth.uid())
  );

-- Redefine Account Policies
DROP POLICY IF EXISTS "Owners have full access to accounts" ON public.accounts;
CREATE POLICY "Owners have full access to accounts" ON public.accounts
  FOR ALL USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Shared users can view accounts" ON public.accounts;
CREATE POLICY "Shared users can view accounts" ON public.accounts
  FOR SELECT USING (
    exists (
      select 1 from public.account_members
      where account_id = public.accounts.id and user_id = auth.uid()
    )
  );

-- Redefine Transactions Policies
DROP POLICY IF EXISTS "Owners have full access to transactions" ON public.transactions;
CREATE POLICY "Owners have full access to transactions" ON public.transactions
  FOR ALL USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Members can read visible transactions" ON public.transactions;
CREATE POLICY "Members can read visible transactions" ON public.transactions
  FOR SELECT USING (
    exists (
      select 1 from public.account_members
      where account_id = public.transactions.account_id and user_id = auth.uid()
    )
    OR
    exists (
      select 1 from public.transaction_allocations
      where transaction_id = public.transactions.id and user_id = auth.uid()
    )
  );
