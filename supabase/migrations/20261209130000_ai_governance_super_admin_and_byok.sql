-- Migration: Phase 13, Milestone 13.5 — Public Multi-User AI Governance, Super Admin Role & Encrypted BYOK Credentials
-- Created at: 20261209130000

-- =========================================================================
-- 1. Add strictly guarded `role` column on public.profiles
-- =========================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check,
  ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('super_admin', 'user'));

-- Assign super_admin strictly to the app owners (Eduardo & Monica)
UPDATE public.profiles
SET role = 'super_admin'
WHERE LOWER(COALESCE(email, '')) IN (
    'primary.member@example.com',
    'partner.member@example.com'
  )
  OR id IN (
    SELECT id
    FROM auth.users
    WHERE LOWER(COALESCE(email, '')) IN (
      'primary.member@example.com',
      'partner.member@example.com'
    )
  );

-- Anti-privilege-escalation trigger: block authenticated/anon JWTs from changing or forging role
CREATE OR REPLACE FUNCTION public.prevent_profile_role_self_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(auth.role(), '') IN ('authenticated', 'anon') THEN
      NEW.role := 'user';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    IF COALESCE(auth.role(), '') IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'Role changes require server administrator privileges'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_self_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_self_escalation();

-- =========================================================================
-- 2. Create strictly owner-RLS-protected public.user_ai_credentials (BYOK)
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.user_ai_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('openai', 'gemini', 'ollama')),
  encrypted_secret TEXT,
  masked_preview TEXT,
  custom_base_url TEXT,
  connection_mode TEXT CHECK (connection_mode IN ('direct_lan', 'backend_https') OR connection_mode IS NULL),
  last_tested_at TIMESTAMPTZ,
  last_test_status TEXT CHECK (last_test_status IN ('ok', 'error') OR last_test_status IS NULL),
  last_test_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_ai_credentials_user_provider_unique UNIQUE (user_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_user_ai_credentials_user_id
  ON public.user_ai_credentials (user_id);

CREATE OR REPLACE FUNCTION public.touch_user_ai_credentials_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_user_ai_credentials_updated_at ON public.user_ai_credentials;
CREATE TRIGGER trg_touch_user_ai_credentials_updated_at
  BEFORE UPDATE ON public.user_ai_credentials
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_user_ai_credentials_updated_at();

ALTER TABLE public.user_ai_credentials ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_ai_credentials FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_ai_credentials TO authenticated;

DROP POLICY IF EXISTS "Users can view own AI credentials" ON public.user_ai_credentials;
CREATE POLICY "Users can view own AI credentials"
  ON public.user_ai_credentials
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own AI credentials" ON public.user_ai_credentials;
CREATE POLICY "Users can insert own AI credentials"
  ON public.user_ai_credentials
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own AI credentials" ON public.user_ai_credentials;
CREATE POLICY "Users can update own AI credentials"
  ON public.user_ai_credentials
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own AI credentials" ON public.user_ai_credentials;
CREATE POLICY "Users can delete own AI credentials"
  ON public.user_ai_credentials
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
