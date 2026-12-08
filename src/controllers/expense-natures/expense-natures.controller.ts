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
  CreateExpenseNatureDto,
  UpdateExpenseNatureDto,
} from 'src/models/expense-natures.dto';
import { ExpenseNaturesService } from 'src/services/expense-natures/expense-natures.service';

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
    @Body() body: CreateExpenseNatureDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.expenseNaturesService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateExpenseNatureDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const expenseNatureId = id || (body?.id as string);
    return this.expenseNaturesService.update(
      expenseNatureId,
      body,
      req.user.id,
    );
  }

  @Put(':id')
  async updateByParam(
    @Param('id') id: string,
    @Body() body: UpdateExpenseNatureDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.expenseNaturesService.update(id, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.expenseNaturesService.delete(id, req.user.id);
  }

  @Delete(':id')
  async deleteByParam(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.expenseNaturesService.delete(id, req.user.id);
  }
}
