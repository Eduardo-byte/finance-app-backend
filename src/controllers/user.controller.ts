import { Controller, Get, UseGuards, Put, Req, Body } from '@nestjs/common';
import { UserDto } from 'src/models/user.dto';
import { UserService } from 'src/services/user.service';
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
  @Get('/all')
  async getAllUsers(): Promise<UserDto[]> {
    return this.userService.getAll();
  }

  @UseGuards(AuthGuard)
  @Get('/user/profile')
  async getProfile(@Req() req: AuthenticatedRequest) {
    return this.userService.getProfile(req.user.id);
  }

  @UseGuards(AuthGuard)
  @Put('/user/profile')
  async updateProfile(
    @Body() body: { payday_day?: number; minimum_safe_buffer?: number },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.userService.updateProfile(req.user.id, body);
  }
}
