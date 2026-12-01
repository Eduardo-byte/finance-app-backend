import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CreateIncomeSourceInsert,
  IncomeSourceRecord,
  IncomeSourcesRepository,
} from 'src/repositories/income-sources.repository';
import { UserRepository } from 'src/repositories/user.repository';
import { normalizeRecurringToMonthlyMinor } from 'src/utils/account-eligibility.util';
import {
  calculateFinancialCycleWindow,
  computeNextExpectedIncomeDate,
  FinancialCycleWindow,
  IncomeFrequency,
  parseUtcDate,
  PaydayWeekendAdjustment,
  ReportingCycleMode,
  VALID_INCOME_FREQUENCIES,
  VALID_PAYDAY_WEEKEND_ADJUSTMENTS,
  VALID_REPORTING_CYCLE_MODES,
} from 'src/utils/payday-cycle.util';
import { toPositiveMinorUnits } from 'src/utils/transaction-splits.util';

export interface IncomeSourcePayload {
  id?: unknown;
  name?: unknown;
  account_id?: unknown;
  expected_amount?: unknown;
  expected_amount_minor?: unknown;
  frequency?: unknown;
  payday_day?: unknown;
  weekend_adjustment?: unknown;
  next_expected_date?: unknown;
  is_primary?: unknown;
  is_household_visible?: unknown;
  is_active?: unknown;
}

export interface IncomeSourceResponse extends IncomeSourceRecord {
  expected_amount: number;
  monthly_equivalent_minor: number;
  monthly_equivalent: number;
  account_name: string | null;
}

export interface CyclePreviewQuery {
  mode?: string;
  date?: string;
}

export interface CyclePreviewResponse extends FinancialCycleWindow {
  paydayDay: number;
  weekendAdjustment: PaydayWeekendAdjustment;
  primaryIncomeSource: {
    id: string;
    name: string;
    expectedAmount: number;
    nextExpectedDate: string;
  } | null;
}

@Injectable()
export class IncomeSourcesService {
  constructor(
    private readonly incomeSourcesRepository: IncomeSourcesRepository,
    private readonly userRepository: UserRepository,
  ) {}

  private formatIncomeSource(record: IncomeSourceRecord): IncomeSourceResponse {
    const amountMinor = Number(record.expected_amount_minor);
    const monthlyMinor = normalizeRecurringToMonthlyMinor(
      amountMinor,
      record.frequency,
    );
    const accountObj = Array.isArray(record.accounts)
      ? record.accounts[0]
      : record.accounts;

    return {
      ...record,
      expected_amount_minor: amountMinor,
      expected_amount: amountMinor / 100,
      monthly_equivalent_minor: monthlyMinor,
      monthly_equivalent: monthlyMinor / 100,
      account_name: accountObj?.name ?? null,
    };
  }

  private resolveExpectedAmountMinor(body: IncomeSourcePayload): number {
    if (
      body.expected_amount_minor !== undefined &&
      body.expected_amount_minor !== null
    ) {
      const parsed =
        typeof body.expected_amount_minor === 'number'
          ? body.expected_amount_minor
          : typeof body.expected_amount_minor === 'string' &&
              body.expected_amount_minor.trim()
            ? Number(body.expected_amount_minor)
            : Number.NaN;

      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new BadRequestException(
          'expected_amount_minor must be a positive integer.',
        );
      }
      return parsed;
    }

    if (body.expected_amount !== undefined && body.expected_amount !== null) {
      return toPositiveMinorUnits(body.expected_amount);
    }

    throw new BadRequestException(
      'Either expected_amount or expected_amount_minor is required.',
    );
  }

  private parsePaydayDay(raw: unknown): number {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) {
      throw new BadRequestException(
        'payday_day must be an integer between 1 and 31.',
      );
    }
    return parsed;
  }

  private parseFrequency(raw: unknown): IncomeFrequency {
    if (typeof raw !== 'string' || !VALID_INCOME_FREQUENCIES.has(raw)) {
      throw new BadRequestException(
        'Invalid frequency. Expected weekly, biweekly, monthly, or yearly.',
      );
    }
    return raw as IncomeFrequency;
  }

  private parseWeekendAdjustment(raw: unknown): PaydayWeekendAdjustment {
    if (typeof raw !== 'string' || !VALID_PAYDAY_WEEKEND_ADJUSTMENTS.has(raw)) {
      throw new BadRequestException(
        'Invalid weekend_adjustment. Expected none, previous_working_day, or next_working_day.',
      );
    }
    return raw as PaydayWeekendAdjustment;
  }

  private parseOptionalAccountId(raw: unknown): string | null {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'string') {
      throw new BadRequestException('account_id must be a string or null.');
    }
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private parseStrictIsoDate(raw: unknown, fieldName: string): string {
    if (typeof raw !== 'string' || !parseUtcDate(raw.trim())) {
      throw new BadRequestException(
        `${fieldName} must be a valid YYYY-MM-DD date string.`,
      );
    }
    return raw.trim();
  }

  async getAll(
    userId: string,
    includeHousehold = false,
  ): Promise<IncomeSourceResponse[]> {
    const rows = await this.incomeSourcesRepository.getAll(
      userId,
      includeHousehold,
    );
    return rows.map((row) => this.formatIncomeSource(row));
  }

  async getCycleWindow(
    userId: string,
    query: CyclePreviewQuery = {},
  ): Promise<CyclePreviewResponse> {
    const [profile, ownSources] = await Promise.all([
      this.userRepository.fetchUserProfile(userId),
      this.incomeSourcesRepository.getAll(userId, false),
    ]);

    let referenceDate = new Date();
    if (query.date !== undefined && query.date.trim() !== '') {
      const parsed = parseUtcDate(query.date.trim());
      if (!parsed) {
        throw new BadRequestException(
          'date query parameter must be a valid YYYY-MM-DD string.',
        );
      }
      referenceDate = parsed;
    }

    let cycleMode: ReportingCycleMode =
      profile?.reporting_cycle_mode === 'calendar' ? 'calendar' : 'payday';
    if (query.mode !== undefined && query.mode.trim() !== '') {
      const normalized = query.mode.trim().toLowerCase();
      if (!VALID_REPORTING_CYCLE_MODES.has(normalized)) {
        throw new BadRequestException(
          'mode must be either payday or calendar.',
        );
      }
      cycleMode = normalized as ReportingCycleMode;
    }

    const activePrimary =
      ownSources.find((src) => src.is_primary && src.is_active) ?? null;

    const paydayDay = activePrimary?.payday_day ?? profile?.payday_day ?? 1;
    const rawAdjustment =
      activePrimary?.weekend_adjustment ??
      profile?.payday_weekend_adjustment ??
      'none';
    const weekendAdjustment: PaydayWeekendAdjustment =
      VALID_PAYDAY_WEEKEND_ADJUSTMENTS.has(rawAdjustment)
        ? (rawAdjustment as PaydayWeekendAdjustment)
        : 'none';

    const window = calculateFinancialCycleWindow({
      now: referenceDate,
      paydayDay,
      weekendAdjustment,
      cycleMode,
      manualNextPaydayDate: activePrimary?.next_expected_date ?? null,
    });

    return {
      ...window,
      paydayDay,
      weekendAdjustment,
      primaryIncomeSource: activePrimary
        ? {
            id: activePrimary.id,
            name: activePrimary.name,
            expectedAmount: Number(activePrimary.expected_amount_minor) / 100,
            nextExpectedDate: activePrimary.next_expected_date,
          }
        : null,
    };
  }

  async create(
    body: IncomeSourcePayload,
    userId: string,
  ): Promise<IncomeSourceResponse> {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      throw new BadRequestException('name is required.');
    }

    const expectedAmountMinor = this.resolveExpectedAmountMinor(body);
    const frequency: IncomeFrequency =
      body.frequency !== undefined
        ? this.parseFrequency(body.frequency)
        : 'monthly';
    const paydayDay =
      body.payday_day !== undefined ? this.parsePaydayDay(body.payday_day) : 1;
    const weekendAdjustment: PaydayWeekendAdjustment =
      body.weekend_adjustment !== undefined
        ? this.parseWeekendAdjustment(body.weekend_adjustment)
        : 'none';

    const accountId = this.parseOptionalAccountId(body.account_id);
    if (accountId) {
      const acc =
        await this.incomeSourcesRepository.findAccessibleAccount(accountId);
      if (!acc) {
        throw new NotFoundException(
          'Linked account not found or inaccessible.',
        );
      }
    }

    const nextExpectedDate =
      body.next_expected_date !== undefined &&
      body.next_expected_date !== null &&
      body.next_expected_date !== ''
        ? this.parseStrictIsoDate(body.next_expected_date, 'next_expected_date')
        : computeNextExpectedIncomeDate({
            now: new Date(),
            frequency,
            paydayDay,
            weekendAdjustment,
          });

    const isPrimary = body.is_primary === true;
    const isHouseholdVisible = body.is_household_visible === true;
    const isActive = body.is_active !== false;

    if (isPrimary) {
      await this.incomeSourcesRepository.clearPrimaryForUser(userId);
    }

    const created = await this.incomeSourcesRepository.create({
      user_id: userId,
      account_id: accountId,
      name,
      expected_amount_minor: expectedAmountMinor,
      frequency,
      payday_day: paydayDay,
      weekend_adjustment: weekendAdjustment,
      next_expected_date: nextExpectedDate,
      is_primary: isPrimary,
      is_household_visible: isHouseholdVisible,
      is_active: isActive,
    });

    return this.formatIncomeSource(created);
  }

  async update(
    id: string,
    body: IncomeSourcePayload,
    userId: string,
  ): Promise<IncomeSourceResponse> {
    const sourceId = typeof id === 'string' ? id.trim() : '';
    if (!sourceId) {
      throw new BadRequestException('Income source id is required.');
    }

    const existing = await this.incomeSourcesRepository.findById(sourceId);
    if (!existing || existing.user_id !== userId) {
      throw new NotFoundException(
        'Income source not found or permission denied.',
      );
    }

    const updates: Partial<Omit<CreateIncomeSourceInsert, 'user_id'>> = {};

    if (body.name !== undefined) {
      const trimmed = typeof body.name === 'string' ? body.name.trim() : '';
      if (!trimmed) {
        throw new BadRequestException('name cannot be empty.');
      }
      updates.name = trimmed;
    }

    if (
      body.expected_amount !== undefined ||
      body.expected_amount_minor !== undefined
    ) {
      updates.expected_amount_minor = this.resolveExpectedAmountMinor(body);
    }

    if (body.frequency !== undefined) {
      updates.frequency = this.parseFrequency(body.frequency);
    }

    if (body.payday_day !== undefined) {
      updates.payday_day = this.parsePaydayDay(body.payday_day);
    }

    if (body.weekend_adjustment !== undefined) {
      updates.weekend_adjustment = this.parseWeekendAdjustment(
        body.weekend_adjustment,
      );
    }

    if (body.next_expected_date !== undefined) {
      updates.next_expected_date = this.parseStrictIsoDate(
        body.next_expected_date,
        'next_expected_date',
      );
    }

    if ('account_id' in body) {
      const accountId = this.parseOptionalAccountId(body.account_id);
      if (accountId) {
        const acc =
          await this.incomeSourcesRepository.findAccessibleAccount(accountId);
        if (!acc) {
          throw new NotFoundException(
            'Linked account not found or inaccessible.',
          );
        }
      }
      updates.account_id = accountId;
    }

    if (body.is_primary !== undefined) {
      updates.is_primary = body.is_primary === true;
    }

    if (body.is_household_visible !== undefined) {
      updates.is_household_visible = body.is_household_visible === true;
    }

    if (body.is_active !== undefined) {
      updates.is_active = body.is_active === true;
    }

    if (updates.is_primary === true) {
      await this.incomeSourcesRepository.clearPrimaryForUser(userId, sourceId);
    }

    const updated = await this.incomeSourcesRepository.update(
      sourceId,
      updates,
      userId,
    );

    return this.formatIncomeSource(updated);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const sourceId = typeof id === 'string' ? id.trim() : '';
    if (!sourceId) {
      throw new BadRequestException('Income source id is required.');
    }
    return this.incomeSourcesRepository.delete(sourceId, userId);
  }
}
