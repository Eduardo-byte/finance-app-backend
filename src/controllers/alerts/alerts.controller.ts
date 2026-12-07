import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
  AlertPreferencesResponseDto,
  AlertsListResponseDto,
  AlertsQueryDto,
  FinancialAlertResponseDto,
  UpdateAlertPreferencesDto,
} from 'src/models/alerts.dto';
import { AlertsService } from 'src/services/alerts/alerts.service';

export interface AuthenticatedAlertsRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @Get('preferences')
  async getPreferences(
    @Req() req: AuthenticatedAlertsRequest,
  ): Promise<AlertPreferencesResponseDto> {
    return this.alertsService.getPreferences(req.user.id);
  }

  @Put('preferences')
  async updatePreferences(
    @Body() body: UpdateAlertPreferencesDto,
    @Req() req: AuthenticatedAlertsRequest,
  ): Promise<AlertPreferencesResponseDto> {
    return this.alertsService.updatePreferences(req.user.id, body ?? {});
  }

  @Get()
  async getAlerts(
    @Query() query: AlertsQueryDto,
    @Req() req: AuthenticatedAlertsRequest,
  ): Promise<AlertsListResponseDto> {
    return this.alertsService.getAlerts(req.user.id, query ?? {});
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  async dismissAlert(
    @Param('id') id: string,
    @Req() req: AuthenticatedAlertsRequest,
  ): Promise<FinancialAlertResponseDto> {
    return this.alertsService.dismissAlert(id, req.user.id);
  }
}
