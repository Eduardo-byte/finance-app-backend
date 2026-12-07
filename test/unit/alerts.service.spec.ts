import 'reflect-metadata';
import fs from 'fs';
import path from 'path';
import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { AlertsMapper } from 'src/mappers/alerts/alerts.mapper';
import {
  AlertsQueryDto,
  UpdateAlertPreferencesDto,
} from 'src/models/alerts.dto';
import {
  AlertPreferencesRecord,
  AlertsRepository,
  FinancialAlertRecord,
} from 'src/repositories/alerts/alerts.repository';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { SavingsRepository } from 'src/repositories/savings/savings.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { AlertsService } from 'src/services/alerts/alerts.service';
import { CalendarService } from 'src/services/calendar/calendar.service';
import {
  DEFAULT_ALERT_PREFERENCES,
  evaluateCalmAlerts,
  EvaluatedCalmAlertDraft,
} from 'src/utils/alerts/alerts-evaluator.util';
import { CalendarProjectionResult } from 'src/utils/calendar/calendar-projection.util';

const EMOJI_PATTERN = /[\p{Extended_Pictographic}]/u;

describe('Phase 9, Milestone 9.2 — Configurable Calm AlertsModule', () => {
  const USER_ID = 'user-eduardo';

  describe('SQL Migration Verification (alert_preferences & financial_alerts)', () => {
    it('defines alert_preferences, financial_alerts, UNIQUE (user_id, dedupe_key), and strict owner-only RLS', () => {
      const migrationPath = path.resolve(
        __dirname,
        '../../supabase/migrations/20261207134500_financial_alerts_and_preferences.sql',
      );
      const sql = fs.readFileSync(migrationPath, 'utf8');

      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.alert_preferences',
      );
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.financial_alerts',
      );
      expect(sql).toContain('UNIQUE (user_id, dedupe_key)');
      expect(sql).toContain('ARRAY[90, 60, 30, 7]');
      expect(sql).toContain(
        'ALTER TABLE public.alert_preferences ENABLE ROW LEVEL SECURITY',
      );
      expect(sql).toContain(
        'ALTER TABLE public.financial_alerts ENABLE ROW LEVEL SECURITY',
      );
      expect(sql).toContain('USING (auth.uid() = user_id)');
      expect(sql).toContain('WITH CHECK (auth.uid() = user_id)');
    });
  });

  describe('Pure Deterministic Calm Alerts Evaluator (All 8 Types)', () => {
    it('generates calm, zero-emoji alerts across all 8 alert types with exact dedupe keys', () => {
      const projection: CalendarProjectionResult = {
        viewMode: 'personal',
        from: '2026-12-22',
        to: '2027-01-21',
        todayDate: '2026-12-22',
        startingBalanceMinor: 15000,
        startingBalance: 150,
        openingBalanceMinor: 15000,
        openingBalance: 150,
        endingBalanceMinor: -4500,
        endingBalance: -45,
        minimumSafeBufferMinor: 10000,
        minimumSafeBuffer: 100,
        lowestBalanceMinor: -4500,
        lowestBalance: -45,
        lowestBalanceDate: '2026-12-24',
        belowBufferDaysCount: 2,
        firstBelowBufferDate: '2026-12-23',
        negativeBalanceDaysCount: 1,
        firstNegativeBalanceDate: '2026-12-24',
        overdueUnpaidMinor: 0,
        overdueUnpaid: 0,
        overdueUnpaidCount: 0,
        totalScheduledInflowMinor: 0,
        totalScheduledInflow: 0,
        totalScheduledOutflowMinor: 19500,
        totalScheduledOutflow: 195,
        days: [
          {
            date: '2026-12-22',
            isToday: true,
            isPast: false,
            openingBalanceMinor: 15000,
            openingBalance: 150,
            inflowMinor: 0,
            inflow: 0,
            outflowMinor: 0,
            outflow: 0,
            netChangeMinor: 0,
            netChange: 0,
            projectedBalanceMinor: 15000,
            projectedBalance: 150,
            belowBuffer: false,
            isNegative: false,
            events: [],
          },
          {
            date: '2026-12-23',
            isToday: false,
            isPast: false,
            openingBalanceMinor: 15000,
            openingBalance: 150,
            inflowMinor: 0,
            inflow: 0,
            outflowMinor: 10000,
            outflow: 100,
            netChangeMinor: -10000,
            netChange: -100,
            projectedBalanceMinor: 5000,
            projectedBalance: 50,
            belowBuffer: true,
            isNegative: false,
            events: [],
          },
          {
            date: '2026-12-24',
            isToday: false,
            isPast: false,
            openingBalanceMinor: 5000,
            openingBalance: 50,
            inflowMinor: 0,
            inflow: 0,
            outflowMinor: 9500,
            outflow: 95,
            netChangeMinor: -9500,
            netChange: -95,
            projectedBalanceMinor: -4500,
            projectedBalance: -45,
            belowBuffer: true,
            isNegative: true,
            events: [],
          },
        ],
      };

      const alerts = evaluateCalmAlerts({
        todayDate: '2026-12-22',
        viewMode: 'personal',
        preferences: DEFAULT_ALERT_PREFERENCES,
        calendarEvents: [
          {
            id: 'evt-bill',
            title: 'Octopus Energy',
            event_type: 'direct_debit',
            direction: 'outflow',
            amount_minor: 11250,
            due_date: '2026-12-24',
            status: 'planned',
          },
          {
            id: 'evt-card',
            title: 'Barclaycard Payment',
            event_type: 'credit_card_payment',
            direction: 'outflow',
            amount_minor: 20000,
            due_date: '2026-12-25',
            status: 'planned',
            debt_id: 'debt-card-1',
          },
          {
            id: 'evt-hol',
            title: 'Winter Ski Deposit',
            event_type: 'holiday',
            direction: 'outflow',
            amount_minor: 35000,
            due_date: '2027-01-15',
            status: 'planned',
          },
        ],
        projection,
        accounts: [
          {
            id: 'acc-hsbc',
            user_id: USER_ID,
            name: 'HSBC Main',
            type: 'bank',
            account_purpose: 'spending',
            balance_minor: 15000,
            included_in_safe_to_spend: true,
          },
        ],
        debts: [
          {
            id: 'debt-card-1',
            creditor: 'Barclaycard 0%',
            debt_type: 'credit_card',
            repayment_structure: 'revolving',
            owner_scope: 'personal',
            original_amount_minor: 200000,
            outstanding_balance_minor: 120000,
            apr_bps: 2490,
            promo_apr_bps: 0,
            promo_expiry_date: '2027-01-16', // 25 days left -> matches 30d bucket
            min_monthly_payment_minor: 2500,
            agreed_monthly_payment_minor: 20000,
            status: 'active',
          },
          {
            id: 'debt-loan-1',
            creditor: 'Sofa 0% Finance',
            debt_type: 'bnpl_instalment',
            repayment_structure: 'fixed_term',
            owner_scope: 'personal',
            original_amount_minor: 120000,
            outstanding_balance_minor: 10000,
            apr_bps: 0,
            promo_apr_bps: 0,
            promo_expiry_date: '2027-01-10', // finishes on-track -> NO promo alarm, YES loan completion!
            min_monthly_payment_minor: 10000,
            agreed_monthly_payment_minor: 10000,
            expected_completion_date: '2027-01-05', // 14 days left
            status: 'active',
          },
        ],
        recurringBills: [
          {
            id: 'rec-car-ins',
            user_id: USER_ID,
            note: 'Car Insurance Renewal',
            amount: 540,
            type: 'expense',
            frequency: 'yearly',
            next_run_date: '2027-01-20',
            is_active: true,
          },
        ],
        savingGoals: [
          {
            id: 'goal-ef',
            user_id: USER_ID,
            name: 'Emergency Fund',
            target_amount: 10000,
            current_amount: 4000,
            goal_type: 'emergency_fund',
            monthly_contribution_minor: 30000,
          },
        ],
        currentMonthContributions: [
          {
            goal_id: 'goal-ef',
            amount_minor: 10000,
            created_at: '2026-12-05T10:00:00Z',
          },
        ],
      });

      const types = new Set(alerts.map((a) => a.alert_type));
      expect(types).toEqual(
        new Set([
          'upcoming_bill',
          'card_deadline',
          'promo_expiry',
          'loan_completion',
          'low_balance',
          'overdraft_risk',
          'missed_savings',
          'annual_expense',
        ]),
      );

      // Promo expiry matched exact 30d bucket on Barclaycard, NOT on healthy on-track Sofa 0% Finance
      const promoAlerts = alerts.filter((a) => a.alert_type === 'promo_expiry');
      expect(promoAlerts).toHaveLength(1);
      expect(promoAlerts[0].dedupe_key).toBe(
        'promo_expiry:debt-card-1:2027-01-16:30d',
      );
      expect(promoAlerts[0].severity).toBe('notice');

      // Loan completion reports monthly cash freed
      const completion = alerts.find((a) => a.alert_type === 'loan_completion');
      expect(completion?.message).toContain('£100.00 per month');

      // Missed savings calculates exact £200.00 shortfall
      const missed = alerts.find((a) => a.alert_type === 'missed_savings');
      expect(missed?.message).toContain('£200.00 remaining');

      // Zero emojis anywhere (Rule F13)
      for (const alert of alerts) {
        expect(EMOJI_PATTERN.test(alert.title)).toBe(false);
        expect(EMOJI_PATTERN.test(alert.message)).toBe(false);
      }
    });

    it('respects disabled preference toggles and custom promo notice buckets (90/60/30/7 -> [45, 5])', () => {
      const alerts = evaluateCalmAlerts({
        todayDate: '2026-12-01',
        viewMode: 'personal',
        preferences: {
          promo_expiry_notice_days: [45, 5],
          upcoming_bill_notice_days: 1,
          low_balance_threshold_minor: 5000,
          notify_overdraft_risk: false,
          notify_loan_completion: false,
          notify_missed_savings: false,
          notify_annual_expenses: false,
        },
        calendarEvents: [],
        projection: null,
        accounts: [
          {
            id: 'acc-1',
            name: 'Overdrawn Account',
            account_purpose: 'spending',
            balance_minor: -2000,
            included_in_safe_to_spend: true,
          },
        ],
        debts: [
          {
            id: 'debt-40d',
            creditor: 'MBNA 0%',
            debt_type: 'credit_card',
            repayment_structure: 'revolving',
            owner_scope: 'personal',
            original_amount_minor: 150000,
            outstanding_balance_minor: 80000,
            apr_bps: 2290,
            promo_apr_bps: 0,
            promo_expiry_date: '2027-01-10', // 40 days left -> matches custom 45d bucket
            min_monthly_payment_minor: 2000,
            agreed_monthly_payment_minor: 10000,
            status: 'active',
          },
        ],
        recurringBills: [],
        savingGoals: [],
        currentMonthContributions: [],
      });

      expect(alerts).toHaveLength(1);
      expect(alerts[0].alert_type).toBe('promo_expiry');
      expect(alerts[0].dedupe_key).toBe('promo_expiry:debt-40d:2027-01-10:45d');
    });
  });

  describe('AlertsService Deduplication, Persistent Dismissals & Preferences', () => {
    it('syncs alerts idempotently and never resurrects a dismissed alert on subsequent refresh', async () => {
      let storedPrefs: AlertPreferencesRecord | null = null;
      const storedAlerts = new Map<string, FinancialAlertRecord>();
      let seq = 1;

      const mockAlertsRepo = {
        getPreferences: jest.fn(async () => storedPrefs),
        upsertPreferences: jest.fn(async (payload: AlertPreferencesRecord) => {
          storedPrefs = { ...payload };
          return storedPrefs;
        }),
        getAlerts: jest.fn(async () => Array.from(storedAlerts.values())),
        syncEvaluatedAlerts: jest.fn(
          async (userId: string, drafts: EvaluatedCalmAlertDraft[]) => {
            for (const draft of drafts) {
              const existing = storedAlerts.get(draft.dedupe_key);
              if (!existing) {
                storedAlerts.set(draft.dedupe_key, {
                  id: `alert-${seq++}`,
                  user_id: userId,
                  ...draft,
                  is_dismissed: false,
                  created_at: '2026-12-07T12:00:00Z',
                });
              } else if (!existing.is_dismissed) {
                storedAlerts.set(draft.dedupe_key, {
                  ...existing,
                  title: draft.title,
                  message: draft.message,
                  severity: draft.severity,
                });
              }
            }
            return Array.from(storedAlerts.values());
          },
        ),
        dismissAlert: jest.fn(async (alertId: string) => {
          for (const [key, row] of storedAlerts.entries()) {
            if (row.id === alertId) {
              const updated = { ...row, is_dismissed: true };
              storedAlerts.set(key, updated);
              return updated;
            }
          }
          return null;
        }),
      };

      const mockCalendarService = {
        getEvents: jest.fn().mockResolvedValue([
          {
            id: 'evt-1',
            title: 'Council Tax',
            event_type: 'direct_debit',
            direction: 'outflow',
            amount_minor: 16500,
            due_date: '2026-12-09',
            status: 'planned',
          },
        ]),
        getProjection: jest.fn().mockResolvedValue(null),
      };

      const service = new AlertsService(
        mockAlertsRepo as unknown as AlertsRepository,
        mockCalendarService as unknown as CalendarService,
        {
          fetchAccountsWithBalances: jest.fn().mockResolvedValue([]),
        } as unknown as AccountsRepository,
        {
          getAll: jest.fn().mockResolvedValue([]),
        } as unknown as DebtsRepository,
        {
          getAll: jest.fn().mockResolvedValue([]),
          getContributionsSince: jest.fn().mockResolvedValue([]),
        } as unknown as SavingsRepository,
        {
          fetchActiveRecurring: jest.fn().mockResolvedValue([]),
        } as unknown as TransactionsRepository,
        new AlertsMapper(),
      );

      // Update preferences (pounds converted to minor pence)
      const updatedPrefs = await service.updatePreferences(
        USER_ID,
        {
          upcoming_bill_notice_days: 5,
          low_balance_threshold: 250,
          promo_expiry_notice_days: [90, 30, 7],
        },
        new Date('2026-12-07T12:00:00Z'),
      );
      expect(updatedPrefs.low_balance_threshold_minor).toBe(25000);
      expect(updatedPrefs.low_balance_threshold).toBe(250);
      expect(updatedPrefs.promo_expiry_notice_days).toEqual([90, 30, 7]);

      // First GET /alerts creates 1 active alert
      const first = await service.getAlerts(
        USER_ID,
        { view: 'personal' },
        new Date('2026-12-07T12:00:00Z'),
      );
      expect(first.counts.active).toBe(1);
      expect(first.alerts).toHaveLength(1);
      const alertId = first.alerts[0].id;

      // Dismiss the alert
      const dismissed = await service.dismissAlert(alertId, USER_ID);
      expect(dismissed.is_dismissed).toBe(true);

      // Second GET /alerts (with full re-evaluation) keeps it peacefully dismissed
      const second = await service.getAlerts(
        USER_ID,
        { view: 'personal' },
        new Date('2026-12-07T13:00:00Z'),
      );
      expect(second.counts.active).toBe(0);
      expect(second.counts.dismissed).toBe(1);
      expect(second.alerts).toHaveLength(0);

      // Requesting include_dismissed=true reveals it cleanly
      const withDismissed = await service.getAlerts(
        USER_ID,
        { view: 'personal', include_dismissed: 'true', refresh: 'false' },
        new Date('2026-12-07T13:00:00Z'),
      );
      expect(withDismissed.alerts).toHaveLength(1);
      expect(withDismissed.alerts[0].is_dismissed).toBe(true);

      await expect(
        service.dismissAlert('missing-alert', USER_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('DTO ValidationPipe Enforcement', () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });

    it('validates AlertsQueryDto & UpdateAlertPreferencesDto and rejects invalid inputs', async () => {
      const validQuery = await pipe.transform(
        { view: 'household', include_dismissed: 'false', extra: 'strip' },
        { type: 'query', metatype: AlertsQueryDto },
      );
      expect(validQuery).toEqual({
        view: 'household',
        include_dismissed: 'false',
      });

      const validPrefs = await pipe.transform(
        {
          promo_expiry_notice_days: [90, 60, 30, 7],
          upcoming_bill_notice_days: 5,
          low_balance_threshold: 150,
          notify_overdraft_risk: true,
          user_id: 'spoofed-id',
        },
        { type: 'body', metatype: UpdateAlertPreferencesDto },
      );
      expect(validPrefs).not.toHaveProperty('user_id');
      expect(validPrefs.upcoming_bill_notice_days).toBe(5);

      await expect(
        pipe.transform(
          { view: 'global' },
          { type: 'query', metatype: AlertsQueryDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { upcoming_bill_notice_days: 99 },
          { type: 'body', metatype: UpdateAlertPreferencesDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { promo_expiry_notice_days: [0, -5] },
          { type: 'body', metatype: UpdateAlertPreferencesDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
