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
import { SavingsService } from 'src/services/savings.service';
import type {
  ContributeSavingInput,
  SavingTransferActionResponse,
  WithdrawSavingInput,
} from 'src/services/savings.service';
import type { SavingsResilienceResult } from 'src/utils/savings-resilience.util';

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
    @Query('view') view: string | undefined,
    @Req() req: AuthenticatedRequest,
  ): Promise<SavingsResilienceResult> {
    return this.savingsService.getResilience(req.user.id, view);
  }

  @Get(':id/contributions')
  async getContributions(@Param('id') id: string) {
    return this.savingsService.getContributions(id);
  }

  @Post()
  async create(
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.savingsService.create(body ?? {}, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    const savingsId = id || (body?.id as string);
    return this.savingsService.update(savingsId, body ?? {}, req.user.id);
  }

  @Put(':id')
  async updateByParam(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.savingsService.update(id, body ?? {}, req.user.id);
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
    @Body() body: ContributeSavingInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<SavingTransferActionResponse> {
    return this.savingsService.contribute(id, body ?? {}, req.user.id);
  }

  @Post(':id/withdraw')
  async withdraw(
    @Param('id') id: string,
    @Body() body: WithdrawSavingInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<SavingTransferActionResponse> {
    return this.savingsService.withdraw(id, body ?? {}, req.user.id);
  }
}
