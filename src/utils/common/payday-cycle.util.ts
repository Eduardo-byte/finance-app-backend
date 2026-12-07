export type PaydayWeekendAdjustment =
  | 'none'
  | 'previous_working_day'
  | 'next_working_day';

export type ReportingCycleMode = 'payday' | 'calendar';

export type IncomeFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export const VALID_PAYDAY_WEEKEND_ADJUSTMENTS = new Set<string>([
  'none',
  'previous_working_day',
  'next_working_day',
]);

export const VALID_REPORTING_CYCLE_MODES = new Set<string>([
  'payday',
  'calendar',
]);

export const VALID_INCOME_FREQUENCIES = new Set<string>([
  'weekly',
  'biweekly',
  'monthly',
  'yearly',
]);

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ukBankHolidayCache = new Map<number, Set<string>>();

export function formatUtcDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

export function parseUtcDate(dateStr: string): Date | null {
  if (!ISO_DATE_PATTERN.test(dateStr)) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

function getMaxDaysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function computeEasterSundayUtc(year: number): Date {
  // Anonymous Gregorian Computus
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function getNthWeekdayInMonthUtc(
  year: number,
  monthIndex: number,
  weekday: number,
  nth: number,
): Date {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const offset = (weekday - firstDay.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, monthIndex, 1 + offset + (nth - 1) * 7));
}

function getLastWeekdayInMonthUtc(
  year: number,
  monthIndex: number,
  weekday: number,
): Date {
  const lastDayNum = getMaxDaysInUtcMonth(year, monthIndex);
  const lastDay = new Date(Date.UTC(year, monthIndex, lastDayNum));
  const offset = (lastDay.getUTCDay() - weekday + 7) % 7;
  return new Date(Date.UTC(year, monthIndex, lastDayNum - offset));
}

/**
 * Deterministically computes official England & Wales UK bank holidays for any year
 * (New Year's Day + substitute, Good Friday, Easter Monday, Early May, Spring, Summer,
 * Christmas Day & Boxing Day + UK weekend substitute rules).
 */
export function getUkBankHolidays(year: number): Set<string> {
  const cached = ukBankHolidayCache.get(year);
  if (cached) return new Set(cached);

  const holidays = new Set<string>();

  // 1. New Year's Day (or substitute Monday if Sat/Sun)
  const newYearsDay = new Date(Date.UTC(year, 0, 1));
  const nydDow = newYearsDay.getUTCDay();
  if (nydDow === 6) {
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 0, 3))));
  } else if (nydDow === 0) {
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 0, 2))));
  } else {
    holidays.add(formatUtcDate(newYearsDay));
  }

  // 2. Good Friday & Easter Monday
  const easterSunday = computeEasterSundayUtc(year);
  holidays.add(formatUtcDate(addUtcDays(easterSunday, -2)));
  holidays.add(formatUtcDate(addUtcDays(easterSunday, 1)));

  // 3. Early May Bank Holiday (first Monday of May)
  holidays.add(formatUtcDate(getNthWeekdayInMonthUtc(year, 4, 1, 1)));

  // 4. Spring Bank Holiday (last Monday of May)
  holidays.add(formatUtcDate(getLastWeekdayInMonthUtc(year, 4, 1)));

  // 5. Summer Bank Holiday (last Monday of August)
  holidays.add(formatUtcDate(getLastWeekdayInMonthUtc(year, 7, 1)));

  // 6. Christmas Day & Boxing Day (with UK weekend substitutes)
  const christmas = new Date(Date.UTC(year, 11, 25));
  const xmasDow = christmas.getUTCDay();
  if (xmasDow === 6) {
    // Sat Dec 25, Sun Dec 26 -> Mon Dec 27 & Tue Dec 28
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 27))));
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 28))));
  } else if (xmasDow === 0) {
    // Sun Dec 25, Mon Dec 26 -> Mon Dec 26 & Tue Dec 27
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 26))));
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 27))));
  } else if (xmasDow === 5) {
    // Fri Dec 25, Sat Dec 26 -> Fri Dec 25 & Mon Dec 28
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 25))));
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 28))));
  } else {
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 25))));
    holidays.add(formatUtcDate(new Date(Date.UTC(year, 11, 26))));
  }

  ukBankHolidayCache.set(year, holidays);
  return new Set(holidays);
}

export function isUkNonWorkingDay(
  utcDate: Date,
  extraHolidays?: Set<string>,
): boolean {
  const dow = utcDate.getUTCDay();
  if (dow === 0 || dow === 6) return true;
  const iso = formatUtcDate(utcDate);
  if (extraHolidays?.has(iso)) return true;
  return getUkBankHolidays(utcDate.getUTCFullYear()).has(iso);
}

export function adjustPaydayForWorkingDay(
  utcDate: Date,
  adjustment: PaydayWeekendAdjustment = 'none',
  extraHolidays?: Set<string>,
): Date {
  if (adjustment === 'none') return utcDate;
  const step = adjustment === 'previous_working_day' ? -1 : 1;
  let candidate = new Date(utcDate.getTime());
  let guard = 0;
  while (isUkNonWorkingDay(candidate, extraHolidays) && guard < 14) {
    candidate = addUtcDays(candidate, step);
    guard += 1;
  }
  return candidate;
}

export function getAdjustedPaydayForMonth(
  year: number,
  monthIndex: number,
  paydayDay: number,
  adjustment: PaydayWeekendAdjustment = 'none',
  extraHolidays?: Set<string>,
): { rawDate: Date; adjustedDate: Date; wasAdjusted: boolean } {
  const clampedDay = Math.max(
    1,
    Math.min(paydayDay, getMaxDaysInUtcMonth(year, monthIndex)),
  );
  const rawDate = new Date(Date.UTC(year, monthIndex, clampedDay));
  const adjustedDate = adjustPaydayForWorkingDay(
    rawDate,
    adjustment,
    extraHolidays,
  );
  return {
    rawDate,
    adjustedDate,
    wasAdjusted: adjustedDate.getTime() !== rawDate.getTime(),
  };
}

export interface PaydayCycleInput {
  now: Date;
  paydayDay: number;
  weekendAdjustment?: PaydayWeekendAdjustment;
  cycleMode?: ReportingCycleMode;
  manualNextPaydayDate?: string | null;
  extraHolidays?: Set<string>;
}

export interface FinancialCycleWindow {
  cycleMode: ReportingCycleMode;
  cycleStartDate: string;
  cycleEndDate: string;
  cycleEndInclusiveDate: string;
  nextPaydayDate: string;
  previousPaydayDate: string;
  daysUntilPayday: number;
  paydayProgress: number;
  wasAdjustedForHolidayOrWeekend: boolean;
  usedManualOverride: boolean;
}

interface PaydayCandidate {
  date: Date;
  wasAdjusted: boolean;
}

/**
 * Computes timezone-independent UTC payday-cycle and calendar-month bounds (Rule F9).
 * - On payday itself: daysUntilPayday = 0, paydayProgress = 1.0, and cycleStartDate starts the new payday cycle.
 * - Supports UK weekend/bank-holiday shifts and manual expected-date overrides.
 */
export function calculateFinancialCycleWindow(
  input: PaydayCycleInput,
): FinancialCycleWindow {
  const todayYear = input.now.getUTCFullYear();
  const todayMonth = input.now.getUTCMonth();
  const todayDay = input.now.getUTCDate();
  const today = new Date(Date.UTC(todayYear, todayMonth, todayDay));
  const todayMs = today.getTime();

  const paydayDay = Math.max(1, Math.min(31, Math.round(input.paydayDay || 1)));
  const adjustment: PaydayWeekendAdjustment = input.weekendAdjustment ?? 'none';
  const cycleMode: ReportingCycleMode = input.cycleMode ?? 'payday';

  // Build sorted candidate paydays across [-2, +2] months around today
  const candidates: PaydayCandidate[] = [];
  for (let offset = -2; offset <= 2; offset += 1) {
    const ref = new Date(Date.UTC(todayYear, todayMonth + offset, 1));
    const { adjustedDate, wasAdjusted } = getAdjustedPaydayForMonth(
      ref.getUTCFullYear(),
      ref.getUTCMonth(),
      paydayDay,
      adjustment,
      input.extraHolidays,
    );
    if (!candidates.some((c) => c.date.getTime() === adjustedDate.getTime())) {
      candidates.push({ date: adjustedDate, wasAdjusted });
    }
  }
  candidates.sort((a, b) => a.date.getTime() - b.date.getTime());

  const parsedManual = input.manualNextPaydayDate
    ? parseUtcDate(input.manualNextPaydayDate)
    : null;
  const usedManualOverride =
    parsedManual !== null && parsedManual.getTime() >= todayMs;

  let nextPayday: Date;
  let wasAdjustedForHolidayOrWeekend = false;

  if (usedManualOverride && parsedManual) {
    nextPayday = parsedManual;
  } else {
    const nextCandidate =
      candidates.find((c) => c.date.getTime() >= todayMs) ??
      candidates[candidates.length - 1];
    nextPayday = nextCandidate.date;
    wasAdjustedForHolidayOrWeekend = nextCandidate.wasAdjusted;
  }

  // Previous payday strictly before today (for paydayProgress = 1.0 on payday itself)
  const prevCandidatesBeforeToday = candidates.filter(
    (c) =>
      c.date.getTime() < todayMs && c.date.getTime() < nextPayday.getTime(),
  );
  const previousPayday =
    prevCandidatesBeforeToday[prevCandidatesBeforeToday.length - 1]?.date ??
    addUtcDays(nextPayday, -30);

  const daysUntilPayday = Math.max(
    0,
    Math.round((nextPayday.getTime() - todayMs) / MS_PER_DAY),
  );
  const cycleTotalDays = Math.max(
    1,
    Math.round((nextPayday.getTime() - previousPayday.getTime()) / MS_PER_DAY),
  );
  const cycleDaysElapsed = Math.max(
    0,
    Math.round((todayMs - previousPayday.getTime()) / MS_PER_DAY),
  );
  const paydayProgress = Math.max(
    0,
    Math.min(1, cycleDaysElapsed / cycleTotalDays),
  );

  // Determine reporting cycle bounds [cycleStart, cycleEnd)
  let cycleStart: Date;
  let cycleEnd: Date;

  if (cycleMode === 'calendar') {
    cycleStart = new Date(Date.UTC(todayYear, todayMonth, 1));
    cycleEnd = new Date(Date.UTC(todayYear, todayMonth + 1, 1));
  } else if (usedManualOverride && parsedManual) {
    if (parsedManual.getTime() === todayMs) {
      cycleStart = parsedManual;
      const nextScheduledAfter = candidates.find(
        (c) => c.date.getTime() > parsedManual.getTime(),
      );
      cycleEnd = nextScheduledAfter?.date ?? addUtcDays(parsedManual, 30);
    } else {
      const prevOnOrBeforeToday = candidates.filter(
        (c) =>
          c.date.getTime() <= todayMs &&
          c.date.getTime() < parsedManual.getTime(),
      );
      cycleStart =
        prevOnOrBeforeToday[prevOnOrBeforeToday.length - 1]?.date ??
        previousPayday;
      cycleEnd = parsedManual;
    }
  } else {
    const onOrBeforeToday = candidates.filter(
      (c) => c.date.getTime() <= todayMs,
    );
    cycleStart =
      onOrBeforeToday[onOrBeforeToday.length - 1]?.date ?? previousPayday;
    const strictlyAfterStart = candidates.find(
      (c) => c.date.getTime() > cycleStart.getTime(),
    );
    cycleEnd = strictlyAfterStart?.date ?? addUtcDays(cycleStart, 30);
  }

  const cycleEndInclusive = addUtcDays(cycleEnd, -1);

  return {
    cycleMode,
    cycleStartDate: formatUtcDate(cycleStart),
    cycleEndDate: formatUtcDate(cycleEnd),
    cycleEndInclusiveDate: formatUtcDate(cycleEndInclusive),
    nextPaydayDate: formatUtcDate(nextPayday),
    previousPaydayDate: formatUtcDate(previousPayday),
    daysUntilPayday,
    paydayProgress,
    wasAdjustedForHolidayOrWeekend,
    usedManualOverride,
  };
}

/**
 * Computes the default next expected income date when not manually specified.
 */
export function computeNextExpectedIncomeDate(params: {
  now: Date;
  frequency: IncomeFrequency;
  paydayDay: number;
  weekendAdjustment?: PaydayWeekendAdjustment;
  extraHolidays?: Set<string>;
}): string {
  const {
    now,
    frequency,
    paydayDay,
    weekendAdjustment = 'none',
    extraHolidays,
  } = params;

  if (frequency === 'monthly') {
    const window = calculateFinancialCycleWindow({
      now,
      paydayDay,
      weekendAdjustment,
      cycleMode: 'payday',
      extraHolidays,
    });
    return window.nextPaydayDate;
  }

  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  if (frequency === 'weekly') {
    return formatUtcDate(
      adjustPaydayForWorkingDay(
        addUtcDays(today, 7),
        weekendAdjustment,
        extraHolidays,
      ),
    );
  }

  if (frequency === 'biweekly') {
    return formatUtcDate(
      adjustPaydayForWorkingDay(
        addUtcDays(today, 14),
        weekendAdjustment,
        extraHolidays,
      ),
    );
  }

  // yearly
  const { adjustedDate } = getAdjustedPaydayForMonth(
    now.getUTCFullYear() + 1,
    now.getUTCMonth(),
    paydayDay,
    weekendAdjustment,
    extraHolidays,
  );
  return formatUtcDate(adjustedDate);
}
