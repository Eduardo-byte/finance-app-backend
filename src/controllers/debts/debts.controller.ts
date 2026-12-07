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
  CreateDebtDto,
  DebtsListQueryDto,
  DebtsSummaryQueryDto,
  MarkDebtPaidDto,
  RecordDebtPaymentDto,
  SimulateBalanceTransferDto,
  UpdateDebtDto,
} from 'src/models/debts.dto';
import { DebtsService } from 'src/services/debts/debts.service';
import type {
  DebtDetailResponse,
  DebtResponse,
  RecordDebtPaymentResponse,
} from 'src/services/debts/debts.service';
import type { BalanceTransferSimulationResult } from 'src/utils/debts/balance-transfer-simulator.util';
import type { DebtPortfolioSummary } from 'src/utils/debts/debt-calculations.util';

export interface AuthenticatedDebtsRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('debts')
export class DebtsController {
  constructor(private readonly debtsService: DebtsService) {}

  @Get()
  async getAll(
    @Query() query: DebtsListQueryDto,
    @Req() req: AuthenticatedDebtsRequest,
  ): Promise<DebtResponse[]> {
    return this.debtsService.getAll(req.user.id, query ?? {});
  }

  @Get('summary')
  async getSummary(
    @Query() query: DebtsSummaryQueryDto,
    @Req() req: AuthenticatedDebtsRequest,
  ): Promise<DebtPortfolioSummary<DebtResponse>> {
    return this.debtsService.getSummary(req.user.id, query?.view);
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<DebtDetailResponse> {
    return this.debtsService.getById(id);
  }

  @Post()
  async create(
    @Body() body: CreateDebtDto,
    @Req() req: AuthenticatedDebtsRequest,
  ): Promise<DebtResponse> {
    return this.debtsService.create(body ?? {}, req.user.id);
  }

  @Post('simulate-balance-transfer')
  async simulateBalanceTransfer(
    @Body() body: SimulateBalanceTransferDto,
    @Req() req: AuthenticatedDebtsRequest,
  ): Promise<BalanceTransferSimulationResult> {
    return this.debtsService.simulateBalanceTransfer(body ?? {}, req.user.id);
  }

  @Put()
  async updateByQuery(
    @Query('id') id: string,
    @Body() body: UpdateDebtDto,
  ): Promise<DebtResponse> {
    const targetId = id || (typeof body?.id === 'string' ? body.id : '');
    return this.debtsService.update(targetId, body ?? {});
  }

  @Put(':id')
  async updateByParam(
    @Param('id') id: string,
    @Body() body: UpdateDebtDto,
  ): Promise<DebtResponse> {
    return this.debtsService.update(id, body ?? {});
  }

  @Delete()
  async deleteByQuery(
    @Query('id') id: string,
    @Req() req: AuthenticatedDebtsRequest,
  ): Promise<{ success: boolean }> {
    return this.debtsService.delete(id, req.user.id);
  }

  @Delete(':id')
  async deleteByParam(
    @Param('id') id: string,
    @Req() req: AuthenticatedDebtsRequest,
  ): Promise<{ success: boolean }> {
    return this.debtsService.delete(id, req.user.id);
  }

  @Post(':id/payments')
  async recordPayment(
    @Param('id') id: string,
    @Body() body: RecordDebtPaymentDto,
    @Req() req: AuthenticatedDebtsRequest,
  ): Promise<RecordDebtPaymentResponse> {
    return this.debtsService.recordPayment(id, body ?? {}, req.user.id);
  }

  @Post(':id/mark-paid')
  async markPaidOff(
    @Param('id') id: string,
    @Body() body: MarkDebtPaidDto,
    @Req() req: AuthenticatedDebtsRequest,
  ) {
    return this.debtsService.markPaidOff(id, body ?? {}, req.user.id);
  }
}
