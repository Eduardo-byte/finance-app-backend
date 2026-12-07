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
import {
  CalendarEventsQueryDto,
  CalendarProjectionQueryDto,
  CreatePlannedEventDto,
  ReconcileCalendarEventDto,
  UpdatePlannedEventDto,
} from 'src/models/calendar.dto';
import { CalendarService } from 'src/services/calendar/calendar.service';
import type {
  CalendarEventResponse,
  ReconcileCalendarEventResponse,
} from 'src/services/calendar/calendar.service';
import type { CalendarProjectionResult } from 'src/utils/calendar/calendar-projection.util';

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
    @Query() query: CalendarEventsQueryDto,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<CalendarEventResponse[]> {
    return this.calendarService.getEvents(req.user.id, query ?? {});
  }

  @Get('projection')
  async getProjection(
    @Query() query: CalendarProjectionQueryDto,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<CalendarProjectionResult> {
    return this.calendarService.getProjection(req.user.id, query ?? {});
  }

  @Post('events')
  async createEvent(
    @Body() body: CreatePlannedEventDto,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<CalendarEventResponse> {
    return this.calendarService.createEvent(body ?? {}, req.user.id);
  }

  @Put('events')
  async updateEventByQuery(
    @Query('id') id: string,
    @Body() body: UpdatePlannedEventDto,
  ): Promise<CalendarEventResponse> {
    const targetId = id || (typeof body?.id === 'string' ? body.id : '');
    return this.calendarService.updateEvent(targetId, body ?? {});
  }

  @Put('events/:id')
  async updateEventByParam(
    @Param('id') id: string,
    @Body() body: UpdatePlannedEventDto,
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
    @Body() body: ReconcileCalendarEventDto,
    @Req() req: AuthenticatedCalendarRequest,
  ): Promise<ReconcileCalendarEventResponse> {
    return this.calendarService.reconcileEvent(id, body ?? {}, req.user.id);
  }
}
