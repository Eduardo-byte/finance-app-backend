import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { User } from '@supabase/supabase-js';
import { AuthGuard } from 'src/auth/auth.guard';
import { BudgetsService } from 'src/services/budgets.service';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {
    // Initialized
  }

  @Get()
  async getAll(
    @Req() req: AuthenticatedRequest,
    @Query('month') month?: string,
    @Query('year') year?: string,
  ) {
    if (month || year) {
      return this.budgetsService.getAll(req.user.id, {
        month: month ? parseInt(month, 10) : undefined,
        year: year ? parseInt(year, 10) : undefined,
      });
    }
    return this.budgetsService.getAll(req.user.id);
  }

  @Post()
  async create(
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.budgetsService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') idParam: string | undefined,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    const id = idParam || (body?.id as string);
    if (body.is_shared !== undefined || body.expense_kind !== undefined) {
      const patch: Record<string, unknown> = {};
      if (body.amount !== undefined) patch.amount = body.amount;
      if (body.is_shared !== undefined) patch.is_shared = body.is_shared;
      if (body.expense_kind !== undefined)
        patch.expense_kind = body.expense_kind;
      return this.budgetsService.update(id, patch, req.user.id);
    }
    const amount = body.amount as number;
    return this.budgetsService.update(id, amount, req.user.id);
  }

  @Delete()
  async delete(
    @Query('id') idParam: string | undefined,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    const id = idParam || (body?.id as string);
    return this.budgetsService.delete(id, req.user.id);
  }
}
