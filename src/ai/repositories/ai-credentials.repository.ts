import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import type { ByokProvider, UserRole } from '../models/ai-credentials.dto';
import type { OllamaConnectionMode } from '../core/ollama-url-guard';

export interface StoredAiCredentialRow {
  id: string;
  user_id: string;
  provider: ByokProvider;
  encrypted_secret: string | null;
  masked_preview: string | null;
  custom_base_url: string | null;
  connection_mode: OllamaConnectionMode | null;
  last_tested_at: string | null;
  last_test_status: 'ok' | 'error' | null;
  last_test_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpsertStoredAiCredentialPayload {
  user_id: string;
  provider: ByokProvider;
  encrypted_secret: string | null;
  masked_preview: string | null;
  custom_base_url: string | null;
  connection_mode: OllamaConnectionMode | null;
  last_tested_at?: string | null;
  last_test_status?: 'ok' | 'error' | null;
  last_test_message?: string | null;
}

@Injectable()
export class AiCredentialsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getUserRole(userId: string): Promise<UserRole> {
    const response = await this.getClient()
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle<{ role?: string | null }>();

    if (response.error) {
      return 'user';
    }
    return response.data?.role === 'super_admin' ? 'super_admin' : 'user';
  }

  async listByUser(userId: string): Promise<StoredAiCredentialRow[]> {
    const response = await this.getClient()
      .from('user_ai_credentials')
      .select('*')
      .eq('user_id', userId);

    if (response.error) {
      throw response.error;
    }

    return Array.isArray(response.data)
      ? (response.data as StoredAiCredentialRow[])
      : [];
  }

  async findByUserAndProvider(
    userId: string,
    provider: ByokProvider,
  ): Promise<StoredAiCredentialRow | null> {
    const response = await this.getClient()
      .from('user_ai_credentials')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', provider)
      .maybeSingle<StoredAiCredentialRow>();

    if (response.error) {
      throw response.error;
    }
    return response.data ?? null;
  }

  async upsert(
    payload: UpsertStoredAiCredentialPayload,
  ): Promise<StoredAiCredentialRow> {
    const response = await this.getClient()
      .from('user_ai_credentials')
      .upsert(payload, { onConflict: 'user_id,provider' })
      .select('*')
      .single<StoredAiCredentialRow>();

    if (response.error) {
      throw response.error;
    }
    return response.data;
  }

  async updateTestStatus(
    userId: string,
    provider: ByokProvider,
    status: 'ok' | 'error',
    message: string,
  ): Promise<void> {
    await this.getClient()
      .from('user_ai_credentials')
      .update({
        last_tested_at: new Date().toISOString(),
        last_test_status: status,
        last_test_message: message.slice(0, 240),
      })
      .eq('user_id', userId)
      .eq('provider', provider);
  }

  async deleteByUserAndProvider(
    userId: string,
    provider: ByokProvider,
  ): Promise<void> {
    const response = await this.getClient()
      .from('user_ai_credentials')
      .delete()
      .eq('user_id', userId)
      .eq('provider', provider);

    if (response.error) {
      throw response.error;
    }
  }
}
