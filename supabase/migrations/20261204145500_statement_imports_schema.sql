-- Phase 8, Milestone 8.1: UK Bank Statement Imports (`statement_imports`, `statement_import_rows`, idempotency & RLS)
-- Non-destructive additive forward migration (PRD Section 4.1 L & Rule F12).

-- 1. Idempotently ensure transactions.import_fingerprint column & partial unique index exist
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS import_fingerprint TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_account_import_fingerprint
  ON public.transactions (account_id, import_fingerprint)
  WHERE import_fingerprint IS NOT NULL;

-- 2. Create public.statement_imports (metadata & reconciliation only — zero raw statement file storage)
CREATE TABLE IF NOT EXISTS public.statement_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  institution TEXT NOT NULL,
  file_format TEXT NOT NULL,
  file_name TEXT,
  file_hash TEXT NOT NULL,
  opening_balance_minor BIGINT,
  closing_balance_minor BIGINT,
  reconciled_balance_diff_minor BIGINT,
  statement_period_start DATE,
  statement_period_end DATE,
  status TEXT NOT NULL DEFAULT 'review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  confirmed_at TIMESTAMPTZ,
  CONSTRAINT statement_imports_account_file_hash_unique UNIQUE (account_id, file_hash),
  CONSTRAINT statement_imports_institution_check CHECK (
    institution IN ('hsbc', 'chase', 'revolut', 'generic_csv')
  ),
  CONSTRAINT statement_imports_file_format_check CHECK (
    file_format IN ('csv', 'pdf')
  ),
  CONSTRAINT statement_imports_status_check CHECK (
    status IN ('review', 'confirmed', 'cancelled')
  )
);

CREATE INDEX IF NOT EXISTS idx_statement_imports_user_created
  ON public.statement_imports (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_statement_imports_account_created
  ON public.statement_imports (account_id, created_at DESC);

-- 3. Non-recursive SECURITY DEFINER helper for statement_import_rows RLS
CREATE OR REPLACE FUNCTION public.can_access_statement_import(p_import_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.statement_imports si
    WHERE si.id = p_import_id
      AND (
        si.user_id = p_user_id
        OR EXISTS (
          SELECT 1
          FROM public.account_members am
          WHERE am.account_id = si.account_id
            AND am.user_id = p_user_id
        )
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.can_access_statement_import(UUID, UUID) TO authenticated;

-- 4. Create public.statement_import_rows (review queue rows before explicit confirmation)
CREATE TABLE IF NOT EXISTS public.statement_import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id UUID NOT NULL REFERENCES public.statement_imports(id) ON DELETE CASCADE,
  row_index INT NOT NULL CHECK (row_index >= 0),
  tx_date DATE NOT NULL,
  raw_description TEXT NOT NULL,
  merchant_normalized TEXT,
  amount_minor BIGINT NOT NULL,
  balance_after_minor BIGINT,
  suggested_type TEXT NOT NULL DEFAULT 'expense',
  suggested_category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  suggested_transfer_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  suggested_debt_id UUID REFERENCES public.debts(id) ON DELETE SET NULL,
  confidence_score INT NOT NULL DEFAULT 0 CHECK (confidence_score BETWEEN 0 AND 100),
  row_status TEXT NOT NULL DEFAULT 'ready',
  fingerprint TEXT NOT NULL,
  committed_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  CONSTRAINT statement_import_rows_import_row_index_unique UNIQUE (import_id, row_index),
  CONSTRAINT statement_import_rows_suggested_type_check CHECK (
    suggested_type IN ('expense', 'income', 'refund', 'transfer', 'debt_payment')
  ),
  CONSTRAINT statement_import_rows_row_status_check CHECK (
    row_status IN ('ready', 'review_required', 'duplicate', 'skipped', 'committed')
  )
);

CREATE INDEX IF NOT EXISTS idx_statement_import_rows_import_idx
  ON public.statement_import_rows (import_id, row_index);

CREATE INDEX IF NOT EXISTS idx_statement_import_rows_fingerprint
  ON public.statement_import_rows (fingerprint);

-- 5. Strict Row-Level Security (Rules F4, F6 & F12)
ALTER TABLE public.statement_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.statement_import_rows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view accessible statement imports" ON public.statement_imports;
CREATE POLICY "Users can view accessible statement imports"
  ON public.statement_imports
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.account_members am
      WHERE am.account_id = statement_imports.account_id
        AND am.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert own statement imports" ON public.statement_imports;
CREATE POLICY "Users can insert own statement imports"
  ON public.statement_imports
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (
      EXISTS (
        SELECT 1
        FROM public.accounts a
        WHERE a.id = statement_imports.account_id
          AND a.user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1
        FROM public.account_members am
        WHERE am.account_id = statement_imports.account_id
          AND am.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update accessible statement imports" ON public.statement_imports;
CREATE POLICY "Users can update accessible statement imports"
  ON public.statement_imports
  FOR UPDATE
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.account_members am
      WHERE am.account_id = statement_imports.account_id
        AND am.user_id = auth.uid()
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.account_members am
      WHERE am.account_id = statement_imports.account_id
        AND am.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own statement imports" ON public.statement_imports;
CREATE POLICY "Users can delete own statement imports"
  ON public.statement_imports
  FOR DELETE
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can view accessible statement import rows" ON public.statement_import_rows;
CREATE POLICY "Users can view accessible statement import rows"
  ON public.statement_import_rows
  FOR SELECT
  USING (public.can_access_statement_import(import_id, auth.uid()));

DROP POLICY IF EXISTS "Users can insert accessible statement import rows" ON public.statement_import_rows;
CREATE POLICY "Users can insert accessible statement import rows"
  ON public.statement_import_rows
  FOR INSERT
  WITH CHECK (public.can_access_statement_import(import_id, auth.uid()));

DROP POLICY IF EXISTS "Users can update accessible statement import rows" ON public.statement_import_rows;
CREATE POLICY "Users can update accessible statement import rows"
  ON public.statement_import_rows
  FOR UPDATE
  USING (public.can_access_statement_import(import_id, auth.uid()))
  WITH CHECK (public.can_access_statement_import(import_id, auth.uid()));

DROP POLICY IF EXISTS "Users can delete own statement import rows" ON public.statement_import_rows;
CREATE POLICY "Users can delete own statement import rows"
  ON public.statement_import_rows
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM public.statement_imports si
      WHERE si.id = statement_import_rows.import_id
        AND si.user_id = auth.uid()
    )
  );
