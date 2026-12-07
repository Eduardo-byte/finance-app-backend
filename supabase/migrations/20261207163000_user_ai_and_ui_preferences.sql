-- Migration: Persist User AI & UI Preferences in public.profiles (Remove Local Storage for App Settings)
-- Created at: 20261207163000

-- =========================================================================
-- 1. User AI & Theme Preferences Columns on public.profiles
-- =========================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS show_ai_insights BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_provider_order TEXT[] NOT NULL DEFAULT ARRAY['openai', 'gemini', 'ollama']::TEXT[],
  ADD COLUMN IF NOT EXISTS selected_ai_model_id TEXT NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS theme_mode TEXT NOT NULL DEFAULT 'light';

-- =========================================================================
-- 2. Integrity Constraints (Zero Invalid Providers / Empty Models / Bad Themes)
-- =========================================================================

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_ai_provider_order_check,
  ADD CONSTRAINT profiles_ai_provider_order_check
    CHECK (
      cardinality(ai_provider_order) = 3
      AND ai_provider_order @> ARRAY['openai', 'gemini', 'ollama']::TEXT[]
      AND ai_provider_order <@ ARRAY['openai', 'gemini', 'ollama']::TEXT[]
    ),
  DROP CONSTRAINT IF EXISTS profiles_selected_ai_model_id_check,
  ADD CONSTRAINT profiles_selected_ai_model_id_check
    CHECK (char_length(trim(selected_ai_model_id)) > 0),
  DROP CONSTRAINT IF EXISTS profiles_theme_mode_check,
  ADD CONSTRAINT profiles_theme_mode_check
    CHECK (theme_mode IN ('light', 'dark'));

-- Note: Existing RLS policies on public.profiles already restrict UPDATE
-- strictly to auth.uid() = id, so each household partner owns and updates
-- their own AI & UI preferences independently.
