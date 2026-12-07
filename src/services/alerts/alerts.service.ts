import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AlertsMapper } from 'src/mappers/alerts/alerts.mapper';
import {
  AlertPreferencesResponseDto,
  AlertsListResponseDto,
  AlertsQueryDto,
  FinancialAlertResponseDto,
  UpdateAlertPreferencesDto,
} from 'src/models/alerts.dto';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { AlertsRepository } from 'src/repositories/alerts/alerts.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { SavingsRepository } from 'src/repositories/savings/savings.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { CalendarService } from 'src/services/calendar/calendar.service';
import {
  AlertAccountInput,
  AlertRecurringInput,
  AlertSavingGoalInput,
  AlertsViewMode,
  evaluateCalmAlerts,
  VALID_ALERTS_VIEW_MODES,
} from 'src/utils/alerts/alerts-evaluator.util';
import { addUtcDays, formatUtcDate } from 'src/utils/common/payday-cycle.util';

const ALERT_EVENT_WINDOW_DAYS = 45;
const ALERT_PROJECTION_DAYS = 30;

function parseBooleanFlag(
  raw: string | boolean | undefined,
  defaultValue: boolean,
): boolean {
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  if (typeof raw === 'boolean') return raw;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  return defaultValue;
}

@Injectable()
export class AlertsService {
  constructor(
    private readonly alertsRepository: AlertsRepository,
    @Optional() private readonly calendarService?: CalendarService,
    @Optional() private readonly accountsRepository?: AccountsRepository,
    @Optional() private readonly debtsRepository?: DebtsRepository,
    @Optional() private readonly savingsRepository?: SavingsRepository,
    @Optional()
    private readonly transactionsRepository?: TransactionsRepository,
    @Optional()
    private readonly alertsMapper: AlertsMapper = new AlertsMapper(),
  ) {}

  async getPreferences(userId: string): Promise<AlertPreferencesResponseDto> {
    const existing = await this.alertsRepository.getPreferences(userId);
    return this.alertsMapper.toPreferencesResponse(userId, existing);
  }

  async updatePreferences(
    userId: string,
    dto: UpdateAlertPreferencesDto,
    now: Date = new Date(),
  ): Promise<AlertPreferencesResponseDto> {
    if (
      dto.upcoming_bill_notice_days !== undefined &&
      (!Number.isInteger(Number(dto.upcoming_bill_notice_days)) ||
        Number(dto.upcoming_bill_notice_days) < 0 ||
        Number(dto.upcoming_bill_notice_days) > 60)
    ) {
      throw new BadRequestException(
        'upcoming_bill_notice_days must be an integer between 0 and 60.',
      );
    }

    if (
      dto.low_balance_threshold_minor !== undefined &&
      (!Number.isInteger(Number(dto.low_balance_threshold_minor)) ||
        Number(dto.low_balance_threshold_minor) < 0)
    ) {
      throw new BadRequestException(
        'low_balance_threshold_minor must be a non-negative integer.',
      );
    }

    if (
      dto.low_balance_threshold !== undefined &&
      (!Number.isFinite(Number(dto.low_balance_threshold)) ||
        Number(dto.low_balance_threshold) < 0)
    ) {
      throw new BadRequestException(
        'low_balance_threshold must be a non-negative number.',
      );
    }

    if (dto.promo_expiry_notice_days !== undefined) {
      if (
        !Array.isArray(dto.promo_expiry_notice_days) ||
        dto.promo_expiry_notice_days.length === 0 ||
        dto.promo_expiry_notice_days.some(
          (d) =>
            !Number.isInteger(Number(d)) || Number(d) < 1 || Number(d) > 365,
        )
      ) {
        throw new BadRequestException(
          'promo_expiry_notice_days must contain integers between 1 and 365.',
        );
      }
    }

    const current = await this.getPreferences(userId);
    const payload = this.alertsMapper.toPreferencesPersistence(
      userId,
      current,
      dto,
      now.toISOString(),
    );
    const saved = await this.alertsRepository.upsertPreferences(payload);
    return this.alertsMapper.toPreferencesResponse(userId, saved);
  }

  async getAlerts(
    userId: string,
    query: AlertsQueryDto = {},
    now: Date = new Date(),
  ): Promise<AlertsListResponseDto> {
    const rawView = (query.view || 'personal').trim().toLowerCase();
    if (!VALID_ALERTS_VIEW_MODES.has(rawView)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    const viewMode = rawView as AlertsViewMode;
    const includeDismissed = parseBooleanFlag(query.include_dismissed, false);
    const shouldRefresh = parseBooleanFlag(query.refresh, true);

    const preferences = await this.getPreferences(userId);

    if (!shouldRefresh) {
      const stored = await this.alertsRepository.getAlerts(userId);
      return this.alertsMapper.toAlertsListResponse({
        view: viewMode,
        evaluatedAt: now.toISOString(),
        preferences,
        records: stored,
        includeDismissed,
      });
    }

    const todayDate = formatUtcDate(now);
    const eventEndDate = formatUtcDate(
      addUtcDays(now, ALERT_EVENT_WINDOW_DAYS),
    );
    const projectionEndDate = formatUtcDate(
      addUtcDays(now, ALERT_PROJECTION_DAYS),
    );
    const monthStartIso = `${todayDate.slice(0, 7)}-01T00:00:00.000Z`;
    const includeHousehold = viewMode === 'household';

    const [
      calendarEventsRaw,
      projectionRaw,
      accountsRaw,
      debtsRaw,
      recurringRaw,
      savingGoalsRaw,
      contributionsRaw,
    ] = await Promise.all([
      this.calendarService
        ? this.calendarService.getEvents(
            userId,
            {
              from: todayDate,
              to: eventEndDate,
              view: viewMode,
              include_materialized: true,
            },
            now,
          )
        : Promise.resolve([]),
      this.calendarService
        ? this.calendarService.getProjection(
            userId,
            {
              from: todayDate,
              to: projectionEndDate,
              view: viewMode,
            },
            now,
          )
        : Promise.resolve(null),
      this.accountsRepository
        ? this.accountsRepository.fetchAccountsWithBalances()
        : Promise.resolve([]),
      this.debtsRepository
        ? this.debtsRepository.getAll(userId, includeHousehold, 'active')
        : Promise.resolve([]),
      this.transactionsRepository
        ? this.transactionsRepository.fetchActiveRecurring()
        : Promise.resolve([]),
      this.savingsRepository
        ? this.savingsRepository.getAll()
        : Promise.resolve([]),
      this.savingsRepository
        ? this.savingsRepository.getContributionsSince(monthStartIso)
        : Promise.resolve([]),
    ]);

    const accounts = (accountsRaw as AlertAccountInput[]).filter((acc) =>
      includeHousehold ? true : acc.user_id === userId || acc.is_joint === true,
    );
    const recurringBills = (recurringRaw as AlertRecurringInput[]).filter(
      (bill) => (includeHousehold ? true : bill.user_id === userId),
    );
    const savingGoals = (savingGoalsRaw as AlertSavingGoalInput[]).filter(
      (goal) =>
        includeHousehold
          ? true
          : goal.user_id === userId || goal.is_shared === true,
    );

    const evaluatedDrafts = evaluateCalmAlerts({
      todayDate,
      viewMode,
      preferences,
      calendarEvents: calendarEventsRaw,
      projection: projectionRaw,
      accounts,
      debts: debtsRaw,
      recurringBills,
      savingGoals,
      currentMonthContributions: contributionsRaw,
    });

    const syncedRows = await this.alertsRepository.syncEvaluatedAlerts(
      userId,
      evaluatedDrafts,
    );

    return this.alertsMapper.toAlertsListResponse({
      view: viewMode,
      evaluatedAt: now.toISOString(),
      preferences,
      records: syncedRows,
      includeDismissed,
    });
  }

  async dismissAlert(
    alertId: string,
    userId: string,
  ): Promise<FinancialAlertResponseDto> {
    if (!alertId || !alertId.trim()) {
      throw new BadRequestException('Alert id is required.');
    }

    const updated = await this.alertsRepository.dismissAlert(
      alertId.trim(),
      userId,
    );
    if (!updated) {
      throw new NotFoundException('Alert not found or permission denied.');
    }

    return this.alertsMapper.toAlertResponse(updated);
  }
}
