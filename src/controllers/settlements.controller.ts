import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import { SettlementsService } from 'src/services/settlements.service';
import type {
  CreateSettlementInput,
  SettlementResponse,
} from 'src/services/settlements.service';

export interface AuthenticatedSettlementsRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('settlements')
export class SettlementsController {
  constructor(private readonly settlementsService: SettlementsService) {}

  @Get()
  async getAll(): Promise<SettlementResponse[]> {
    return this.settlementsService.getAll();
  }

  @Post()
  async create(
    @Body() body: CreateSettlementInput,
    @Req() req: AuthenticatedSettlementsRequest,
  ): Promise<SettlementResponse> {
    return this.settlementsService.create(body ?? {}, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string): Promise<{ success: boolean }> {
    return this.settlementsService.delete(id);
  }
}
