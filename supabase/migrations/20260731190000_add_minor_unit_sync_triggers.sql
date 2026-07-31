-- Migration: Add Minor Unit Sync Triggers and Joint Account Membership Provisioning
-- Created at: 20260731190000

-- 1. Create a function to automatically synchronize balance_minor before insert/update on accounts
CREATE OR REPLACE FUNCTION public.sync_account_balance_minor()
RETURNS trigger AS $$
BEGIN
  NEW.balance_minor := COALESCE(ROUND(NEW.balance * 100), 0);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sync_account_balance_minor_trigger ON public.accounts;
CREATE TRIGGER sync_account_balance_minor_trigger
  BEFORE INSERT OR UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.sync_account_balance_minor();


-- 2. Create a function to automatically synchronize amount_minor before insert/update on transactions
CREATE OR REPLACE FUNCTION public.sync_transaction_amount_minor()
RETURNS trigger AS $$
BEGIN
  NEW.amount_minor := COALESCE(ROUND(NEW.amount * 100), 0);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sync_transaction_amount_minor_trigger ON public.transactions;
CREATE TRIGGER sync_transaction_amount_minor_trigger
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_amount_minor();


-- 3. Create a function to automatically provision account memberships based on is_joint
CREATE OR REPLACE FUNCTION public.sync_account_memberships()
RETURNS trigger AS $$
DECLARE
  part_id uuid;
  house_id uuid;
BEGIN
  -- Find canonical household and partner
  SELECT household_id INTO house_id 
  FROM public.household_members 
  WHERE user_id = NEW.user_id 
  LIMIT 1;

  IF house_id IS NOT NULL THEN
    SELECT user_id INTO part_id 
    FROM public.household_members 
    WHERE household_id = house_id AND user_id <> NEW.user_id 
    LIMIT 1;
  END IF;

  -- Enforce membership rows
  IF NEW.is_joint = true THEN
    -- Clear any personal membership of the owner to replace with joint_owner role
    DELETE FROM public.account_members WHERE account_id = NEW.id;

    INSERT INTO public.account_members (account_id, user_id, role, ownership_percentage)
    VALUES (NEW.id, NEW.user_id, 'joint_owner', 50);

    IF part_id IS NOT NULL THEN
      INSERT INTO public.account_members (account_id, user_id, role, ownership_percentage)
      VALUES (NEW.id, part_id, 'joint_owner', 50)
      ON CONFLICT (account_id, user_id) DO UPDATE 
      SET ownership_percentage = 50, role = 'joint_owner';
    END IF;
  ELSE
    -- Personal account: Delete partner access and set owner to 100%
    DELETE FROM public.account_members WHERE account_id = NEW.id AND user_id <> NEW.user_id;

    INSERT INTO public.account_members (account_id, user_id, role, ownership_percentage)
    VALUES (NEW.id, NEW.user_id, 'owner', 100)
    ON CONFLICT (account_id, user_id) DO UPDATE 
    SET ownership_percentage = 100, role = 'owner';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS sync_account_memberships_trigger ON public.accounts;
CREATE TRIGGER sync_account_memberships_trigger
  AFTER INSERT OR UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.sync_account_memberships();
