-- Migration: Add transaction scope column, sync trigger, and profile update permissions
-- Created at: 20260627000000

-- 1. Add scope column to public.transactions
ALTER TABLE public.transactions 
ADD COLUMN IF NOT EXISTS scope text DEFAULT 'shared' NOT NULL;

-- 2. Retroactively update existing hidden transactions to have 'private' scope
UPDATE public.transactions 
SET scope = 'private' 
WHERE is_hidden = true;

-- 3. Create helper function to synchronize is_hidden and scope columns
CREATE OR REPLACE FUNCTION public.sync_transaction_hidden_and_scope()
RETURNS trigger AS $$
BEGIN
  -- If scope is private, transaction is hidden
  IF NEW.scope = 'private' THEN
    NEW.is_hidden := true;
  -- If is_hidden is true, force scope to private
  ELSIF NEW.is_hidden = true THEN
    NEW.scope := 'private';
  -- Else ensure they are both visible and shared
  ELSE
    NEW.is_hidden := false;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Create trigger to sync scope and is_hidden BEFORE INSERT or UPDATE
DROP TRIGGER IF EXISTS sync_transaction_hidden_scope_trigger ON public.transactions;
CREATE TRIGGER sync_transaction_hidden_scope_trigger
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW EXECUTE PROCEDURE public.sync_transaction_hidden_and_scope();

-- 5. Add RLS policy to allow users to update their own profiles
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
