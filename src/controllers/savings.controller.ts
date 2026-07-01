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
import { User } from '@supabase/supabase-js';
import { AuthGuard } from 'src/auth/auth.guard';
import { SavingsService } from 'src/services/savings.service';
import { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('savings')
export class SavingsController {
  constructor(private readonly savingsService: SavingsService) {}

  @Get()
  async getAll() {
    return this.savingsService.getAll();
  }

  @Post()
  async create(
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.savingsService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    const savingsId = id || (body?.id as string);
    return this.savingsService.update(savingsId, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.savingsService.delete(id, req.user.id);
  }
}
