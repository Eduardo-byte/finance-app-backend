import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import { CalendarService } from 'src/services/calendar.service';
import type {
  CalendarEventResponse,
  CalendarEventsQuery,
  CalendarProjectionQuery,
  PlannedEventPayload,
  ReconcileCalendarEventInput,
  ReconcileCalendarEventResponse,
} from 'src/services/calendar.service';
import type { CalendarProjectionResult } from 'src/utils/calendar-projection.util';

export interface AuthenticatedCalendarRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('events')
  async getEvents(
    @Query() query: CalendarEventsQuery,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<CalendarEventResponse[]> {
    return this.calendarService.getEvents(req.user.id, query);
  }

  @Get('projection')
  async getProjection(
    @Query() query: CalendarProjectionQuery,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<CalendarProjectionResult> {
    return this.calendarService.getProjection(req.user.id, query);
  }

  @Post('events')
  async createEvent(
    @Body() body: PlannedEventPayload,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<CalendarEventResponse> {
    return this.calendarService.createEvent(body ?? {}, req.user.id);
  }

  @Put('events')
  async updateEventByQuery(
    @Query('id') id: string,
    @Body() body: PlannedEventPayload,
  ): Promise<CalendarEventResponse> {
    const targetId = id || (typeof body?.id === 'string' ? body.id : '');
    return this.calendarService.updateEvent(targetId, body ?? {});
  }

  @Put('events/:id')
  async updateEventByParam(
    @Param('id') id: string,
    @Body() body: PlannedEventPayload,
  ): Promise<CalendarEventResponse> {
    return this.calendarService.updateEvent(id, body ?? {});
  }

  @Delete('events')
  async deleteEventByQuery(
    @Query('id') id: string,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<{ success: boolean }> {
    return this.calendarService.deleteEvent(id, req.user.id);
  }

  @Delete('events/:id')
  async deleteEventByParam(
    @Param('id') id: string,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<{ success: boolean }> {
    return this.calendarService.deleteEvent(id, req.user.id);
  }

  @Post('events/:id/reconcile')
  async reconcileEvent(
    @Param('id') id: string,
    @Body() body: ReconcileCalendarEventInput,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<ReconcileCalendarEventResponse> {
    return this.calendarService.reconcileEvent(id, body ?? {}, req.user.id);
  }
}
