import {
  adjustPaydayForWorkingDay,
  calculateFinancialCycleWindow,
  computeNextExpectedIncomeDate,
  getUkBankHolidays,
  parseUtcDate,
} from 'src/utils/common/payday-cycle.util';

describe('PaydayCycleUtil — UK Weekend & Bank-Holiday-Aware Payday Cycles (Milestone 4.1 / Rule F9)', () => {
  describe('England & Wales UK Bank Holidays', () => {
    it('computes exact 2026 UK bank holidays including Easter & Boxing Day substitute', () => {
      const holidays2026 = getUkBankHolidays(2026);
      expect(holidays2026.has('2026-01-01')).toBe(true); // Thu New Year's Day
      expect(holidays2026.has('2026-04-03')).toBe(true); // Good Friday
      expect(holidays2026.has('2026-04-06')).toBe(true); // Easter Monday
      expect(holidays2026.has('2026-05-04')).toBe(true); // Early May Bank Holiday
      expect(holidays2026.has('2026-05-25')).toBe(true); // Spring Bank Holiday
      expect(holidays2026.has('2026-08-31')).toBe(true); // Summer Bank Holiday
      expect(holidays2026.has('2026-12-25')).toBe(true); // Fri Christmas Day
      expect(holidays2026.has('2026-12-28')).toBe(true); // Mon Boxing Day substitute (Dec 26 is Sat)
      expect(holidays2026.has('2026-12-26')).toBe(false);
    });

    it('computes exact 2027 UK bank holidays including Sat/Sun Christmas substitutes', () => {
      const holidays2027 = getUkBankHolidays(2027);
      expect(holidays2027.has('2027-01-01')).toBe(true); // Fri New Year's Day
      expect(holidays2027.has('2027-03-26')).toBe(true); // Good Friday
      expect(holidays2027.has('2027-03-29')).toBe(true); // Easter Monday
      expect(holidays2027.has('2027-12-27')).toBe(true); // Mon Christmas substitute
      expect(holidays2027.has('2027-12-28')).toBe(true); // Tue Boxing Day substitute
    });
  });

  describe('Working-Day Adjustments', () => {
    it('shifts Saturday 4 April 2026 (Easter weekend) backward to Thursday 2 April or forward to Tuesday 7 April', () => {
      const apr4 = parseUtcDate('2026-04-04')!;

      // none -> unchanged
      expect(
        adjustPaydayForWorkingDay(apr4, 'none').toISOString().split('T')[0],
      ).toBe('2026-04-04');

      // previous_working_day -> skips Sat Apr 4 and Good Friday Apr 3 -> Thu Apr 2
      expect(
        adjustPaydayForWorkingDay(apr4, 'previous_working_day')
          .toISOString()
          .split('T')[0],
      ).toBe('2026-04-02');

      // next_working_day -> skips Sat Apr 4, Sun Apr 5, Easter Monday Apr 6 -> Tue Apr 7
      expect(
        adjustPaydayForWorkingDay(apr4, 'next_working_day')
          .toISOString()
          .split('T')[0],
      ).toBe('2026-04-07');
    });

    it('shifts Early May Bank Holiday (Mon 4 May 2026) to Fri 1 May or Tue 5 May', () => {
      const may4 = parseUtcDate('2026-05-04')!;
      expect(
        adjustPaydayForWorkingDay(may4, 'previous_working_day')
          .toISOString()
          .split('T')[0],
      ).toBe('2026-05-01');
      expect(
        adjustPaydayForWorkingDay(may4, 'next_working_day')
          .toISOString()
          .split('T')[0],
      ).toBe('2026-05-05');
    });
  });

  describe('calculateFinancialCycleWindow', () => {
    it('computes exact 4th-to-4th payday cycle mid-cycle and on payday itself', () => {
      // Mid-cycle: 15 June 2026 (4 June is Thu, 4 July is Sat)
      const mid = calculateFinancialCycleWindow({
        now: new Date('2026-06-15T10:00:00Z'),
        paydayDay: 4,
        weekendAdjustment: 'previous_working_day',
        cycleMode: 'payday',
      });
      expect(mid.cycleStartDate).toBe('2026-06-04');
      expect(mid.cycleEndDate).toBe('2026-07-03'); // Sat Jul 4 -> Fri Jul 3
      expect(mid.cycleEndInclusiveDate).toBe('2026-07-02');
      expect(mid.nextPaydayDate).toBe('2026-07-03');
      expect(mid.daysUntilPayday).toBe(18);
      expect(mid.wasAdjustedForHolidayOrWeekend).toBe(true);

      // On payday itself (Fri 3 July 2026): daysUntilPayday = 0, paydayProgress = 1, new cycle starts July 3
      const onPayday = calculateFinancialCycleWindow({
        now: new Date('2026-07-03T08:00:00Z'),
        paydayDay: 4,
        weekendAdjustment: 'previous_working_day',
        cycleMode: 'payday',
      });
      expect(onPayday.daysUntilPayday).toBe(0);
      expect(onPayday.paydayProgress).toBe(1);
      expect(onPayday.nextPaydayDate).toBe('2026-07-03');
      expect(onPayday.cycleStartDate).toBe('2026-07-03');
      expect(onPayday.cycleEndDate).toBe('2026-08-04');
    });

    it('supports manual expected-date override and automatically falls back once the override date passes', () => {
      // Manual override moves May payday to 2026-05-08
      const beforeOverride = calculateFinancialCycleWindow({
        now: new Date('2026-05-02T12:00:00Z'),
        paydayDay: 4,
        weekendAdjustment: 'none',
        cycleMode: 'payday',
        manualNextPaydayDate: '2026-05-08',
      });
      expect(beforeOverride.usedManualOverride).toBe(true);
      expect(beforeOverride.nextPaydayDate).toBe('2026-05-08');
      expect(beforeOverride.daysUntilPayday).toBe(6);
      expect(beforeOverride.cycleStartDate).toBe('2026-04-04');
      expect(beforeOverride.cycleEndDate).toBe('2026-05-08');

      // Stale manual date in the past is ignored gracefully
      const afterOverride = calculateFinancialCycleWindow({
        now: new Date('2026-05-10T12:00:00Z'),
        paydayDay: 4,
        weekendAdjustment: 'none',
        cycleMode: 'payday',
        manualNextPaydayDate: '2026-05-08',
      });
      expect(afterOverride.usedManualOverride).toBe(false);
      expect(afterOverride.nextPaydayDate).toBe('2026-06-04');
      expect(afterOverride.cycleStartDate).toBe('2026-05-04');
      expect(afterOverride.cycleEndDate).toBe('2026-06-04');
    });

    it('supports calendar-month reporting mode alongside accurate payday countdown', () => {
      const cal = calculateFinancialCycleWindow({
        now: new Date('2026-06-15T12:00:00Z'),
        paydayDay: 4,
        weekendAdjustment: 'none',
        cycleMode: 'calendar',
      });
      expect(cal.cycleMode).toBe('calendar');
      expect(cal.cycleStartDate).toBe('2026-06-01');
      expect(cal.cycleEndDate).toBe('2026-07-01');
      expect(cal.cycleEndInclusiveDate).toBe('2026-06-30');
      expect(cal.nextPaydayDate).toBe('2026-07-04');
      expect(cal.daysUntilPayday).toBe(19);
    });

    it('computes default next expected income dates for monthly, weekly, biweekly, and yearly', () => {
      const now = new Date('2026-06-10T12:00:00Z');
      expect(
        computeNextExpectedIncomeDate({
          now,
          frequency: 'monthly',
          paydayDay: 4,
          weekendAdjustment: 'previous_working_day',
        }),
      ).toBe('2026-07-03');

      expect(
        computeNextExpectedIncomeDate({
          now,
          frequency: 'weekly',
          paydayDay: 1,
        }),
      ).toBe('2026-06-17');

      expect(
        computeNextExpectedIncomeDate({
          now,
          frequency: 'biweekly',
          paydayDay: 1,
        }),
      ).toBe('2026-06-24');

      expect(
        computeNextExpectedIncomeDate({
          now,
          frequency: 'yearly',
          paydayDay: 4,
        }),
      ).toBe('2027-06-04');
    });
  });
});
