import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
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

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('login')
  async login(@Body() body: LoginDto) {
    return this.authService.login(body.email, body.password);
  }

  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Post('signup')
  async signUp(@Body() body: SignUpDto) {
    return this.authService.signUp(body.email, body.password);
  }

  @UseGuards(AuthGuard)
  @Post('update-password')
  async updatePassword(@Body() body: UpdatePasswordDto) {
    return this.authService.updatePassword(body.password);
  }

  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @Post('refresh')
  async refresh(@Body() body: RefreshTokenDto) {
    return this.authService.refresh(body.refresh_token);
  }
}
