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
import {
  BudgetsQueryDto,
  CreateBudgetDto,
  DeleteBudgetDto,
  UpdateBudgetDto,
} from 'src/models/budgets.dto';
import { BudgetsService } from 'src/services/budgets/budgets.service';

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
    @Query() query: BudgetsQueryDto,
  ) {
    if (query?.month || query?.year) {
      return this.budgetsService.getAll(req.user.id, {
        month: query.month ? parseInt(query.month, 10) : undefined,
        year: query.year ? parseInt(query.year, 10) : undefined,
      });
    }
    return this.budgetsService.getAll(req.user.id);
  }

  @Post()
  async create(
    @Body() body: CreateBudgetDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.budgetsService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') idParam: string | undefined,
    @Body() body: UpdateBudgetDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const id = idParam || body?.id || '';
    if (body.is_shared !== undefined || body.expense_kind !== undefined) {
      return this.budgetsService.update(id, body, req.user.id);
    }
    const amount = body.amount as number;
    return this.budgetsService.update(id, amount, req.user.id);
  }

  @Delete()
  async delete(
    @Query('id') idParam: string | undefined,
    @Body() body: DeleteBudgetDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const id = idParam || body?.id || '';
    return this.budgetsService.delete(id, req.user.id);
  }
}
