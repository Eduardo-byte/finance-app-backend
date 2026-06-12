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
import { AuthGuard } from 'src/auth/auth.guard';
import { TransactionsService } from 'src/services/transactions.service';

@UseGuards(AuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) { }

  @Get()
  async getAll(@Query('month') month?: string, @Query('year') year?: string) {
    return this.transactionsService.getAll(month, year);
  }

  @Post()
  async create(@Body() body: any, @Req() req: any) {
    return this.transactionsService.create(body, req.user.id);
  }

  @Put()
  async update(@Query('id') id: string, @Body() body: any, @Req() req: any) {
    return this.transactionsService.update(id, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: any) {
    return this.transactionsService.delete(id, req.user.id);
  }
}
