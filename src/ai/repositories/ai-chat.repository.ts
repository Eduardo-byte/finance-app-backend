import { Injectable } from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';

/**
 * Lightweight auth-context helper for AI requests.
 * All financial reads and confirmed mutations execute exclusively through
 * real NestJS domain Services inside AiToolExecutorService (zero direct table queries here).
 */
@Injectable()
export class AiChatRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  async getUser(): Promise<User> {
    const { data, error } = await this.supabaseService
      .getClient()
      .auth.getUser();
    if (error || !data.user) {
      throw new Error('User not found or unauthenticated');
    }
    return data.user;
  }
}
