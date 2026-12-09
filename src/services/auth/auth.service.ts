import {
  Injectable,
  Inject,
  Optional,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import { AuthMapper } from 'src/mappers/auth/auth.mapper';

@Injectable()
export class AuthService {
  constructor(
    @Inject('SUPABASE_CLIENT') private readonly supabaseClient: SupabaseClient,
    private readonly supabaseService: SupabaseService,
    @Optional() private readonly authMapper: AuthMapper = new AuthMapper(),
  ) {}

  async signUp(email: string, password: string) {
    if (process.env.ALLOW_PUBLIC_SIGNUP?.trim().toLowerCase() === 'false') {
      throw new ForbiddenException(
        'Public signups are disabled on this instance.',
      );
    }

    const { data, error } = await this.supabaseClient.auth.signUp({
      email,
      password,
    });

    if (error) {
      throw new BadRequestException(error.message);
    }

    return this.authMapper.toAuthResponse(data);
  }

  async login(email: string, password: string) {
    const { data, error } = await this.supabaseClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      throw new UnauthorizedException(error.message);
    }

    return this.authMapper.toAuthResponse(data);
  }

  async updatePassword(password: string) {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.updateUser({ password });

    if (error) {
      throw new BadRequestException(error.message);
    }

    return this.authMapper.toUpdatePasswordResponse(data);
  }

  /**
   * Refreshes a GoTrue authentication session using a refresh token.
   */
  async refresh(refreshToken: string) {
    const { data, error } = await this.supabaseClient.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error) {
      throw new UnauthorizedException(error.message);
    }

    return this.authMapper.toAuthResponse(data);
  }
}
