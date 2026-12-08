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
  CreateAccountTypeDto,
  UpdateAccountTypeDto,
} from 'src/models/account-types.dto';
import { AccountTypesService } from 'src/services/account-types/account-types.service';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('account-types')
export class AccountTypesController {
  constructor(private readonly accountTypesService: AccountTypesService) {
    // Initialized
  }

  @Get()
  async getAll() {
    return this.accountTypesService.getAll();
  }

  @Post()
  async create(
    @Body() body: CreateAccountTypeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.accountTypesService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateAccountTypeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const accountTypeId = id || (body?.id as string);
    return this.accountTypesService.update(accountTypeId, body, req.user.id);
  }

  @Put(':id')
  async updateByParam(
    @Param('id') id: string,
    @Body() body: UpdateAccountTypeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.accountTypesService.update(id, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.accountTypesService.delete(id, req.user.id);
  }

  @Delete(':id')
  async deleteByParam(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.accountTypesService.delete(id, req.user.id);
  }
}
