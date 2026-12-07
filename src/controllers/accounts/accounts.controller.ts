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
import { CreateAccountDto, UpdateAccountDto } from 'src/models/accounts.dto';
import { AccountsService } from 'src/services/accounts/accounts.service';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {
    // Initialized
  }

  @Get()
  async getAll() {
    return this.accountsService.getAll();
  }

  @Post()
  async create(
    @Body() body: CreateAccountDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.accountsService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateAccountDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const accountId = id || (body?.id as string);
    return this.accountsService.update(accountId, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.accountsService.delete(id, req.user.id);
  }
}
