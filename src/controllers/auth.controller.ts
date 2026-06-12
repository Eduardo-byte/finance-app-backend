import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AuthService } from 'src/services/auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {
    // Initialized
  }

  @Post('login')
  async login(@Body() body: Record<string, unknown>) {
    const email = body.email as string;
    const password = body.password as string;
    return this.authService.login(email, password);
  }

  @Post('signup')
  async signUp(@Body() body: Record<string, unknown>) {
    const email = body.email as string;
    const password = body.password as string;
    return this.authService.signUp(email, password);
  }

  @UseGuards(AuthGuard)
  @Post('update-password')
  async updatePassword(@Body() body: Record<string, unknown>) {
    const password = body.password as string;
    return this.authService.updatePassword(password);
  }

  @Post('refresh')
  async refresh(@Body() body: Record<string, unknown>) {
    const refreshToken = body.refresh_token as string;
    return this.authService.refresh(refreshToken);
  }
}
