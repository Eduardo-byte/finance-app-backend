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
import { Request } from 'express';
import { User } from '@supabase/supabase-js';
import { AuthGuard } from 'src/auth/auth.guard';
import { TransactionsService } from 'src/services/transactions.service';
import type { PayRecurringInput } from 'src/services/transactions.service';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {
    // Initialized
  }

  @Get()
  async getAll(@Query('month') month?: string, @Query('year') year?: string) {
    return this.transactionsService.getAll(month, year);
  }

  @Post()
  async create(
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.transactionsService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    const transactionId = id || (body?.id as string);
    return this.transactionsService.update(transactionId, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.transactionsService.delete(id, req.user.id);
  }

  @Get('recurring')
  async getRecurring(@Req() req: AuthenticatedRequest) {
    return this.transactionsService.getRecurring(req.user.id);
  }

  @Post('recurring')
  async createRecurring(
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.transactionsService.createRecurring(body, req.user.id);
  }

  @Put('recurring')
  async updateRecurring(
    @Query('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const recurringId = id || (body?.id as string);
    return this.transactionsService.updateRecurring(recurringId, body);
  }

  @Post('recurring/:id/pay')
  async payRecurring(
    @Param('id') id: string,
    @Body() body: PayRecurringInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.transactionsService.payRecurring(id, body || {}, req.user.id);
  }

  @Delete('recurring')
  async deleteRecurring(
    @Query('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.transactionsService.deleteRecurring(id, req.user.id);
  }
}
