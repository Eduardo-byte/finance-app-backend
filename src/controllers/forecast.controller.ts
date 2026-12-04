import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import { ForecastService } from 'src/services/forecast.service';
import type { ForecastQuery } from 'src/services/forecast.service';
import type { ForecastResult } from 'src/utils/forecast.util';

export interface AuthenticatedForecastRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('forecast')
export class ForecastController {
  constructor(private readonly forecastService: ForecastService) {}

  @Get()
  async getForecast(
    @Query() query: ForecastQuery,
    @Req() req: AuthenticatedForecastRequest,
  ): Promise<ForecastResult> {
    return this.forecastService.getForecast(req.user.id, query);
  }
}
