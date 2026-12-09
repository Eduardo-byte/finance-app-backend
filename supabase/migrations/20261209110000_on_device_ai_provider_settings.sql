-- Migration: Phase 13, Milestone 13.2 — 4-Provider AI Settings (Phone vs Mac), Local Only & Per-Tier Model Overrides
-- Created at: 20261209110000

-- =========================================================================
-- 1. Drop legacy 3-provider constraint before upgrading existing rows
-- =========================================================================

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_ai_provider_order_check;

-- =========================================================================
-- 2. Backfill existing profiles to include 'on_device' without disrupting
--    each user's current top provider priority
-- =========================================================================

UPDATE public.profiles
SET ai_provider_order = array_append(ai_provider_order, 'on_device')
WHERE ai_provider_order IS NOT NULL
  AND NOT ('on_device' = ANY(ai_provider_order));

UPDATE public.profiles
SET ai_provider_order = ARRAY['openai', 'gemini', 'ollama', 'on_device']::TEXT[]
WHERE ai_provider_order IS NULL
   OR cardinality(ai_provider_order) <> 4
   OR NOT (ai_provider_order @> ARRAY['on_device', 'ollama', 'openai', 'gemini']::TEXT[])
   OR NOT (ai_provider_order <@ ARRAY['on_device', 'ollama', 'openai', 'gemini']::TEXT[]);

-- =========================================================================
-- 3. Upgrade default & add per-user Local Only + Per-Tier Model Preferences
-- =========================================================================

ALTER TABLE public.profiles
  ALTER COLUMN ai_provider_order
    SET DEFAULT ARRAY['openai', 'gemini', 'ollama', 'on_device']::TEXT[],
  ADD COLUMN IF NOT EXISTS ai_local_only BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_tier_models JSONB NOT NULL DEFAULT '{}'::jsonb;

-- =========================================================================
-- 4. Integrity Constraints (Exact 4-Tier Permutation & JSON Object Shape)
-- =========================================================================

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_ai_provider_order_check
    CHECK (
      cardinality(ai_provider_order) = 4
      AND ai_provider_order @> ARRAY['on_device', 'ollama', 'openai', 'gemini']::TEXT[]
      AND ai_provider_order <@ ARRAY['on_device', 'ollama', 'openai', 'gemini']::TEXT[]
    ),
  DROP CONSTRAINT IF EXISTS profiles_ai_tier_models_check,
  ADD CONSTRAINT profiles_ai_tier_models_check
    CHECK (jsonb_typeof(ai_tier_models) = 'object');

-- Note: Existing RLS policies on public.profiles strictly restrict UPDATE
-- to auth.uid() = id, so Eduardo (Pixel 11) and Monica (Pixel 9a) manage
-- their own 4-provider order, Local Only switch, and per-tier models
-- independently.
