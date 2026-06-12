import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AuthService } from 'src/services/auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(@Body() body: any) {
    const { email, password } = body;
    return this.authService.login(email, password);
  }

  @Post('signup')
  async signUp(@Body() body: any) {
    const { email, password } = body;
    return this.authService.signUp(email, password);
  }

  @UseGuards(AuthGuard)
  @Post('update-password')
  async updatePassword(@Body() body: any) {
    const { password } = body;
    return this.authService.updatePassword(password);
  }

  @Post('refresh')
  async refresh(@Body() body: any) {
    const { refresh_token } = body;
    return this.authService.refresh(refresh_token);
  }
}
