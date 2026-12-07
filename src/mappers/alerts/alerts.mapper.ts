import { Injectable } from '@nestjs/common';
import {
  AlertPreferencesResponseDto,
  AlertsListResponseDto,
  FinancialAlertResponseDto,
  UpdateAlertPreferencesDto,
} from 'src/models/alerts.dto';
import {
  AlertPreferencesRecord,
  FinancialAlertRecord,
  UpsertAlertPreferencesInsert,
} from 'src/repositories/alerts/alerts.repository';
import {
  AlertsViewMode,
  DEFAULT_ALERT_PREFERENCES,
  FinancialAlertSeverity,
  FinancialAlertType,
  normalizePromoNoticeDays,
} from 'src/utils/alerts/alerts-evaluator.util';

const SEVERITY_SORT_RANK: Record<FinancialAlertSeverity, number> = {
  action_needed: 0,
  notice: 1,
  info: 2,
};

@Injectable()
export class AlertsMapper {
  toPreferencesResponse(
    userId: string,
    record: AlertPreferencesRecord | null,
  ): AlertPreferencesResponseDto {
    const promoDays = normalizePromoNoticeDays(
      record?.promo_expiry_notice_days,
    );
    const upcomingDays =
      record?.upcoming_bill_notice_days !== undefined &&
      record?.upcoming_bill_notice_days !== null
        ? Number(record.upcoming_bill_notice_days)
        : DEFAULT_ALERT_PREFERENCES.upcoming_bill_notice_days;
    const lowBalanceMinor =
      record?.low_balance_threshold_minor !== undefined &&
      record?.low_balance_threshold_minor !== null
        ? Number(record.low_balance_threshold_minor)
        : DEFAULT_ALERT_PREFERENCES.low_balance_threshold_minor;

    return {
      user_id: record?.user_id || userId,
      promo_expiry_notice_days: promoDays,
      upcoming_bill_notice_days: upcomingDays,
      low_balance_threshold_minor: lowBalanceMinor,
      low_balance_threshold: Number((lowBalanceMinor / 100).toFixed(2)),
      notify_overdraft_risk:
        record?.notify_overdraft_risk ??
        DEFAULT_ALERT_PREFERENCES.notify_overdraft_risk,
      notify_loan_completion:
        record?.notify_loan_completion ??
        DEFAULT_ALERT_PREFERENCES.notify_loan_completion,
      notify_missed_savings:
        record?.notify_missed_savings ??
        DEFAULT_ALERT_PREFERENCES.notify_missed_savings,
      notify_annual_expenses:
        record?.notify_annual_expenses ??
        DEFAULT_ALERT_PREFERENCES.notify_annual_expenses,
      updated_at: record?.updated_at ?? null,
    };
  }

  toPreferencesPersistence(
    userId: string,
    current: AlertPreferencesResponseDto,
    dto: UpdateAlertPreferencesDto,
    nowIso: string,
  ): UpsertAlertPreferencesInsert {
    const lowBalanceMinor =
      dto.low_balance_threshold_minor !== undefined
        ? Math.round(Number(dto.low_balance_threshold_minor))
        : dto.low_balance_threshold !== undefined
          ? Math.round(Number(dto.low_balance_threshold) * 100)
          : current.low_balance_threshold_minor;

    return {
      user_id: userId,
      promo_expiry_notice_days:
        dto.promo_expiry_notice_days !== undefined
          ? normalizePromoNoticeDays(dto.promo_expiry_notice_days)
          : current.promo_expiry_notice_days,
      upcoming_bill_notice_days:
        dto.upcoming_bill_notice_days !== undefined
          ? Math.trunc(Number(dto.upcoming_bill_notice_days))
          : current.upcoming_bill_notice_days,
      low_balance_threshold_minor: lowBalanceMinor,
      notify_overdraft_risk:
        dto.notify_overdraft_risk ?? current.notify_overdraft_risk,
      notify_loan_completion:
        dto.notify_loan_completion ?? current.notify_loan_completion,
      notify_missed_savings:
        dto.notify_missed_savings ?? current.notify_missed_savings,
      notify_annual_expenses:
        dto.notify_annual_expenses ?? current.notify_annual_expenses,
      updated_at: nowIso,
    };
  }

  toAlertResponse(record: FinancialAlertRecord): FinancialAlertResponseDto {
    return {
      id: record.id,
      user_id: record.user_id,
      alert_type: record.alert_type as FinancialAlertType,
      dedupe_key: record.dedupe_key,
      severity: record.severity as FinancialAlertSeverity,
      title: record.title,
      message: record.message,
      trigger_date: record.trigger_date,
      metadata_json:
        record.metadata_json && typeof record.metadata_json === 'object'
          ? record.metadata_json
          : {},
      is_dismissed: record.is_dismissed === true,
      created_at: record.created_at,
    };
  }

  toAlertsListResponse(params: {
    view: AlertsViewMode;
    evaluatedAt: string;
    preferences: AlertPreferencesResponseDto;
    records: FinancialAlertRecord[];
    includeDismissed: boolean;
  }): AlertsListResponseDto {
    const mappedAll = params.records
      .map((record) => this.toAlertResponse(record))
      .sort((a, b) => {
        if (a.is_dismissed !== b.is_dismissed) {
          return a.is_dismissed ? 1 : -1;
        }
        const sevDiff =
          SEVERITY_SORT_RANK[a.severity] - SEVERITY_SORT_RANK[b.severity];
        if (sevDiff !== 0) return sevDiff;
        if (a.trigger_date !== b.trigger_date) {
          return a.trigger_date.localeCompare(b.trigger_date);
        }
        return a.dedupe_key.localeCompare(b.dedupe_key);
      });

    const active = mappedAll.filter((alert) => !alert.is_dismissed);
    const dismissed = mappedAll.filter((alert) => alert.is_dismissed);
    const visible = params.includeDismissed ? mappedAll : active;

    return {
      view: params.view,
      evaluatedAt: params.evaluatedAt,
      preferences: params.preferences,
      counts: {
        total: mappedAll.length,
        active: active.length,
        dismissed: dismissed.length,
        actionNeeded: active.filter((a) => a.severity === 'action_needed')
          .length,
        notice: active.filter((a) => a.severity === 'notice').length,
        info: active.filter((a) => a.severity === 'info').length,
      },
      alerts: visible,
    };
  }
}
