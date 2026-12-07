import { Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import { EvaluatedCalmAlertDraft } from 'src/utils/alerts/alerts-evaluator.util';

export interface AlertPreferencesRecord {
  user_id: string;
  promo_expiry_notice_days: number[];
  upcoming_bill_notice_days: number;
  low_balance_threshold_minor: number;
  notify_overdraft_risk: boolean;
  notify_loan_completion: boolean;
  notify_missed_savings: boolean;
  notify_annual_expenses: boolean;
  updated_at: string;
}

export interface UpsertAlertPreferencesInsert {
  user_id: string;
  promo_expiry_notice_days: number[];
  upcoming_bill_notice_days: number;
  low_balance_threshold_minor: number;
  notify_overdraft_risk: boolean;
  notify_loan_completion: boolean;
  notify_missed_savings: boolean;
  notify_annual_expenses: boolean;
  updated_at: string;
}

export interface FinancialAlertRecord {
  id: string;
  user_id: string;
  alert_type: string;
  dedupe_key: string;
  severity: string;
  title: string;
  message: string;
  trigger_date: string;
  metadata_json: Record<string, unknown>;
  is_dismissed: boolean;
  created_at: string;
}

const PREFERENCES_COLUMNS =
  'user_id, promo_expiry_notice_days, upcoming_bill_notice_days, low_balance_threshold_minor, notify_overdraft_risk, notify_loan_completion, notify_missed_savings, notify_annual_expenses, updated_at';

const ALERT_COLUMNS =
  'id, user_id, alert_type, dedupe_key, severity, title, message, trigger_date, metadata_json, is_dismissed, created_at';

@Injectable()
export class AlertsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async getPreferences(userId: string): Promise<AlertPreferencesRecord | null> {
    const response = await this.getClient()
      .from('alert_preferences')
      .select(PREFERENCES_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle<AlertPreferencesRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async upsertPreferences(
    payload: UpsertAlertPreferencesInsert,
  ): Promise<AlertPreferencesRecord> {
    const response = await this.getClient()
      .from('alert_preferences')
      .upsert(payload, { onConflict: 'user_id' })
      .select(PREFERENCES_COLUMNS)
      .single<AlertPreferencesRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async getAlerts(userId: string): Promise<FinancialAlertRecord[]> {
    const response = await this.getClient()
      .from('financial_alerts')
      .select(ALERT_COLUMNS)
      .eq('user_id', userId)
      .order('trigger_date', { ascending: true })
      .order('created_at', { ascending: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findAlertById(
    alertId: string,
    userId: string,
  ): Promise<FinancialAlertRecord | null> {
    const response = await this.getClient()
      .from('financial_alerts')
      .select(ALERT_COLUMNS)
      .eq('id', alertId)
      .eq('user_id', userId)
      .maybeSingle<FinancialAlertRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  /**
   * Syncs newly evaluated alert drafts with persisted rows while strictly
   * preserving `is_dismissed = true` on already-dismissed dedupe keys.
   */
  async syncEvaluatedAlerts(
    userId: string,
    drafts: EvaluatedCalmAlertDraft[],
  ): Promise<FinancialAlertRecord[]> {
    const existingRows = await this.getAlerts(userId);
    const existingByKey = new Map<string, FinancialAlertRecord>(
      existingRows.map((row) => [row.dedupe_key, row]),
    );

    const newRowsToInsert: Array<
      EvaluatedCalmAlertDraft & { user_id: string; is_dismissed: boolean }
    > = [];
    const activeRowsToRefresh: Array<{
      id: string;
      draft: EvaluatedCalmAlertDraft;
    }> = [];

    for (const draft of drafts) {
      const existing = existingByKey.get(draft.dedupe_key);
      if (!existing) {
        newRowsToInsert.push({
          ...draft,
          user_id: userId,
          is_dismissed: false,
        });
      } else if (!existing.is_dismissed) {
        const changed =
          existing.title !== draft.title ||
          existing.message !== draft.message ||
          existing.severity !== draft.severity ||
          existing.trigger_date !== draft.trigger_date;
        if (changed) {
          activeRowsToRefresh.push({ id: existing.id, draft });
        }
      }
      // If existing.is_dismissed === true, respect the user's dismissal and skip!
    }

    if (newRowsToInsert.length > 0) {
      const insertRes = await this.getClient()
        .from('financial_alerts')
        .upsert(newRowsToInsert, {
          onConflict: 'user_id,dedupe_key',
          ignoreDuplicates: true,
        });
      if (insertRes.error) throw insertRes.error;
    }

    for (const item of activeRowsToRefresh) {
      const updateRes = await this.getClient()
        .from('financial_alerts')
        .update({
          severity: item.draft.severity,
          title: item.draft.title,
          message: item.draft.message,
          trigger_date: item.draft.trigger_date,
          metadata_json: item.draft.metadata_json,
        })
        .eq('id', item.id)
        .eq('user_id', userId);
      if (updateRes.error) throw updateRes.error;
    }

    return this.getAlerts(userId);
  }

  async dismissAlert(
    alertId: string,
    userId: string,
  ): Promise<FinancialAlertRecord | null> {
    const response = await this.getClient()
      .from('financial_alerts')
      .update({ is_dismissed: true })
      .eq('id', alertId)
      .eq('user_id', userId)
      .select(ALERT_COLUMNS)
      .maybeSingle<FinancialAlertRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async deleteAlert(alertId: string, userId: string): Promise<void> {
    const response = await this.getClient()
      .from('financial_alerts')
      .delete()
      .eq('id', alertId)
      .eq('user_id', userId);

    if (response.error) throw response.error;
  }
}
