-- Migration: Fix sync_transaction_hidden_and_scope update-lock bug
-- Created at: 20260701000000

CREATE OR REPLACE FUNCTION public.sync_transaction_hidden_and_scope()
RETURNS trigger AS $$
BEGIN
  -- 1. Handle INSERT: Set default bidirectional sync
  IF TG_OP = 'INSERT' THEN
    IF NEW.scope = 'private' THEN
      NEW.is_hidden := true;
    ELSIF NEW.is_hidden = true THEN
      NEW.scope := 'private';
    ELSE
      NEW.is_hidden := false;
    END IF;

  -- 2. Handle UPDATE: Only sync if one of the columns is explicitly changing
  ELSIF TG_OP = 'UPDATE' THEN
    -- If scope changed, it is the primary source of truth
    IF NEW.scope IS DISTINCT FROM OLD.scope THEN
      IF NEW.scope = 'private' THEN
        NEW.is_hidden := true;
      ELSE
        NEW.is_hidden := false;
      END IF;
    -- Otherwise, if is_hidden changed (legacy support), sync scope to it
    ELSIF NEW.is_hidden IS DISTINCT FROM OLD.is_hidden THEN
      IF NEW.is_hidden = true THEN
        NEW.scope := 'private';
      ELSE
        -- Default to shared if unhidden, unless already household
        IF NEW.scope = 'private' THEN
          NEW.scope := 'shared';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Re-apply trigger (it is already bound, but we ensure it is correctly associated)
-- CREATE TRIGGER sync_transaction_hidden_scope_trigger
--   BEFORE INSERT OR UPDATE ON public.transactions
--   FOR EACH ROW EXECUTE PROCEDURE public.sync_transaction_hidden_and_scope();
