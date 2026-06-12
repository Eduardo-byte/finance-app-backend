import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { BudgetsService } from 'src/services/budgets.service';

@UseGuards(AuthGuard)
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) { }

  @Get()
  async getAll(@Req() req: any) {
    return this.budgetsService.getAll(req.user.id);
  }

  @Post()
  async create(@Body() body: any, @Req() req: any) {
    return this.budgetsService.create(body, req.user.id);
  }

  @Put()
  async update(@Body() body: any, @Req() req: any) {
    const { id, amount } = body;
    return this.budgetsService.update(id, amount, req.user.id);
  }

  @Delete()
  async delete(@Body() body: any, @Req() req: any) {
    const { id } = body;
    return this.budgetsService.delete(id, req.user.id);
  }
}
