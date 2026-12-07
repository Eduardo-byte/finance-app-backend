import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  MAX_FORECAST_MONTHS,
  MIN_FORECAST_MONTHS,
  VALID_FORECAST_ASSUMPTION_MODES,
  VALID_FORECAST_VIEW_MODES,
} from 'src/utils/forecast/forecast.util';
import {
  VALID_SCENARIO_OWNER_SCOPES,
  VALID_SCENARIO_TYPES,
} from 'src/utils/forecast/scenario-simulator.util';
import type { ScenarioParameters } from 'src/utils/forecast/scenario-simulator.util';

export class ScenariosListQueryDto {
  @IsOptional()
  @IsIn(Array.from(VALID_FORECAST_VIEW_MODES), {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;
}

export class CreateScenarioDto {
  @IsString()
  @IsNotEmpty({ message: 'Scenario name is required.' })
  name!: string;

  @IsIn(Array.from(VALID_SCENARIO_TYPES), {
    message:
      'Invalid scenario_type. Must be one of the 13 supported templates or composite.',
  })
  scenario_type!: string;

  @IsOptional()
  @IsIn(Array.from(VALID_FORECAST_ASSUMPTION_MODES), {
    message:
      'Invalid assumptions_mode. Expected optimistic, expected, or conservative.',
  })
  assumptions_mode?: string;

  @IsOptional()
  @IsObject()
  parameters_json?: ScenarioParameters;

  @IsOptional()
  @IsObject()
  parameters?: ScenarioParameters;

  @IsOptional()
  @IsIn(Array.from(VALID_SCENARIO_OWNER_SCOPES), {
    message: 'Invalid owner_scope. Expected personal or household.',
  })
  owner_scope?: string;
}

export class UpdateScenarioDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Scenario name cannot be empty.' })
  name?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_SCENARIO_TYPES), {
    message:
      'Invalid scenario_type. Must be one of the 13 supported templates or composite.',
  })
  scenario_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_FORECAST_ASSUMPTION_MODES), {
    message:
      'Invalid assumptions_mode. Expected optimistic, expected, or conservative.',
  })
  assumptions_mode?: string;

  @IsOptional()
  @IsObject()
  parameters_json?: ScenarioParameters;

  @IsOptional()
  @IsObject()
  parameters?: ScenarioParameters;

  @IsOptional()
  @IsIn(Array.from(VALID_SCENARIO_OWNER_SCOPES), {
    message: 'Invalid owner_scope. Expected personal or household.',
  })
  owner_scope?: string;
}

export class SimulateScenarioDto {
  @IsOptional()
  @IsString()
  scenario_id?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_SCENARIO_TYPES), {
    message:
      'Invalid scenario_type. Must be one of the 13 supported templates or composite.',
  })
  scenario_type?: string;

  @IsOptional()
  @IsObject()
  parameters_json?: ScenarioParameters;

  @IsOptional()
  @IsObject()
  parameters?: ScenarioParameters;

  @IsOptional()
  @IsIn(Array.from(VALID_FORECAST_VIEW_MODES), {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_FORECAST_ASSUMPTION_MODES), {
    message: 'Invalid mode. Expected optimistic, expected, or conservative.',
  })
  mode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_FORECAST_MONTHS)
  @Max(MAX_FORECAST_MONTHS)
  months?: number;

  @IsOptional()
  @IsString()
  start_date?: string;

  @IsOptional()
  @IsBoolean()
  include_daily?: boolean;
}

export class ConvertScenarioDto {
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsOptional()
  @IsString()
  start_date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_FORECAST_MONTHS)
  @Max(MAX_FORECAST_MONTHS)
  months?: number;

  @IsOptional()
  @IsString()
  account_id?: string | null;
}
