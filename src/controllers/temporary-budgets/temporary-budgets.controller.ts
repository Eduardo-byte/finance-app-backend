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
  CreateTemporaryBudgetDto,
  UpdateTemporaryBudgetDto,
} from 'src/models/temporary-budgets.dto';
import { TemporaryBudgetsService } from 'src/services/temporary-budgets/temporary-budgets.service';
import type {
  TemporaryBudgetAffordabilityResponse,
  TemporaryBudgetPlanResponse,
} from 'src/services/temporary-budgets/temporary-budgets.service';

export interface AuthenticatedTemporaryBudgetsRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('temporary-budgets')
export class TemporaryBudgetsController {
  constructor(
    private readonly temporaryBudgetsService: TemporaryBudgetsService,
  ) {}

  @Get()
  async getAll(): Promise<TemporaryBudgetPlanResponse[]> {
    return this.temporaryBudgetsService.getAll();
  }

  @Get(':id/affordability')
  async getAffordability(
    @Param('id') id: string,
    @Req() req: AuthenticatedTemporaryBudgetsRequest,
  ): Promise<TemporaryBudgetAffordabilityResponse> {
    return this.temporaryBudgetsService.getAffordability(id, req.user.id);
  }

  @Post()
  async create(
    @Body() body: CreateTemporaryBudgetDto,
    @Req() req: AuthenticatedTemporaryBudgetsRequest,
  ): Promise<TemporaryBudgetPlanResponse> {
    return this.temporaryBudgetsService.create(body ?? {}, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateTemporaryBudgetDto,
  ): Promise<TemporaryBudgetPlanResponse> {
    const targetId = id || (typeof body?.id === 'string' ? body.id : '');
    return this.temporaryBudgetsService.update(targetId, body ?? {});
  }

  @Delete()
  async delete(@Query('id') id: string): Promise<{ success: boolean }> {
    return this.temporaryBudgetsService.delete(id);
  }
}
