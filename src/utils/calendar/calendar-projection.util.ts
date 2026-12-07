import {
  PlannedEventDirection,
  PlannedEventStatus,
  PlannedEventType,
} from './calendar-materialization.util';
import {
  addUtcDays,
  formatUtcDate,
  parseUtcDate,
} from '../common/payday-cycle.util';

export const MAX_CALENDAR_PROJECTION_DAYS = 366;

export interface CalendarProjectionEventItem {
  id: string;
  isVirtual: boolean;
  title: string;
  event_type: PlannedEventType;
  direction: PlannedEventDirection;
  amount_minor: number;
  amount: number;
  due_date: string;
  status: PlannedEventStatus;
  scope: string;
  responsibility_type: string;
  account_id: string | null;
  reconciled_transaction_id: string | null;
}

export interface CalendarProjectionDay {
  date: string;
  isToday: boolean;
  isPast: boolean;
  openingBalanceMinor: number;
  openingBalance: number;
  inflowMinor: number;
  inflow: number;
  outflowMinor: number;
  outflow: number;
  netChangeMinor: number;
  netChange: number;
  projectedBalanceMinor: number;
  projectedBalance: number;
  belowBuffer: boolean;
  isNegative: boolean;
  events: CalendarProjectionEventItem[];
}

export interface CalendarProjectionInput {
  viewMode: 'personal' | 'household';
  from: string;
  to: string;
  todayDate: string;
  startingBalanceMinor: number;
  minimumSafeBufferMinor: number;
  events: CalendarProjectionEventItem[];
}

export interface CalendarProjectionResult {
  viewMode: 'personal' | 'household';
  from: string;
  to: string;
  todayDate: string;
  startingBalanceMinor: number;
  startingBalance: number;
  openingBalanceMinor: number;
  openingBalance: number;
  endingBalanceMinor: number;
  endingBalance: number;
  minimumSafeBufferMinor: number;
  minimumSafeBuffer: number;
  lowestBalanceMinor: number;
  lowestBalance: number;
  lowestBalanceDate: string;
  belowBufferDaysCount: number;
  firstBelowBufferDate: string | null;
  negativeBalanceDaysCount: number;
  firstNegativeBalanceDate: string | null;
  overdueUnpaidMinor: number;
  overdueUnpaid: number;
  overdueUnpaidCount: number;
  totalScheduledInflowMinor: number;
  totalScheduledInflow: number;
  totalScheduledOutflowMinor: number;
  totalScheduledOutflow: number;
  days: CalendarProjectionDay[];
}

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function isOpenEventStatus(status: PlannedEventStatus): boolean {
  return status !== 'paid' && status !== 'cancelled' && status !== 'skipped';
}

/**
 * Returns the signed cashflow delta in integer pence for a single calendar event.
 * Paid, cancelled, skipped, milestone, and internal transfer events contribute 0
 * so settled transactions are never double-counted (Rule F8).
 */
export function getEventCashflowDeltaMinor(
  event: Pick<
    CalendarProjectionEventItem,
    'status' | 'direction' | 'amount_minor'
  >,
): number {
  if (!isOpenEventStatus(event.status)) return 0;
  const amount = Math.max(0, Math.round(Number(event.amount_minor || 0)));
  if (event.direction === 'inflow') return amount;
  if (event.direction === 'outflow') return -amount;
  return 0;
}

/**
 * Deterministically computes day-by-day projected liquid spendable balances in
 * integer pence across [from, to] (inclusive) in UTC with low-buffer and negative
 * balance warning flags.
 */
export function calculateDailyCalendarProjection(
  input: CalendarProjectionInput,
): CalendarProjectionResult {
  const fromDate = parseUtcDate(input.from);
  const toDate = parseUtcDate(input.to);
  if (!fromDate || !toDate || input.from > input.to) {
    throw new Error('Invalid projection range.');
  }

  const totalDays =
    Math.round(
      (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24),
    ) + 1;
  if (totalDays > MAX_CALENDAR_PROJECTION_DAYS) {
    throw new Error(
      `Projection range cannot exceed ${MAX_CALENDAR_PROJECTION_DAYS} days.`,
    );
  }

  const startingBalanceMinor = Math.round(input.startingBalanceMinor || 0);
  const minimumSafeBufferMinor = Math.max(
    0,
    Math.round(input.minimumSafeBufferMinor || 0),
  );
  const { todayDate, from, to, viewMode, events } = input;

  // Separate events: overdue unpaid (< today), pre-window carry-forward ([today, from)), and in-window ([from, to])
  let overdueUnpaidMinor = 0;
  let overdueUnpaidCount = 0;
  let carryForwardDeltaMinor = 0;
  const eventsByDate = new Map<string, CalendarProjectionEventItem[]>();

  for (const event of events) {
    if (event.due_date < todayDate) {
      if (isOpenEventStatus(event.status) && event.direction === 'outflow') {
        overdueUnpaidMinor += Math.max(
          0,
          Math.round(Number(event.amount_minor || 0)),
        );
        overdueUnpaidCount += 1;
      }
    } else if (from > todayDate && event.due_date < from) {
      carryForwardDeltaMinor += getEventCashflowDeltaMinor(event);
    }

    if (event.due_date >= from && event.due_date <= to) {
      const bucket = eventsByDate.get(event.due_date) || [];
      bucket.push(event);
      eventsByDate.set(event.due_date, bucket);
    }
  }

  const openingBalanceMinor =
    from > todayDate
      ? startingBalanceMinor + carryForwardDeltaMinor
      : startingBalanceMinor;

  let runningBalanceMinor = openingBalanceMinor;
  let totalScheduledInflowMinor = 0;
  let totalScheduledOutflowMinor = 0;

  let lowestBalanceMinor = openingBalanceMinor;
  let lowestBalanceDate =
    from >= todayDate ? from : todayDate <= to ? todayDate : from;
  let hasInitializedLowest = false;

  let belowBufferDaysCount = 0;
  let firstBelowBufferDate: string | null = null;
  let negativeBalanceDaysCount = 0;
  let firstNegativeBalanceDate: string | null = null;

  const days: CalendarProjectionDay[] = [];

  for (let idx = 0; idx < totalDays; idx += 1) {
    const dateStr = formatUtcDate(addUtcDays(fromDate, idx));
    const isPast = dateStr < todayDate;
    const isToday = dateStr === todayDate;
    const dayEvents = eventsByDate.get(dateStr) || [];

    const dayOpeningMinor = isPast ? startingBalanceMinor : runningBalanceMinor;
    let inflowMinor = 0;
    let outflowMinor = 0;

    if (!isPast) {
      for (const event of dayEvents) {
        const delta = getEventCashflowDeltaMinor(event);
        if (delta > 0) inflowMinor += delta;
        else if (delta < 0) outflowMinor += Math.abs(delta);
      }
    }

    const netChangeMinor = inflowMinor - outflowMinor;
    const projectedBalanceMinor = isPast
      ? startingBalanceMinor
      : dayOpeningMinor + netChangeMinor;

    if (!isPast) {
      runningBalanceMinor = projectedBalanceMinor;
      totalScheduledInflowMinor += inflowMinor;
      totalScheduledOutflowMinor += outflowMinor;
    }

    const belowBuffer = projectedBalanceMinor < minimumSafeBufferMinor;
    const isNegative = projectedBalanceMinor < 0;

    if (!isPast) {
      if (!hasInitializedLowest || projectedBalanceMinor < lowestBalanceMinor) {
        lowestBalanceMinor = projectedBalanceMinor;
        lowestBalanceDate = dateStr;
        hasInitializedLowest = true;
      }

      if (belowBuffer) {
        belowBufferDaysCount += 1;
        if (!firstBelowBufferDate) firstBelowBufferDate = dateStr;
      }

      if (isNegative) {
        negativeBalanceDaysCount += 1;
        if (!firstNegativeBalanceDate) firstNegativeBalanceDate = dateStr;
      }
    }

    days.push({
      date: dateStr,
      isToday,
      isPast,
      openingBalanceMinor: dayOpeningMinor,
      openingBalance: toMajor(dayOpeningMinor),
      inflowMinor,
      inflow: toMajor(inflowMinor),
      outflowMinor,
      outflow: toMajor(outflowMinor),
      netChangeMinor,
      netChange: toMajor(netChangeMinor),
      projectedBalanceMinor,
      projectedBalance: toMajor(projectedBalanceMinor),
      belowBuffer,
      isNegative,
      events: dayEvents,
    });
  }

  const endingBalanceMinor =
    days.length > 0
      ? days[days.length - 1].projectedBalanceMinor
      : openingBalanceMinor;

  return {
    viewMode,
    from,
    to,
    todayDate,
    startingBalanceMinor,
    startingBalance: toMajor(startingBalanceMinor),
    openingBalanceMinor,
    openingBalance: toMajor(openingBalanceMinor),
    endingBalanceMinor,
    endingBalance: toMajor(endingBalanceMinor),
    minimumSafeBufferMinor,
    minimumSafeBuffer: toMajor(minimumSafeBufferMinor),
    lowestBalanceMinor,
    lowestBalance: toMajor(lowestBalanceMinor),
    lowestBalanceDate,
    belowBufferDaysCount,
    firstBelowBufferDate,
    negativeBalanceDaysCount,
    firstNegativeBalanceDate,
    overdueUnpaidMinor,
    overdueUnpaid: toMajor(overdueUnpaidMinor),
    overdueUnpaidCount,
    totalScheduledInflowMinor,
    totalScheduledInflow: toMajor(totalScheduledInflowMinor),
    totalScheduledOutflowMinor,
    totalScheduledOutflow: toMajor(totalScheduledOutflowMinor),
    days,
  };
}
