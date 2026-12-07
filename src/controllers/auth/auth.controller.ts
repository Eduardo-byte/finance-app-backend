import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import {
  LoginDto,
  RefreshTokenDto,
  SignUpDto,
  UpdatePasswordDto,
} from 'src/models/auth.dto';
import { AuthService } from 'src/services/auth/auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {
    // Initialized
  }

  @Post('login')
  async login(@Body() body: LoginDto) {
    return this.authService.login(body.email, body.password);
  }

  @Post('signup')
  async signUp(@Body() body: SignUpDto) {
    return this.authService.signUp(body.email, body.password);
  }

  @UseGuards(AuthGuard)
  @Post('update-password')
  async updatePassword(@Body() body: UpdatePasswordDto) {
    return this.authService.updatePassword(body.password);
  }

  @Post('refresh')
  async refresh(@Body() body: RefreshTokenDto) {
    return this.authService.refresh(body.refresh_token);
  }
}
