import { Inject, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class HealthRepository {
  constructor(
    @Inject('SUPABASE_CLIENT') private readonly supabase: SupabaseClient,
  ) {}

  async pingDatabase(): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('households')
        .select('id', { count: 'exact', head: true })
        .limit(1);

      return !error;
    } catch {
      return false;
    }
  }
}
