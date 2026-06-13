import { Controller, Get, Post, Body, UseGuards, Req } from '@nestjs/common';
import { Request } from 'express';
import { User } from '@supabase/supabase-js';
import { AuthGuard } from 'src/auth/auth.guard';
import { ExpenseNaturesService } from 'src/services/expense-natures.service';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('expense-natures')
export class ExpenseNaturesController {
  constructor(private readonly expenseNaturesService: ExpenseNaturesService) {
    // Initialized
  }

  @Get()
  async getAll() {
    return this.expenseNaturesService.getAll();
  }

  @Post()
  async create(
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.expenseNaturesService.create(body, req.user.id);
  }
}
