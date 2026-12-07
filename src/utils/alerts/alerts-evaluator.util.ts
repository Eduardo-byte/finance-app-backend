import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from 'src/utils/common/payday-cycle.util';
import { CalendarProjectionResult } from 'src/utils/calendar/calendar-projection.util';
import {
  calculateDebtMetrics,
  DebtCalculationInput,
} from 'src/utils/debts/debt-calculations.util';
import { isAccountEligibleForSafeToSpend } from 'src/utils/accounts/account-eligibility.util';

export type FinancialAlertType =
  | 'upcoming_bill'
  | 'card_deadline'
  | 'promo_expiry'
  | 'loan_completion'
  | 'low_balance'
  | 'overdraft_risk'
  | 'missed_savings'
  | 'annual_expense';

export type FinancialAlertSeverity = 'info' | 'notice' | 'action_needed';

export type AlertsViewMode = 'personal' | 'household';

export const VALID_ALERT_TYPES = new Set<string>([
  'upcoming_bill',
  'card_deadline',
  'promo_expiry',
  'loan_completion',
  'low_balance',
  'overdraft_risk',
  'missed_savings',
  'annual_expense',
]);

export const VALID_ALERT_SEVERITIES = new Set<string>([
  'info',
  'notice',
  'action_needed',
]);

export const VALID_ALERTS_VIEW_MODES = new Set<string>([
  'personal',
  'household',
]);

export const DEFAULT_ALERT_PREFERENCES = {
  promo_expiry_notice_days: [90, 60, 30, 7] as number[],
  upcoming_bill_notice_days: 3,
  low_balance_threshold_minor: 10000, // £100.00
  notify_overdraft_risk: true,
  notify_loan_completion: true,
  notify_missed_savings: true,
  notify_annual_expenses: true,
};

export interface AlertPreferencesConfig {
  promo_expiry_notice_days: number[];
  upcoming_bill_notice_days: number;
  low_balance_threshold_minor: number;
  notify_overdraft_risk: boolean;
  notify_loan_completion: boolean;
  notify_missed_savings: boolean;
  notify_annual_expenses: boolean;
}

export interface AlertCalendarEventInput {
  id: string;
  title: string;
  event_type: string;
  direction: string;
  amount_minor: number;
  due_date: string;
  status: string;
  debt_id?: string | null;
  recurring_id?: string | null;
}

export interface AlertAccountInput {
  id: string;
  user_id?: string;
  name: string;
  type?: string | null;
  account_purpose?: string | null;
  balance_minor: number;
  overdraft_limit_minor?: number | null;
  included_in_safe_to_spend?: boolean | null;
  is_joint?: boolean | null;
}

export interface AlertRecurringInput {
  id: string;
  user_id?: string;
  note?: string | null;
  amount: number;
  type?: string | null;
  frequency: string;
  next_run_date?: string | null;
  is_active?: boolean | null;
}

export interface AlertSavingGoalInput {
  id: string;
  user_id?: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date?: string | null;
  goal_type?: string | null;
  monthly_contribution_minor?: number | null;
  is_shared?: boolean | null;
}

export interface AlertSavingContributionInput {
  goal_id: string;
  amount_minor: number;
  created_at?: string | null;
}

export interface EvaluateCalmAlertsInput {
  todayDate: string; // YYYY-MM-DD UTC
  viewMode: AlertsViewMode;
  preferences: AlertPreferencesConfig;
  calendarEvents: AlertCalendarEventInput[];
  projection: CalendarProjectionResult | null;
  accounts: AlertAccountInput[];
  debts: DebtCalculationInput[];
  recurringBills: AlertRecurringInput[];
  savingGoals: AlertSavingGoalInput[];
  currentMonthContributions: AlertSavingContributionInput[];
}

export interface EvaluatedCalmAlertDraft {
  alert_type: FinancialAlertType;
  dedupe_key: string;
  severity: FinancialAlertSeverity;
  title: string;
  message: string;
  trigger_date: string;
  metadata_json: Record<string, unknown>;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const ANNUAL_EXPENSE_LOOKAHEAD_DAYS = 45;
const ANNUAL_EXPENSE_MIN_MINOR = 10000; // £100
const LOAN_COMPLETION_LOOKAHEAD_DAYS = 30;
const MISSED_SAVINGS_TRIGGER_DAY = 20;

const BILL_EVENT_TYPES = new Set([
  'bill',
  'direct_debit',
  'standing_order',
  'loan_repayment',
]);

const ANNUAL_GOAL_TYPES = new Set(['annual_mot', 'christmas', 'holiday']);

function formatGbp(minor: number): string {
  const abs = Math.abs(Math.round(minor));
  const formatted = (abs / 100).toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return minor < 0 ? `-£${formatted}` : `£${formatted}`;
}

function diffDaysUtc(fromIso: string, toIso: string): number | null {
  const from = parseUtcDate(fromIso);
  const to = parseUtcDate(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

function isOpenStatus(status: string): boolean {
  const normalized = (status || '').toLowerCase();
  return (
    normalized !== 'paid' &&
    normalized !== 'cancelled' &&
    normalized !== 'skipped'
  );
}

function daysLabel(days: number): string {
  if (days < 0) {
    const overdue = Math.abs(days);
    return overdue === 1 ? '1 day overdue' : `${overdue} days overdue`;
  }
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return `due in ${days} days`;
}

export function normalizePromoNoticeDays(days: number[] | undefined): number[] {
  const source =
    Array.isArray(days) && days.length > 0
      ? days
      : DEFAULT_ALERT_PREFERENCES.promo_expiry_notice_days;
  const unique = Array.from(
    new Set(
      source
        .map((d) => Math.trunc(Number(d)))
        .filter((d) => Number.isInteger(d) && d >= 1 && d <= 365),
    ),
  );
  return unique.sort((a, b) => b - a);
}

function nextDayOfMonthIso(todayDate: string, paymentDay: number): string {
  const parsed = parseUtcDate(todayDate);
  if (!parsed) return todayDate;

  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth();
  const day = parsed.getUTCDate();

  const lastDayCurrent = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const clampedCurrent = Math.min(Math.max(1, paymentDay), lastDayCurrent);
  if (clampedCurrent >= day) {
    return formatUtcDate(new Date(Date.UTC(year, month, clampedCurrent)));
  }

  const nextMonthDate = new Date(Date.UTC(year, month + 1, 1));
  const nextYear = nextMonthDate.getUTCFullYear();
  const nextMonth = nextMonthDate.getUTCMonth();
  const lastDayNext = new Date(
    Date.UTC(nextYear, nextMonth + 1, 0),
  ).getUTCDate();
  const clampedNext = Math.min(Math.max(1, paymentDay), lastDayNext);
  return formatUtcDate(new Date(Date.UTC(nextYear, nextMonth, clampedNext)));
}

/**
 * Pure deterministic evaluator for all 8 configurable calm alert types (PRD 9.2).
 * Produces plain-English, zero-emoji, deduplicated alert drafts sorted by urgency & date.
 */
export function evaluateCalmAlerts(
  input: EvaluateCalmAlertsInput,
): EvaluatedCalmAlertDraft[] {
  const {
    todayDate,
    viewMode,
    preferences,
    calendarEvents,
    projection,
    accounts,
    debts,
    recurringBills,
    savingGoals,
    currentMonthContributions,
  } = input;

  const drafts = new Map<string, EvaluatedCalmAlertDraft>();
  const addDraft = (draft: EvaluatedCalmAlertDraft) => {
    if (!drafts.has(draft.dedupe_key)) {
      drafts.set(draft.dedupe_key, draft);
    }
  };

  const todayParsed = parseUtcDate(todayDate);
  const currentMonthKey = todayDate.slice(0, 7);
  const billWindowDays = Math.max(
    0,
    Math.trunc(Number(preferences.upcoming_bill_notice_days ?? 3)),
  );
  const promoThresholdsDesc = normalizePromoNoticeDays(
    preferences.promo_expiry_notice_days,
  );
  const promoThresholdsAsc = [...promoThresholdsDesc].sort((a, b) => a - b);

  // 1. Upcoming Bills & 2. Credit Card Deadlines (from calendar events)
  const cardDeadlineDebtDates = new Set<string>();
  for (const event of calendarEvents) {
    if (!isOpenStatus(event.status)) continue;
    const daysUntil = diffDaysUtc(todayDate, event.due_date);
    if (daysUntil === null || daysUntil > billWindowDays) continue;

    if (event.event_type === 'credit_card_payment') {
      const sourceId = event.debt_id || event.id;
      cardDeadlineDebtDates.add(`${sourceId}:${event.due_date}`);
      const severity: FinancialAlertSeverity =
        daysUntil < 0 ? 'action_needed' : 'notice';
      addDraft({
        alert_type: 'card_deadline',
        dedupe_key: `card_deadline:${sourceId}:${event.due_date}`,
        severity,
        title: `Card payment ${daysLabel(daysUntil)}`,
        message: `${event.title} (${formatGbp(event.amount_minor)}) is ${daysLabel(daysUntil)} on ${event.due_date}.`,
        trigger_date: event.due_date,
        metadata_json: {
          eventId: event.id,
          debtId: event.debt_id ?? null,
          dueDate: event.due_date,
          amountMinor: event.amount_minor,
          daysUntil,
        },
      });
      continue;
    }

    if (BILL_EVENT_TYPES.has(event.event_type)) {
      const sourceId = event.recurring_id || event.debt_id || event.id;
      const severity: FinancialAlertSeverity =
        daysUntil <= 0 ? 'notice' : 'info';
      addDraft({
        alert_type: 'upcoming_bill',
        dedupe_key: `upcoming_bill:${sourceId}:${event.due_date}`,
        severity,
        title: `${event.title} ${daysLabel(daysUntil)}`,
        message: `${event.title} for ${formatGbp(event.amount_minor)} is ${daysLabel(daysUntil)} on ${event.due_date}.`,
        trigger_date: event.due_date,
        metadata_json: {
          eventId: event.id,
          recurringId: event.recurring_id ?? null,
          eventType: event.event_type,
          dueDate: event.due_date,
          amountMinor: event.amount_minor,
          daysUntil,
        },
      });
    }
  }

  // Fallback card deadlines directly from active credit card debts with payment_day
  for (const debt of debts) {
    if ((debt.status || 'active') !== 'active') continue;
    const balanceMinor = Number(debt.outstanding_balance_minor || 0);
    if (balanceMinor <= 0) continue;

    if (debt.debt_type === 'credit_card' && debt.payment_day) {
      const dueDate = nextDayOfMonthIso(todayDate, debt.payment_day);
      const daysUntil = diffDaysUtc(todayDate, dueDate);
      if (
        daysUntil !== null &&
        daysUntil >= 0 &&
        daysUntil <= billWindowDays &&
        !cardDeadlineDebtDates.has(`${debt.id}:${dueDate}`)
      ) {
        const paymentMinor = Number(
          debt.agreed_monthly_payment_minor ||
            debt.min_monthly_payment_minor ||
            0,
        );
        addDraft({
          alert_type: 'card_deadline',
          dedupe_key: `card_deadline:${debt.id}:${dueDate}`,
          severity: 'notice',
          title: `${debt.creditor} payment ${daysLabel(daysUntil)}`,
          message: `Your ${debt.creditor} card payment (${formatGbp(paymentMinor)}) is ${daysLabel(daysUntil)} on ${dueDate}.`,
          trigger_date: dueDate,
          metadata_json: {
            debtId: debt.id,
            creditor: debt.creditor,
            dueDate,
            amountMinor: paymentMinor,
            daysUntil,
          },
        });
      }
    }

    const metrics = calculateDebtMetrics(debt, todayDate);

    // 3. Configurable 0% Promo Expiry Notices (90 / 60 / 30 / 7 days default)
    if (
      debt.promo_expiry_date &&
      metrics.daysUntilPromoExpiry !== null &&
      metrics.daysUntilPromoExpiry >= 0
    ) {
      const daysLeft = metrics.daysUntilPromoExpiry;
      // Pick the tightest configured threshold bucket that covers daysLeft
      const matchedBucket = promoThresholdsAsc.find(
        (threshold) => daysLeft <= threshold,
      );

      if (matchedBucket !== undefined) {
        const isHealthyFixedTermOnTrack =
          debt.repayment_structure === 'fixed_term' &&
          metrics.projectedPayoffDate !== null &&
          metrics.projectedPayoffDate <= debt.promo_expiry_date;

        if (!isHealthyFixedTermOnTrack) {
          const requiredMonthlyMinor =
            metrics.requiredMonthlyToClearPromoMinor ?? balanceMinor;
          const severity: FinancialAlertSeverity =
            daysLeft <= 7
              ? 'action_needed'
              : daysLeft <= 30
                ? 'notice'
                : 'info';

          addDraft({
            alert_type: 'promo_expiry',
            dedupe_key: `promo_expiry:${debt.id}:${debt.promo_expiry_date}:${matchedBucket}d`,
            severity,
            title: `${debt.creditor} promo ends in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`,
            message: `${debt.creditor} has ${formatGbp(balanceMinor)} left before the promotional rate ends on ${debt.promo_expiry_date}. Paying ${formatGbp(requiredMonthlyMinor)} per month clears it before the standard APR applies.`,
            trigger_date: debt.promo_expiry_date,
            metadata_json: {
              debtId: debt.id,
              creditor: debt.creditor,
              promoExpiryDate: debt.promo_expiry_date,
              noticeBucketDays: matchedBucket,
              daysRemaining: daysLeft,
              outstandingBalanceMinor: balanceMinor,
              requiredMonthlyPaymentMinor: requiredMonthlyMinor,
            },
          });
        }
      }
    }

    // 4. Loan / Instalment Completion Milestone
    if (
      preferences.notify_loan_completion &&
      debt.repayment_structure === 'fixed_term'
    ) {
      const completionDate =
        debt.expected_completion_date || metrics.projectedPayoffDate;
      if (completionDate) {
        const daysToComplete = diffDaysUtc(todayDate, completionDate);
        if (
          daysToComplete !== null &&
          daysToComplete >= 0 &&
          daysToComplete <= LOAN_COMPLETION_LOOKAHEAD_DAYS
        ) {
          const recoveredMonthlyMinor = Number(
            debt.agreed_monthly_payment_minor ||
              debt.min_monthly_payment_minor ||
              0,
          );
          addDraft({
            alert_type: 'loan_completion',
            dedupe_key: `loan_completion:${debt.id}:${completionDate}`,
            severity: 'info',
            title: `${debt.creditor} finishes on ${completionDate}`,
            message: `Your ${debt.creditor} plan is scheduled to finish in ${daysToComplete} ${daysToComplete === 1 ? 'day' : 'days'}, freeing ${formatGbp(recoveredMonthlyMinor)} per month in disposable cash.`,
            trigger_date: completionDate,
            metadata_json: {
              debtId: debt.id,
              creditor: debt.creditor,
              completionDate,
              daysToComplete,
              monthlyDisposableRecoveredMinor: recoveredMonthlyMinor,
            },
          });
        }
      }
    }
  }

  // 5. Low Projected Balance & 6. Overdraft Risk (from 30-day projection + live balances)
  const thresholdMinor = Math.max(
    0,
    Math.round(Number(preferences.low_balance_threshold_minor ?? 10000)),
  );
  if (projection && projection.days.length > 0) {
    const firstLowDay = projection.days.find(
      (day) =>
        !day.isPast &&
        (day.projectedBalanceMinor < thresholdMinor ||
          day.projectedBalanceMinor < 0),
    );

    if (firstLowDay) {
      const isNegative = firstLowDay.projectedBalanceMinor < 0;
      addDraft({
        alert_type: 'low_balance',
        dedupe_key: `low_balance:${viewMode}:${firstLowDay.date}`,
        severity: isNegative ? 'action_needed' : 'notice',
        title: isNegative
          ? `Projected cash dip below £0.00 on ${firstLowDay.date}`
          : `Projected balance drops below ${formatGbp(thresholdMinor)}`,
        message: isNegative
          ? `Based on scheduled bills and income, your ${viewMode} projected cash balance reaches ${formatGbp(firstLowDay.projectedBalanceMinor)} on ${firstLowDay.date}.`
          : `Your ${viewMode} projected cash balance reaches ${formatGbp(firstLowDay.projectedBalanceMinor)} on ${firstLowDay.date}, below your ${formatGbp(thresholdMinor)} alert level.`,
        trigger_date: firstLowDay.date,
        metadata_json: {
          viewMode,
          firstLowDate: firstLowDay.date,
          projectedBalanceMinor: firstLowDay.projectedBalanceMinor,
          thresholdMinor,
          lowestBalanceMinor: projection.lowestBalanceMinor,
          lowestBalanceDate: projection.lowestBalanceDate,
        },
      });
    }
  }

  if (preferences.notify_overdraft_risk) {
    const negativeAccounts = accounts.filter(
      (acc) =>
        isAccountEligibleForSafeToSpend(acc) && Number(acc.balance_minor) < 0,
    );

    if (negativeAccounts.length > 0) {
      for (const acc of negativeAccounts) {
        const balanceMinor = Number(acc.balance_minor);
        const overdraftLimitMinor = Number(acc.overdraft_limit_minor || 0);
        const limitDetail =
          overdraftLimitMinor > 0
            ? ` (overdraft limit ${formatGbp(overdraftLimitMinor)})`
            : '';
        addDraft({
          alert_type: 'overdraft_risk',
          dedupe_key: `overdraft_risk:${acc.id}:${currentMonthKey}`,
          severity: 'action_needed',
          title: `${acc.name} is currently in overdraft`,
          message: `${acc.name} has a balance of ${formatGbp(balanceMinor)}${limitDetail}. Moving funds or adjusting upcoming bills can help bring it back above £0.00.`,
          trigger_date: todayDate,
          metadata_json: {
            accountId: acc.id,
            accountName: acc.name,
            balanceMinor,
            overdraftLimitMinor,
          },
        });
      }
    } else if (projection?.firstNegativeBalanceDate) {
      addDraft({
        alert_type: 'overdraft_risk',
        dedupe_key: `overdraft_risk:projected:${viewMode}:${projection.firstNegativeBalanceDate}`,
        severity: 'action_needed',
        title: `Possible overdraft risk on ${projection.firstNegativeBalanceDate}`,
        message: `Scheduled outflows could take your ${viewMode} cash balance to ${formatGbp(projection.lowestBalanceMinor)} around ${projection.lowestBalanceDate}.`,
        trigger_date: projection.firstNegativeBalanceDate,
        metadata_json: {
          viewMode,
          firstNegativeBalanceDate: projection.firstNegativeBalanceDate,
          lowestBalanceMinor: projection.lowestBalanceMinor,
          lowestBalanceDate: projection.lowestBalanceDate,
        },
      });
    }
  }

  // 7. Missed Savings Transfer (past day 20 of month when goal has monthly plan)
  if (
    preferences.notify_missed_savings &&
    todayParsed &&
    todayParsed.getUTCDate() >= MISSED_SAVINGS_TRIGGER_DAY
  ) {
    const netByGoal = new Map<string, number>();
    for (const contrib of currentMonthContributions) {
      const prev = netByGoal.get(contrib.goal_id) || 0;
      netByGoal.set(contrib.goal_id, prev + Number(contrib.amount_minor || 0));
    }

    for (const goal of savingGoals) {
      const plannedMinor = Math.max(
        0,
        Math.round(Number(goal.monthly_contribution_minor || 0)),
      );
      if (plannedMinor <= 0) continue;

      const targetMinor = Math.round(Number(goal.target_amount || 0) * 100);
      const currentMinor = Math.round(Number(goal.current_amount || 0) * 100);
      if (targetMinor > 0 && currentMinor >= targetMinor) continue;

      const contributedMinor = Math.max(0, netByGoal.get(goal.id) || 0);
      if (contributedMinor < plannedMinor) {
        const shortfallMinor = plannedMinor - contributedMinor;
        addDraft({
          alert_type: 'missed_savings',
          dedupe_key: `missed_savings:${goal.id}:${currentMonthKey}`,
          severity: 'info',
          title: `Planned savings transfer pending for ${goal.name}`,
          message: `You planned to add ${formatGbp(plannedMinor)} to ${goal.name} this month and have added ${formatGbp(contributedMinor)} so far (${formatGbp(shortfallMinor)} remaining).`,
          trigger_date: todayDate,
          metadata_json: {
            goalId: goal.id,
            goalName: goal.name,
            plannedMinor,
            contributedMinor,
            shortfallMinor,
            month: currentMonthKey,
          },
        });
      }
    }
  }

  // 8. Annual / Large Planned Expenses (45-day heads-up)
  if (preferences.notify_annual_expenses) {
    const lookaheadEnd = todayParsed
      ? formatUtcDate(addUtcDays(todayParsed, ANNUAL_EXPENSE_LOOKAHEAD_DAYS))
      : todayDate;

    // 8a. Yearly recurring bills
    for (const bill of recurringBills) {
      if (bill.is_active === false) continue;
      if ((bill.frequency || '').toLowerCase() !== 'yearly') continue;
      if (!bill.next_run_date) continue;
      const daysUntil = diffDaysUtc(todayDate, bill.next_run_date);
      if (
        daysUntil === null ||
        daysUntil < 0 ||
        bill.next_run_date > lookaheadEnd
      ) {
        continue;
      }
      const amountMinor = Math.round(Number(bill.amount || 0) * 100);
      const label = bill.note?.trim() || 'Annual expense';
      addDraft({
        alert_type: 'annual_expense',
        dedupe_key: `annual_expense:recurring:${bill.id}:${bill.next_run_date}`,
        severity: daysUntil <= 14 ? 'notice' : 'info',
        title: `Annual bill coming up: ${label}`,
        message: `${label} (${formatGbp(amountMinor)}) is scheduled for ${bill.next_run_date} (${daysLabel(daysUntil)}).`,
        trigger_date: bill.next_run_date,
        metadata_json: {
          recurringId: bill.id,
          label,
          amountMinor,
          dueDate: bill.next_run_date,
          daysUntil,
        },
      });
    }

    // 8b. Annual sinking-fund goals approaching target_date
    for (const goal of savingGoals) {
      if (!ANNUAL_GOAL_TYPES.has((goal.goal_type || '').toLowerCase())) {
        continue;
      }
      if (!goal.target_date) continue;
      const daysUntil = diffDaysUtc(todayDate, goal.target_date);
      if (
        daysUntil === null ||
        daysUntil < 0 ||
        goal.target_date > lookaheadEnd
      ) {
        continue;
      }
      const targetMinor = Math.round(Number(goal.target_amount || 0) * 100);
      const currentMinor = Math.round(Number(goal.current_amount || 0) * 100);
      const remainingMinor = Math.max(0, targetMinor - currentMinor);
      addDraft({
        alert_type: 'annual_expense',
        dedupe_key: `annual_expense:goal:${goal.id}:${goal.target_date}`,
        severity: daysUntil <= 14 && remainingMinor > 0 ? 'notice' : 'info',
        title: `Upcoming annual target: ${goal.name}`,
        message:
          remainingMinor > 0
            ? `${goal.name} target date is ${goal.target_date} (${daysLabel(daysUntil)}). You have ${formatGbp(currentMinor)} saved toward ${formatGbp(targetMinor)} (${formatGbp(remainingMinor)} left).`
            : `${goal.name} target date is ${goal.target_date} (${daysLabel(daysUntil)}) and your target of ${formatGbp(targetMinor)} is fully funded.`,
        trigger_date: goal.target_date,
        metadata_json: {
          goalId: goal.id,
          goalName: goal.name,
          targetDate: goal.target_date,
          targetMinor,
          currentMinor,
          remainingMinor,
          daysUntil,
        },
      });
    }

    // 8c. Large planned holiday / one-off events (>= £100) within 45 days
    for (const event of calendarEvents) {
      if (!isOpenStatus(event.status)) continue;
      if (event.event_type !== 'holiday' && event.event_type !== 'one_off') {
        continue;
      }
      if (event.direction !== 'outflow') continue;
      if (Number(event.amount_minor || 0) < ANNUAL_EXPENSE_MIN_MINOR) continue;

      const daysUntil = diffDaysUtc(todayDate, event.due_date);
      if (
        daysUntil === null ||
        daysUntil < 0 ||
        event.due_date > lookaheadEnd
      ) {
        continue;
      }
      addDraft({
        alert_type: 'annual_expense',
        dedupe_key: `annual_expense:event:${event.id}:${event.due_date}`,
        severity: daysUntil <= 14 ? 'notice' : 'info',
        title: `Planned expense ahead: ${event.title}`,
        message: `${event.title} (${formatGbp(event.amount_minor)}) is planned for ${event.due_date} (${daysLabel(daysUntil)}).`,
        trigger_date: event.due_date,
        metadata_json: {
          eventId: event.id,
          eventType: event.event_type,
          amountMinor: event.amount_minor,
          dueDate: event.due_date,
          daysUntil,
        },
      });
    }
  }

  const severityOrder: Record<FinancialAlertSeverity, number> = {
    action_needed: 0,
    notice: 1,
    info: 2,
  };

  return Array.from(drafts.values()).sort((a, b) => {
    const sevDiff = severityOrder[a.severity] - severityOrder[b.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.trigger_date !== b.trigger_date) {
      return a.trigger_date.localeCompare(b.trigger_date);
    }
    return a.dedupe_key.localeCompare(b.dedupe_key);
  });
}
