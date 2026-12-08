-- Part C, Phase 10, Milestone 10.3: Category classification defaults (Fixed/Variable & Essential/Discretionary)
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS default_expense_kind TEXT NOT NULL DEFAULT 'variable'
    CHECK (default_expense_kind IN ('fixed', 'variable')),
  ADD COLUMN IF NOT EXISTS default_priority TEXT NOT NULL DEFAULT 'discretionary'
    CHECK (default_priority IN ('essential', 'discretionary'));
