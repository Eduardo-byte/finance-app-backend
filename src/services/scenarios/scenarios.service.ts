import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ScenariosMapper } from 'src/mappers/scenarios/scenarios.mapper';
import {
  CalendarRepository,
  PlannedEventRecord,
} from 'src/repositories/calendar/calendar.repository';
import {
  DebtRecord,
  DebtsRepository,
} from 'src/repositories/debts/debts.repository';
import {
  FinancialScenarioRecord,
  ScenariosRepository,
} from 'src/repositories/scenarios/scenarios.repository';
import { ForecastService } from 'src/services/forecast/forecast.service';
import {
  DEFAULT_FORECAST_MONTHS,
  ForecastAssumptionMode,
  ForecastViewMode,
  VALID_FORECAST_ASSUMPTION_MODES,
  VALID_FORECAST_VIEW_MODES,
} from 'src/utils/forecast/forecast.util';
import {
  FinancialScenarioType,
  ScenarioOwnerScope,
  ScenarioParameters,
  ScenarioSimulationResult,
  simulateWhatIfScenario,
  VALID_SCENARIO_OWNER_SCOPES,
  VALID_SCENARIO_TYPES,
} from 'src/utils/forecast/scenario-simulator.util';

export interface ScenarioWritePayload {
  name?: string;
  scenario_type?: string;
  assumptions_mode?: string;
  parameters_json?: ScenarioParameters;
  parameters?: ScenarioParameters;
  owner_scope?: string;
}

export interface SimulateScenarioPayload {
  scenario_id?: string;
  name?: string;
  scenario_type?: string;
  parameters_json?: ScenarioParameters;
  parameters?: ScenarioParameters;
  view?: string;
  mode?: string;
  months?: number;
  start_date?: string;
  include_daily?: boolean;
}

export interface ConvertScenarioPayload {
  confirm?: boolean;
  start_date?: string;
  months?: number;
  account_id?: string | null;
}

export interface ConvertScenarioResult {
  scenario: FinancialScenarioRecord;
  createdPlannedEvents: PlannedEventRecord[];
  createdDebts: DebtRecord[];
  convertedAt: string;
}

@Injectable()
export class ScenariosService {
  constructor(
    private readonly scenariosRepository: ScenariosRepository,
    private readonly forecastService: ForecastService,
    @Optional() private readonly calendarRepository?: CalendarRepository,
    @Optional() private readonly debtsRepository?: DebtsRepository,
    @Optional()
    private readonly scenariosMapper: ScenariosMapper = new ScenariosMapper(),
  ) {}

  private validateScenarioType(raw: unknown): FinancialScenarioType {
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!VALID_SCENARIO_TYPES.has(normalized)) {
      throw new BadRequestException(
        'Invalid scenario_type. Must be one of the 13 supported templates or composite.',
      );
    }
    return normalized as FinancialScenarioType;
  }

  private validateAssumptionsMode(
    raw: unknown,
    fallback: ForecastAssumptionMode = 'expected',
  ): ForecastAssumptionMode {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!VALID_FORECAST_ASSUMPTION_MODES.has(normalized)) {
      throw new BadRequestException(
        'Invalid assumptions_mode. Expected optimistic, expected, or conservative.',
      );
    }
    return normalized as ForecastAssumptionMode;
  }

  private validateOwnerScope(
    raw: unknown,
    fallback: ScenarioOwnerScope = 'personal',
  ): ScenarioOwnerScope {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!VALID_SCENARIO_OWNER_SCOPES.has(normalized)) {
      throw new BadRequestException(
        'Invalid owner_scope. Expected personal or household.',
      );
    }
    return normalized as ScenarioOwnerScope;
  }

  private validateParameters(
    raw: unknown,
    scenarioType: FinancialScenarioType,
  ): ScenarioParameters {
    if (raw === undefined || raw === null) return {};
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      throw new BadRequestException('parameters_json must be a JSON object.');
    }

    const params = raw as ScenarioParameters;
    if (scenarioType === 'composite' && params.steps !== undefined) {
      if (!Array.isArray(params.steps)) {
        throw new BadRequestException(
          'composite scenario steps must be an array.',
        );
      }
      for (const step of params.steps) {
        const stepType =
          typeof step?.scenario_type === 'string'
            ? step.scenario_type.trim().toLowerCase()
            : '';
        if (!VALID_SCENARIO_TYPES.has(stepType) || stepType === 'composite') {
          throw new BadRequestException(
            'Each composite step must use a valid non-composite scenario_type.',
          );
        }
      }
    }

    return params;
  }

  async getAll(
    userId: string,
    view?: string,
  ): Promise<FinancialScenarioRecord[]> {
    const rawView = (view || 'personal').trim().toLowerCase();
    if (!VALID_FORECAST_VIEW_MODES.has(rawView)) {
      throw new BadRequestException(
        'Invalid view. Expected personal or household.',
      );
    }
    const rows = await this.scenariosRepository.getAll(
      userId,
      rawView === 'household',
    );
    return this.scenariosMapper.toListResponse(rows);
  }

  async getById(id: string): Promise<FinancialScenarioRecord> {
    if (!id?.trim()) {
      throw new BadRequestException('Scenario id is required.');
    }
    const found = await this.scenariosRepository.findById(id.trim());
    if (!found) {
      throw new NotFoundException(
        'Financial scenario not found or permission denied.',
      );
    }
    return this.scenariosMapper.toResponse(found);
  }

  async create(
    payload: ScenarioWritePayload,
    userId: string,
  ): Promise<FinancialScenarioRecord> {
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!name) {
      throw new BadRequestException('Scenario name is required.');
    }

    const scenarioType = this.validateScenarioType(payload.scenario_type);
    const assumptionsMode = this.validateAssumptionsMode(
      payload.assumptions_mode,
      'expected',
    );
    const ownerScope = this.validateOwnerScope(payload.owner_scope, 'personal');
    const parametersJson = this.validateParameters(
      payload.parameters_json ?? payload.parameters ?? {},
      scenarioType,
    );

    return this.scenariosRepository.create({
      user_id: userId,
      name,
      scenario_type: scenarioType,
      assumptions_mode: assumptionsMode,
      parameters_json: parametersJson,
      owner_scope: ownerScope,
    });
  }

  async update(
    id: string,
    payload: ScenarioWritePayload,
  ): Promise<FinancialScenarioRecord> {
    const existing = await this.getById(id);

    const patch: Partial<{
      name: string;
      scenario_type: FinancialScenarioType;
      assumptions_mode: ForecastAssumptionMode;
      parameters_json: ScenarioParameters;
      owner_scope: ScenarioOwnerScope;
    }> = {};

    if (payload.name !== undefined) {
      const trimmed =
        typeof payload.name === 'string' ? payload.name.trim() : '';
      if (!trimmed) {
        throw new BadRequestException('Scenario name cannot be empty.');
      }
      patch.name = trimmed;
    }

    const effectiveType =
      payload.scenario_type !== undefined
        ? this.validateScenarioType(payload.scenario_type)
        : existing.scenario_type;
    if (payload.scenario_type !== undefined) {
      patch.scenario_type = effectiveType;
    }

    if (payload.assumptions_mode !== undefined) {
      patch.assumptions_mode = this.validateAssumptionsMode(
        payload.assumptions_mode,
      );
    }

    if (payload.owner_scope !== undefined) {
      patch.owner_scope = this.validateOwnerScope(payload.owner_scope);
    }

    if (
      payload.parameters_json !== undefined ||
      payload.parameters !== undefined
    ) {
      patch.parameters_json = this.validateParameters(
        payload.parameters_json ?? payload.parameters,
        effectiveType,
      );
    }

    if (Object.keys(patch).length === 0) {
      return existing;
    }

    return this.scenariosRepository.update(existing.id, patch);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    if (!id?.trim()) {
      throw new BadRequestException('Scenario id is required.');
    }
    return this.scenariosRepository.delete(id.trim(), userId);
  }

  /**
   * Runs a completely isolated side-by-side 24-month What-If comparison without
   * mutating any real database records (Rule F11).
   */
  async simulate(
    userId: string,
    payload: SimulateScenarioPayload,
    now: Date = new Date(),
  ): Promise<ScenarioSimulationResult> {
    let scenarioId: string | null = null;
    let scenarioName: string;
    let scenarioType: FinancialScenarioType;
    let parameters: ScenarioParameters;
    let defaultView: ForecastViewMode = 'personal';
    let defaultMode: ForecastAssumptionMode = 'expected';

    if (payload.scenario_id) {
      const saved = await this.getById(payload.scenario_id);
      scenarioId = saved.id;
      scenarioName = payload.name?.trim() || saved.name;
      scenarioType =
        payload.scenario_type !== undefined
          ? this.validateScenarioType(payload.scenario_type)
          : saved.scenario_type;
      parameters =
        payload.parameters_json !== undefined ||
        payload.parameters !== undefined
          ? this.validateParameters(
              payload.parameters_json ?? payload.parameters,
              scenarioType,
            )
          : saved.parameters_json || {};
      defaultView = saved.owner_scope;
      defaultMode = saved.assumptions_mode;
    } else {
      scenarioType = this.validateScenarioType(payload.scenario_type);
      scenarioName =
        typeof payload.name === 'string' && payload.name.trim().length > 0
          ? payload.name.trim()
          : `What-If: ${scenarioType.replace(/_/g, ' ')}`;
      parameters = this.validateParameters(
        payload.parameters_json ?? payload.parameters ?? {},
        scenarioType,
      );
    }

    const view = payload.view
      ? (payload.view.trim().toLowerCase() as ForecastViewMode)
      : defaultView;
    const mode = payload.mode
      ? this.validateAssumptionsMode(payload.mode)
      : defaultMode;

    const baselineInput = await this.forecastService.buildForecastInput(
      userId,
      {
        months: payload.months ?? DEFAULT_FORECAST_MONTHS,
        view,
        mode,
        start_date: payload.start_date,
        include_daily: payload.include_daily ?? false,
      },
      now,
    );

    return simulateWhatIfScenario({
      scenarioId,
      scenarioName,
      scenarioType,
      parameters,
      baselineInput,
    });
  }

  /**
   * Explicitly converts a saved What-If scenario into real planned events and/or
   * debts ONLY when `{ confirm: true }` is passed (Rule F11).
   * Enforces 409 idempotency and compensating rollback if any downstream write fails.
   */
  async convert(
    id: string,
    userId: string,
    payload: ConvertScenarioPayload = {},
    now: Date = new Date(),
  ): Promise<ConvertScenarioResult> {
    if (payload?.confirm !== true) {
      throw new BadRequestException(
        'Explicit confirmation ({ confirm: true }) is required before converting a What-If scenario into real planned events or debts.',
      );
    }

    const saved = await this.getById(id);
    if (saved.converted_at) {
      throw new ConflictException(
        'This financial scenario has already been converted.',
      );
    }

    const simulation = await this.simulate(
      userId,
      {
        scenario_id: saved.id,
        months: payload.months ?? DEFAULT_FORECAST_MONTHS,
        start_date: payload.start_date,
      },
      now,
    );

    const actions = simulation.convertibleActionsPreview;
    const createdPlannedEvents: PlannedEventRecord[] = [];
    const createdDebts: DebtRecord[] = [];
    const eventScope =
      saved.owner_scope === 'household' ? 'household' : 'shared';

    try {
      for (const action of actions) {
        if (action.kind === 'planned_event') {
          if (!this.calendarRepository) {
            throw new BadRequestException(
              'Calendar repository is unavailable for scenario conversion.',
            );
          }
          const created = await this.calendarRepository.create({
            user_id: userId,
            account_id: payload.account_id ?? null,
            category_id: null,
            recurring_id: null,
            income_source_id: null,
            debt_id: null,
            title: action.title,
            event_type: action.event_type,
            direction: action.direction,
            amount_minor: action.amount_minor,
            due_date: action.due_date,
            status: 'planned',
            responsibility_type:
              saved.owner_scope === 'household'
                ? 'agreed_responsibility'
                : 'personal',
            scope: eventScope,
            note: action.note,
          });
          createdPlannedEvents.push(created);
        } else if (action.kind === 'debt') {
          if (!this.debtsRepository) {
            throw new BadRequestException(
              'Debts repository is unavailable for scenario conversion.',
            );
          }
          const created = await this.debtsRepository.create({
            user_id: userId,
            linked_account_id: payload.account_id ?? null,
            creditor: action.creditor,
            debt_type: action.debt_type,
            repayment_structure: action.repayment_structure,
            owner_scope: saved.owner_scope,
            original_amount_minor: action.original_amount_minor,
            outstanding_balance_minor: action.outstanding_balance_minor,
            credit_limit_minor: null,
            apr_bps: action.apr_bps,
            promo_apr_bps: action.promo_apr_bps,
            promo_expiry_date: action.promo_expiry_date,
            min_monthly_payment_minor: action.min_monthly_payment_minor,
            agreed_monthly_payment_minor: action.agreed_monthly_payment_minor,
            payment_day: action.payment_day,
            expected_completion_date: action.expected_completion_date,
            early_settlement_minor: null,
            transfer_fee_bps: 0,
            status: 'active',
            notes: action.notes,
          });
          createdDebts.push(created);
        }
      }

      const convertedAt = now.toISOString();
      const updatedScenario = await this.scenariosRepository.markConverted(
        saved.id,
        convertedAt,
      );

      return this.scenariosMapper.toConvertResult({
        scenario: updatedScenario,
        createdPlannedEvents,
        createdDebts,
        convertedAt,
      });
    } catch (err) {
      // Compensating rollback for any records created before the failure
      for (const evt of createdPlannedEvents) {
        await this.calendarRepository
          ?.delete(evt.id, userId)
          .catch(() => undefined);
      }
      for (const debt of createdDebts) {
        await this.debtsRepository
          ?.delete(debt.id, userId)
          .catch(() => undefined);
      }
      throw err;
    }
  }
}
