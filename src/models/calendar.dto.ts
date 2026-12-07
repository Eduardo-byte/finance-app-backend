import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import {
  VALID_PLANNED_EVENT_DIRECTIONS,
  VALID_PLANNED_EVENT_SCOPES,
  VALID_PLANNED_EVENT_STATUSES,
  VALID_PLANNED_EVENT_TYPES,
} from 'src/utils/calendar/calendar-materialization.util';
import { RESPONSIBILITY_TYPES } from './transactions.dto';

export const CALENDAR_VIEWS = ['personal', 'household'] as const;

export class CalendarEventsQueryDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsIn(CALENDAR_VIEWS, {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_STATUSES))
  status?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_TYPES))
  event_type?: string;

  @IsOptional()
  @IsString()
  include_materialized?: string;
}

export class CalendarProjectionQueryDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsIn(CALENDAR_VIEWS, {
    message: 'Invalid view. Expected personal or household.',
  })
  view?: string;
}

export class CreatePlannedEventDto {
  @IsOptional()
  @IsString()
  account_id?: string | null;

  @IsOptional()
  @IsString()
  category_id?: string | null;

  @IsOptional()
  @IsString()
  recurring_id?: string | null;

  @IsOptional()
  @IsString()
  income_source_id?: string | null;

  @IsOptional()
  @IsString()
  debt_id?: string | null;

  @IsString()
  @IsNotEmpty({ message: 'Event title is required.' })
  title!: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_TYPES))
  event_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_DIRECTIONS))
  direction?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amount_minor?: number;

  @IsString()
  @IsNotEmpty({ message: 'due_date is required.' })
  due_date!: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_STATUSES))
  status?: string;

  @IsOptional()
  @IsIn(RESPONSIBILITY_TYPES)
  responsibility_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_SCOPES))
  scope?: string;

  @IsOptional()
  @IsString()
  note?: string | null;
}

export class UpdatePlannedEventDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  account_id?: string | null;

  @IsOptional()
  @IsString()
  category_id?: string | null;

  @IsOptional()
  @IsString()
  recurring_id?: string | null;

  @IsOptional()
  @IsString()
  income_source_id?: string | null;

  @IsOptional()
  @IsString()
  debt_id?: string | null;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Event title cannot be empty.' })
  title?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_TYPES))
  event_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_DIRECTIONS))
  direction?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amount_minor?: number;

  @IsOptional()
  @IsString()
  due_date?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_STATUSES))
  status?: string;

  @IsOptional()
  @IsIn(RESPONSIBILITY_TYPES)
  responsibility_type?: string;

  @IsOptional()
  @IsIn(Array.from(VALID_PLANNED_EVENT_SCOPES))
  scope?: string;

  @IsOptional()
  @IsString()
  note?: string | null;
}

export class ReconcileCalendarEventDto {
  @IsOptional()
  @IsString()
  transaction_id?: string;

  @IsOptional()
  @IsBoolean()
  create_transaction?: boolean;

  @IsOptional()
  @IsString()
  account_id?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
