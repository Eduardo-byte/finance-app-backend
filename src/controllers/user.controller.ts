import { Controller, Get, UseGuards } from '@nestjs/common';
import { UserDto } from 'src/models/user.dto';
import { UserService } from 'src/services/user.service';
import { AuthGuard } from 'src/auth/auth.guard';

@Controller()
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  getHello(): string {
    return this.userService.getHello();
  }

  @UseGuards(AuthGuard)
  @Get("/all")
  async getAllUsers(): Promise<UserDto[]> {
    return this.userService.getAll();
  }
}
