-- Phase 9, Milestone 9.2: Configurable Calm Financial Alerts
-- Additive schema for public.alert_preferences and public.financial_alerts
-- with strict owner-only Row-Level Security (RLS) and deduplication constraint.

CREATE TABLE IF NOT EXISTS public.alert_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  promo_expiry_notice_days INT[] NOT NULL DEFAULT ARRAY[90, 60, 30, 7],
  upcoming_bill_notice_days INT NOT NULL DEFAULT 3,
  low_balance_threshold_minor BIGINT NOT NULL DEFAULT 10000,
  notify_overdraft_risk BOOLEAN NOT NULL DEFAULT true,
  notify_loan_completion BOOLEAN NOT NULL DEFAULT true,
  notify_missed_savings BOOLEAN NOT NULL DEFAULT true,
  notify_annual_expenses BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT alert_preferences_upcoming_bill_notice_days_check
    CHECK (upcoming_bill_notice_days >= 0 AND upcoming_bill_notice_days <= 60),
  CONSTRAINT alert_preferences_low_balance_threshold_minor_check
    CHECK (low_balance_threshold_minor >= 0)
);

CREATE TABLE IF NOT EXISTS public.financial_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  trigger_date DATE NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_dismissed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT financial_alerts_alert_type_check
    CHECK (
      alert_type IN (
        'upcoming_bill',
        'card_deadline',
        'promo_expiry',
        'loan_completion',
        'low_balance',
        'overdraft_risk',
        'missed_savings',
        'annual_expense'
      )
    ),
  CONSTRAINT financial_alerts_severity_check
    CHECK (severity IN ('info', 'notice', 'action_needed')),
  CONSTRAINT financial_alerts_user_dedupe_unique
    UNIQUE (user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS financial_alerts_user_active_trigger_idx
  ON public.financial_alerts (user_id, is_dismissed, trigger_date);

CREATE INDEX IF NOT EXISTS financial_alerts_user_type_idx
  ON public.financial_alerts (user_id, alert_type);

ALTER TABLE public.alert_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own alert preferences" ON public.alert_preferences;
CREATE POLICY "Users can view own alert preferences"
  ON public.alert_preferences
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own alert preferences" ON public.alert_preferences;
CREATE POLICY "Users can insert own alert preferences"
  ON public.alert_preferences
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own alert preferences" ON public.alert_preferences;
CREATE POLICY "Users can update own alert preferences"
  ON public.alert_preferences
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own alert preferences" ON public.alert_preferences;
CREATE POLICY "Users can delete own alert preferences"
  ON public.alert_preferences
  FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own financial alerts" ON public.financial_alerts;
CREATE POLICY "Users can view own financial alerts"
  ON public.financial_alerts
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own financial alerts" ON public.financial_alerts;
CREATE POLICY "Users can insert own financial alerts"
  ON public.financial_alerts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own financial alerts" ON public.financial_alerts;
CREATE POLICY "Users can update own financial alerts"
  ON public.financial_alerts
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own financial alerts" ON public.financial_alerts;
CREATE POLICY "Users can delete own financial alerts"
  ON public.financial_alerts
  FOR DELETE
  USING (auth.uid() = user_id);
