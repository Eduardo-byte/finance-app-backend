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
import { AccountsService } from 'src/services/accounts.service';

@UseGuards(AuthGuard)
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) { }

  @Get()
  async getAll() {
    return this.accountsService.getAll();
  }

  @Post()
  async create(@Body() body: any, @Req() req: any) {
    return this.accountsService.create(body, req.user.id);
  }

  @Put()
  async update(@Query('id') id: string, @Body() body: any, @Req() req: any) {
    return this.accountsService.update(id, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: any) {
    return this.accountsService.delete(id, req.user.id);
  }
}
