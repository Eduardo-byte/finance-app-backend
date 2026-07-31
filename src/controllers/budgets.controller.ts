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
  async getAll(@Req() req: AuthenticatedRequest) {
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
