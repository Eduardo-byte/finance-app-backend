import { Controller, Get, UseGuards, Put, Req, Body } from '@nestjs/common';
import { UserService } from 'src/services/user.service';
import type { UpdateUserProfilePayload } from 'src/repositories/user.repository';
import { AuthGuard } from 'src/auth/auth.guard';
import { Request } from 'express';
import { User } from '@supabase/supabase-js';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@Controller()
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  getHello(): string {
    return this.userService.getHello();
  }

  @UseGuards(AuthGuard)
  @Get('/user/profile')
  async getProfile(@Req() req: AuthenticatedRequest) {
    return this.userService.getProfile(req.user.id);
  }

  @UseGuards(AuthGuard)
  @Put('/user/profile')
  async updateProfile(
    @Body() body: UpdateUserProfilePayload,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.userService.updateProfile(req.user.id, body ?? {});
  }
}
