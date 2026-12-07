import {
  addUtcDays,
  adjustPaydayForWorkingDay,
  formatUtcDate,
  getAdjustedPaydayForMonth,
  parseUtcDate,
  PaydayWeekendAdjustment,
} from '../common/payday-cycle.util';

export type PlannedEventType =
  | 'income'
  | 'direct_debit'
  | 'standing_order'
  | 'bill'
  | 'credit_card_payment'
  | 'loan_repayment'
  | 'planned_shopping'
  | 'fuel'
  | 'holiday'
  | 'one_off'
  | 'savings_contribution'
  | 'promo_expiry'
  | 'loan_completion';

export type PlannedEventDirection =
  | 'inflow'
  | 'outflow'
  | 'transfer'
  | 'milestone';

export type PlannedEventStatus =
  | 'planned'
  | 'due'
  | 'paid'
  | 'overdue'
  | 'cancelled'
  | 'skipped';

export type PlannedEventScope = 'private' | 'shared' | 'household';

export type RecurringFrequency =
  | 'daily'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly';

export const VALID_PLANNED_EVENT_TYPES = new Set<string>([
  'income',
  'direct_debit',
  'standing_order',
  'bill',
  'credit_card_payment',
  'loan_repayment',
  'planned_shopping',
  'fuel',
  'holiday',
  'one_off',
  'savings_contribution',
  'promo_expiry',
  'loan_completion',
]);

export const VALID_PLANNED_EVENT_DIRECTIONS = new Set<string>([
  'inflow',
  'outflow',
  'transfer',
  'milestone',
]);

export const VALID_PLANNED_EVENT_STATUSES = new Set<string>([
  'planned',
  'due',
  'paid',
  'overdue',
  'cancelled',
  'skipped',
]);

export const VALID_PLANNED_EVENT_SCOPES = new Set<string>([
  'private',
  'shared',
  'household',
]);

export const VALID_RECURRING_FREQUENCIES = new Set<string>([
  'daily',
  'weekly',
  'biweekly',
  'monthly',
  'yearly',
]);

export interface RecurringBillLike {
  id: string;
  user_id: string;
  account_id: string;
  category_id?: string | null;
  amount: number | string;
  type: string;
  note?: string | null;
  frequency: string;
  next_run_date: string;
  is_active?: boolean;
  is_shared?: boolean;
  responsibility_type?: string | null;
  event_type?: string | null;
}

export interface IncomeSourceLike {
  id: string;
  user_id: string;
  account_id?: string | null;
  name: string;
  expected_amount_minor: number | string;
  frequency: string;
  payday_day: number;
  weekend_adjustment?: string | null;
  next_expected_date: string;
  is_household_visible?: boolean;
  is_active?: boolean;
}

export interface ExistingPlannedEventKey {
  recurring_id?: string | null;
  income_source_id?: string | null;
  due_date: string;
}

export interface MaterializedPlannedEvent {
  id: string;
  isVirtual: true;
  user_id: string;
  account_id: string | null;
  category_id: string | null;
  recurring_id: string | null;
  income_source_id: string | null;
  debt_id: null;
  reconciled_transaction_id: null;
  title: string;
  event_type: PlannedEventType;
  direction: PlannedEventDirection;
  amount_minor: number;
  due_date: string;
  status: PlannedEventStatus;
  responsibility_type: string;
  scope: PlannedEventScope;
  note: string | null;
}

const MAX_MATERIALIZED_OCCURRENCES = 400;

function getMaxDaysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Advances an ISO YYYY-MM-DD date string by one recurring interval strictly in UTC.
 * For monthly schedules, preserves the original anchorDay across shorter months
 * (e.g. Jan 31 -> Feb 28 -> Mar 31).
 */
export function advanceRecurringDate(
  currentDateStr: string,
  frequency: string,
  anchorDay?: number,
): string {
  const parsed = parseUtcDate(currentDateStr);
  if (!parsed) {
    throw new Error(`Invalid recurring date string: ${currentDateStr}`);
  }

  const normalizedFrequency = frequency.toLowerCase();
  if (normalizedFrequency === 'daily') {
    return formatUtcDate(addUtcDays(parsed, 1));
  }
  if (normalizedFrequency === 'weekly') {
    return formatUtcDate(addUtcDays(parsed, 7));
  }
  if (normalizedFrequency === 'biweekly') {
    return formatUtcDate(addUtcDays(parsed, 14));
  }
  if (normalizedFrequency === 'monthly') {
    const year = parsed.getUTCFullYear();
    const nextMonthIndex = parsed.getUTCMonth() + 1;
    const targetMonthRef = new Date(Date.UTC(year, nextMonthIndex, 1));
    const targetYear = targetMonthRef.getUTCFullYear();
    const targetMonth = targetMonthRef.getUTCMonth();
    const desiredDay = anchorDay ?? parsed.getUTCDate();
    const clampedDay = Math.max(
      1,
      Math.min(desiredDay, getMaxDaysInUtcMonth(targetYear, targetMonth)),
    );
    return formatUtcDate(
      new Date(Date.UTC(targetYear, targetMonth, clampedDay)),
    );
  }
  if (normalizedFrequency === 'yearly') {
    const targetYear = parsed.getUTCFullYear() + 1;
    const targetMonth = parsed.getUTCMonth();
    const desiredDay = anchorDay ?? parsed.getUTCDate();
    const clampedDay = Math.max(
      1,
      Math.min(desiredDay, getMaxDaysInUtcMonth(targetYear, targetMonth)),
    );
    return formatUtcDate(
      new Date(Date.UTC(targetYear, targetMonth, clampedDay)),
    );
  }

  throw new Error(`Unsupported recurring frequency: ${frequency}`);
}

/**
 * Deterministically resolves the effective display status of a planned event
 * against a UTC YYYY-MM-DD reference date without mutating terminal states.
 */
export function resolveEffectiveEventStatus(
  status: PlannedEventStatus,
  dueDate: string,
  todayDate: string,
): PlannedEventStatus {
  if (status === 'paid' || status === 'cancelled' || status === 'skipped') {
    return status;
  }
  if (dueDate < todayDate) return 'overdue';
  if (dueDate === todayDate) return 'due';
  return 'planned';
}

function normalizeEventType(
  rawEventType: string | null | undefined,
  fallback: PlannedEventType,
): PlannedEventType {
  if (rawEventType && VALID_PLANNED_EVENT_TYPES.has(rawEventType)) {
    return rawEventType as PlannedEventType;
  }
  return fallback;
}

/**
 * Projects virtual calendar planned events for active recurring bills across
 * [rangeStart, rangeEnd] (inclusive), skipping any (recurring_id, due_date)
 * already materialized/persisted in planned_events so zero double-counting occurs.
 */
export function materializeRecurringBillsInRange(
  bills: RecurringBillLike[],
  rangeStart: string,
  rangeEnd: string,
  existingEvents: ExistingPlannedEventKey[] = [],
  todayDate: string = formatUtcDate(new Date()),
): MaterializedPlannedEvent[] {
  const startDate = parseUtcDate(rangeStart);
  const endDate = parseUtcDate(rangeEnd);
  if (!startDate || !endDate || rangeStart > rangeEnd) {
    return [];
  }

  const persistedKeys = new Set<string>();
  for (const event of existingEvents) {
    if (event.recurring_id && event.due_date) {
      persistedKeys.add(`${event.recurring_id}:${event.due_date}`);
    }
  }

  const materialized: MaterializedPlannedEvent[] = [];

  for (const bill of bills) {
    if (bill.is_active === false) continue;
    const freq = (bill.frequency || '').toLowerCase();
    if (!VALID_RECURRING_FREQUENCIES.has(freq)) continue;

    const firstParsed = parseUtcDate(bill.next_run_date);
    if (!firstParsed) continue;

    const anchorDay = firstParsed.getUTCDate();
    const amountMinor = Math.max(0, Math.round(Number(bill.amount || 0) * 100));
    const isIncome = bill.type === 'income';
    const direction: PlannedEventDirection = isIncome ? 'inflow' : 'outflow';
    const eventType = normalizeEventType(
      bill.event_type,
      isIncome ? 'income' : 'bill',
    );
    const scope: PlannedEventScope = bill.is_shared ? 'shared' : 'private';
    const title =
      typeof bill.note === 'string' && bill.note.trim().length > 0
        ? bill.note.trim()
        : isIncome
          ? 'Recurring Income'
          : 'Recurring Bill';

    let cursor = bill.next_run_date;
    let iterations = 0;

    while (cursor <= rangeEnd && iterations < MAX_MATERIALIZED_OCCURRENCES) {
      iterations += 1;

      if (cursor >= rangeStart) {
        const key = `${bill.id}:${cursor}`;
        if (!persistedKeys.has(key)) {
          materialized.push({
            id: `virtual-recurring-${bill.id}-${cursor}`,
            isVirtual: true,
            user_id: bill.user_id,
            account_id: bill.account_id || null,
            category_id: bill.category_id ?? null,
            recurring_id: bill.id,
            income_source_id: null,
            debt_id: null,
            reconciled_transaction_id: null,
            title,
            event_type: eventType,
            direction,
            amount_minor: amountMinor,
            due_date: cursor,
            status: resolveEffectiveEventStatus('planned', cursor, todayDate),
            responsibility_type: bill.responsibility_type || 'personal',
            scope,
            note: bill.note ?? null,
          });
        }
      }

      const nextCursor = advanceRecurringDate(cursor, freq, anchorDay);
      if (nextCursor <= cursor) break;
      cursor = nextCursor;
    }
  }

  return materialized.sort((a, b) => a.due_date.localeCompare(b.due_date));
}

function normalizeAdjustment(
  value: string | null | undefined,
): PaydayWeekendAdjustment {
  if (value === 'previous_working_day' || value === 'next_working_day') {
    return value;
  }
  return 'none';
}

/**
 * Projects virtual income occurrences for active income sources across
 * [rangeStart, rangeEnd] (inclusive), respecting payday_day + UK bank holiday
 * weekend adjustment rules and manual next_expected_date overrides, while
 * skipping any (income_source_id, due_date) already persisted in planned_events.
 */
export function materializeIncomeSourcesInRange(
  sources: IncomeSourceLike[],
  rangeStart: string,
  rangeEnd: string,
  existingEvents: ExistingPlannedEventKey[] = [],
  todayDate: string = formatUtcDate(new Date()),
  extraHolidays?: Set<string>,
): MaterializedPlannedEvent[] {
  const startDate = parseUtcDate(rangeStart);
  const endDate = parseUtcDate(rangeEnd);
  if (!startDate || !endDate || rangeStart > rangeEnd) {
    return [];
  }

  const persistedKeys = new Set<string>();
  for (const event of existingEvents) {
    if (event.income_source_id && event.due_date) {
      persistedKeys.add(`${event.income_source_id}:${event.due_date}`);
    }
  }

  const materialized: MaterializedPlannedEvent[] = [];

  for (const source of sources) {
    if (source.is_active === false) continue;
    const freq = (source.frequency || 'monthly').toLowerCase();
    if (!VALID_RECURRING_FREQUENCIES.has(freq) || freq === 'daily') continue;

    const amountMinor = Math.max(
      0,
      Math.round(Number(source.expected_amount_minor || 0)),
    );
    const adjustment = normalizeAdjustment(source.weekend_adjustment);
    const scope: PlannedEventScope = source.is_household_visible
      ? 'shared'
      : 'private';
    const nextExpected = parseUtcDate(source.next_expected_date)
      ? source.next_expected_date
      : null;

    const occurrenceDates: string[] = [];

    if (freq === 'monthly') {
      const nextExpectedMonthKey = nextExpected
        ? nextExpected.slice(0, 7)
        : null;
      const startYear = startDate.getUTCFullYear();
      const startMonth = startDate.getUTCMonth();
      const endYear = endDate.getUTCFullYear();
      const endMonth = endDate.getUTCMonth();

      // Pad by +-1 month so a shifted early-month payday (e.g. May 1 from May 4) is never missed
      const totalMonths =
        (endYear - startYear) * 12 + (endMonth - startMonth) + 2;

      for (
        let offset = -1;
        offset <= Math.min(totalMonths, MAX_MATERIALIZED_OCCURRENCES);
        offset += 1
      ) {
        const ref = new Date(Date.UTC(startYear, startMonth + offset, 1));
        const year = ref.getUTCFullYear();
        const monthIndex = ref.getUTCMonth();
        const monthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

        let candidateDate: string;
        if (nextExpected && nextExpectedMonthKey === monthKey) {
          // Honor explicit next_expected_date override for its calendar month
          candidateDate = nextExpected;
        } else {
          const { adjustedDate } = getAdjustedPaydayForMonth(
            year,
            monthIndex,
            source.payday_day,
            adjustment,
            extraHolidays,
          );
          candidateDate = formatUtcDate(adjustedDate);
        }

        // Do not materialize occurrences earlier than next_expected_date when next_expected_date is set
        if (nextExpected && candidateDate < nextExpected) {
          continue;
        }

        if (
          candidateDate >= rangeStart &&
          candidateDate <= rangeEnd &&
          !occurrenceDates.includes(candidateDate)
        ) {
          occurrenceDates.push(candidateDate);
        }
      }
    } else if (nextExpected) {
      const parsedAnchor = parseUtcDate(nextExpected)!;
      const anchorDay = parsedAnchor.getUTCDate();
      let cursor = nextExpected;
      let iterations = 0;

      while (cursor <= rangeEnd && iterations < MAX_MATERIALIZED_OCCURRENCES) {
        iterations += 1;
        const parsedCursor = parseUtcDate(cursor)!;
        const adjusted =
          iterations === 1
            ? cursor
            : formatUtcDate(
                adjustPaydayForWorkingDay(
                  parsedCursor,
                  adjustment,
                  extraHolidays,
                ),
              );

        if (
          adjusted >= rangeStart &&
          adjusted <= rangeEnd &&
          !occurrenceDates.includes(adjusted)
        ) {
          occurrenceDates.push(adjusted);
        }

        const nextCursor = advanceRecurringDate(cursor, freq, anchorDay);
        if (nextCursor <= cursor) break;
        cursor = nextCursor;
      }
    }

    for (const dueDate of occurrenceDates) {
      const key = `${source.id}:${dueDate}`;
      if (persistedKeys.has(key)) continue;

      materialized.push({
        id: `virtual-income-${source.id}-${dueDate}`,
        isVirtual: true,
        user_id: source.user_id,
        account_id: source.account_id ?? null,
        category_id: null,
        recurring_id: null,
        income_source_id: source.id,
        debt_id: null,
        reconciled_transaction_id: null,
        title: source.name,
        event_type: 'income',
        direction: 'inflow',
        amount_minor: amountMinor,
        due_date: dueDate,
        status: resolveEffectiveEventStatus('planned', dueDate, todayDate),
        responsibility_type: 'personal',
        scope,
        note: null,
      });
    }
  }

  return materialized.sort((a, b) => a.due_date.localeCompare(b.due_date));
}
