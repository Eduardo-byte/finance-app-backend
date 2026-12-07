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
import {
  CreateRecurringDto,
  CreateTransactionDto,
  PayRecurringDto,
  TransactionsQueryDto,
  UpdateRecurringDto,
  UpdateTransactionDto,
} from 'src/models/transactions.dto';
import { TransactionsService } from 'src/services/transactions/transactions.service';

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
  async getAll(@Query() query: TransactionsQueryDto) {
    return this.transactionsService.getAll(query?.month, query?.year);
  }

  @Post()
  async create(
    @Body() body: CreateTransactionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.transactionsService.create(
      body as unknown as Record<string, unknown>,
      req.user.id,
    );
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateTransactionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const transactionId = id || (body?.id as string);
    return this.transactionsService.update(
      transactionId,
      body as unknown as Record<string, unknown>,
      req.user.id,
    );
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
    @Body() body: CreateRecurringDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.transactionsService.createRecurring(
      body as unknown as Record<string, unknown>,
      req.user.id,
    );
  }

  @Put('recurring')
  async updateRecurring(
    @Query('id') id: string,
    @Body() body: UpdateRecurringDto,
  ) {
    const recurringId = id || (body?.id as string);
    return this.transactionsService.updateRecurring(
      recurringId,
      body as unknown as Record<string, unknown>,
    );
  }

  @Post('recurring/:id/pay')
  async payRecurring(
    @Param('id') id: string,
    @Body() body: PayRecurringDto,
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
