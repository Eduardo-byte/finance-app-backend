-- Migration: Support type = 'refund' in Account Balance & Allocation Triggers + Atomic Allocations Replacement RPC
-- Created at: 20261130171406

-- 1. Upgrade update_account_balance() so refunds credit account_id (just like income) and reverse cleanly on UPDATE/DELETE
CREATE OR REPLACE FUNCTION public.update_account_balance()
RETURNS trigger AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    IF (NEW.type IN ('income', 'refund')) THEN
      UPDATE public.accounts
      SET balance = balance + NEW.amount
      WHERE id = NEW.account_id;
    ELSE
      UPDATE public.accounts
      SET balance = balance - NEW.amount
      WHERE id = NEW.account_id;
    END IF;
  ELSIF (TG_OP = 'UPDATE') THEN
    -- Reverse the old transaction
    IF (OLD.type IN ('income', 'refund')) THEN
      UPDATE public.accounts
      SET balance = balance - OLD.amount
      WHERE id = OLD.account_id;
    ELSE
      UPDATE public.accounts
      SET balance = balance + OLD.amount
      WHERE id = OLD.account_id;
    END IF;

    -- Apply the new transaction
    IF (NEW.type IN ('income', 'refund')) THEN
      UPDATE public.accounts
      SET balance = balance + NEW.amount
      WHERE id = NEW.account_id;
    ELSE
      UPDATE public.accounts
      SET balance = balance - NEW.amount
      WHERE id = NEW.account_id;
    END IF;
  ELSIF (TG_OP = 'DELETE') THEN
    IF (OLD.type IN ('income', 'refund')) THEN
      UPDATE public.accounts
      SET balance = balance - OLD.amount
      WHERE id = OLD.account_id;
    ELSE
      UPDATE public.accounts
      SET balance = balance + OLD.amount
      WHERE id = OLD.account_id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- 2. Enforce deferred allocation sum conservation on both 'expense' and 'refund' transactions (Rule F2)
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

  SELECT amount_minor, type INTO tx_amount, tx_type
  FROM public.transactions
  WHERE id = tx_id;

  IF tx_type IN ('expense', 'refund') THEN
    SELECT COALESCE(SUM(amount_minor), 0) INTO alloc_sum
    FROM public.transaction_allocations
    WHERE transaction_id = tx_id;

    IF alloc_sum <> tx_amount THEN
      RAISE EXCEPTION 'Transaction allocations total (%) does not equal transaction amount_minor (%) for transaction %', alloc_sum, tx_amount, tx_id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;


-- 3. Atomic SECURITY INVOKER RPC to replace all allocations for a transaction inside one SQL transaction
--    (Preserves caller's PostgreSQL RLS while letting DEFERRABLE INITIALLY DEFERRED verify_transaction_allocations_trigger validate at commit)
CREATE OR REPLACE FUNCTION public.replace_transaction_allocations(
  p_transaction_id uuid,
  p_allocations jsonb
)
RETURNS void AS $$
BEGIN
  DELETE FROM public.transaction_allocations
  WHERE transaction_id = p_transaction_id;

  IF p_allocations IS NOT NULL
     AND jsonb_typeof(p_allocations) = 'array'
     AND jsonb_array_length(p_allocations) > 0 THEN
    INSERT INTO public.transaction_allocations (transaction_id, user_id, amount_minor)
    SELECT
      p_transaction_id,
      (elem->>'user_id')::uuid,
      (elem->>'amount_minor')::bigint
    FROM jsonb_array_elements(p_allocations) AS elem;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.replace_transaction_allocations(uuid, jsonb) TO authenticated;
