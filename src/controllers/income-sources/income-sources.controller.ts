import {
  Body,
  Controller,
  Delete,
  Get,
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
  CreateIncomeSourceDto,
  CyclePreviewQueryDto,
  IncomeSourcesQueryDto,
  UpdateIncomeSourceDto,
} from 'src/models/income-sources.dto';
import { IncomeSourcesService } from 'src/services/income-sources/income-sources.service';
import type {
  CyclePreviewResponse,
  IncomeSourceResponse,
} from 'src/services/income-sources/income-sources.service';

export interface AuthenticatedIncomeSourcesRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('income-sources')
export class IncomeSourcesController {
  constructor(private readonly incomeSourcesService: IncomeSourcesService) {}

  @Get()
  async getAll(
    @Req() req: AuthenticatedIncomeSourcesRequest,
    @Query() query: IncomeSourcesQueryDto,
  ): Promise<IncomeSourceResponse[]> {
    const includePartnerVisible =
      (query?.includeHousehold || 'false').trim().toLowerCase() === 'true';
    return this.incomeSourcesService.getAll(req.user.id, includePartnerVisible);
  }

  @Get('cycle')
  async getCycleWindow(
    @Req() req: AuthenticatedIncomeSourcesRequest,
    @Query() query: CyclePreviewQueryDto,
  ): Promise<CyclePreviewResponse> {
    return this.incomeSourcesService.getCycleWindow(req.user.id, query ?? {});
  }

  @Post()
  async create(
    @Body() body: CreateIncomeSourceDto,
    @Req() req: AuthenticatedIncomeSourcesRequest,
  ): Promise<IncomeSourceResponse> {
    return this.incomeSourcesService.create(body ?? {}, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateIncomeSourceDto,
    @Req() req: AuthenticatedIncomeSourcesRequest,
  ): Promise<IncomeSourceResponse> {
    const targetId = id || (typeof body?.id === 'string' ? body.id : '');
    return this.incomeSourcesService.update(targetId, body ?? {}, req.user.id);
  }

  @Delete()
  async delete(
    @Query('id') id: string,
    @Req() req: AuthenticatedIncomeSourcesRequest,
  ): Promise<{ success: boolean }> {
    return this.incomeSourcesService.delete(id, req.user.id);
  }
}
