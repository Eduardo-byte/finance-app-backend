import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import {
  ContributeSavingDto,
  CreateSavingGoalDto,
  SavingsResilienceQueryDto,
  UpdateSavingGoalDto,
  WithdrawSavingDto,
} from 'src/models/savings.dto';
import { SavingsService } from 'src/services/savings/savings.service';
import type { SavingTransferActionResponse } from 'src/services/savings/savings.service';
import type { SavingsResilienceResult } from 'src/utils/savings/savings-resilience.util';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('savings')
export class SavingsController {
  constructor(private readonly savingsService: SavingsService) {}

  @Get()
  async getAll() {
    return this.savingsService.getAll();
  }

  @Get('resilience')
  async getResilience(
    @Query() query: SavingsResilienceQueryDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<SavingsResilienceResult> {
    return this.savingsService.getResilience(req.user.id, query?.view);
  }

  @Get(':id/contributions')
  async getContributions(@Param('id') id: string) {
    return this.savingsService.getContributions(id);
  }

  @Post()
  async create(
    @Body() body: CreateSavingGoalDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.savingsService.create(
      (body ?? {}) as unknown as Record<string, unknown>,
      req.user.id,
    );
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateSavingGoalDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const savingsId = id || (body?.id as string);
    return this.savingsService.update(
      savingsId,
      (body ?? {}) as unknown as Record<string, unknown>,
      req.user.id,
    );
  }

  @Put(':id')
  async updateByParam(
    @Param('id') id: string,
    @Body() body: UpdateSavingGoalDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.savingsService.update(
      id,
      (body ?? {}) as unknown as Record<string, unknown>,
      req.user.id,
    );
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.savingsService.delete(id, req.user.id);
  }

  @Delete(':id')
  async deleteByParam(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.savingsService.delete(id, req.user.id);
  }

  @Post(':id/contribute')
  async contribute(
    @Param('id') id: string,
    @Body() body: ContributeSavingDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<SavingTransferActionResponse> {
    return this.savingsService.contribute(id, body ?? {}, req.user.id);
  }

  @Post(':id/withdraw')
  async withdraw(
    @Param('id') id: string,
    @Body() body: WithdrawSavingDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<SavingTransferActionResponse> {
    return this.savingsService.withdraw(id, body ?? {}, req.user.id);
  }
}
