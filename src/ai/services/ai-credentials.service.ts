import { BadRequestException, Injectable } from '@nestjs/common';
import {
  decryptAiSecret,
  encryptAiSecret,
  maskAiSecret,
} from '../core/credentials-crypto';
import {
  assertPublicHttpsOllamaSafe,
  ValidatedOllamaUrl,
  validateAndClassifyOllamaUrl,
} from '../core/ollama-url-guard';
import {
  AiCallerExecutionPolicy,
  AiCredentialsStatusResponseDto,
  ByokProvider,
  CloudCredentialViewDto,
  OllamaCredentialViewDto,
  TestAiCredentialDto,
  TestAiCredentialResponseDto,
  UpsertAiCredentialDto,
} from '../models/ai-credentials.dto';
import {
  AiCredentialsRepository,
  StoredAiCredentialRow,
} from '../repositories/ai-credentials.repository';

function emptyCloudView(): CloudCredentialViewDto {
  return {
    configured: false,
    maskedPreview: null,
    lastTestedAt: null,
    lastTestStatus: null,
    lastTestMessage: null,
  };
}

function emptyOllamaView(): OllamaCredentialViewDto {
  return {
    configured: false,
    baseUrl: null,
    connectionMode: null,
    lastTestedAt: null,
    lastTestStatus: null,
    lastTestMessage: null,
  };
}

@Injectable()
export class AiCredentialsService {
  constructor(private readonly repository: AiCredentialsRepository) {}

  private toCloudView(row?: StoredAiCredentialRow): CloudCredentialViewDto {
    if (!row || !row.encrypted_secret) {
      return emptyCloudView();
    }
    return {
      configured: true,
      maskedPreview: row.masked_preview || '••••',
      lastTestedAt: row.last_tested_at,
      lastTestStatus: row.last_test_status,
      lastTestMessage: row.last_test_message,
    };
  }

  private toOllamaView(row?: StoredAiCredentialRow): OllamaCredentialViewDto {
    if (!row || !row.custom_base_url) {
      return emptyOllamaView();
    }
    return {
      configured: true,
      baseUrl: row.custom_base_url,
      connectionMode: row.connection_mode,
      lastTestedAt: row.last_tested_at,
      lastTestStatus: row.last_test_status,
      lastTestMessage: row.last_test_message,
    };
  }

  async getCredentialsStatus(
    userId: string,
  ): Promise<AiCredentialsStatusResponseDto> {
    const [role, rows] = await Promise.all([
      this.repository.getUserRole(userId),
      this.repository.listByUser(userId),
    ]);

    const byProvider = new Map<ByokProvider, StoredAiCredentialRow>();
    for (const row of rows) {
      byProvider.set(row.provider, row);
    }

    return {
      role,
      canUseOwnerManagedAi: role === 'super_admin',
      credentials: {
        openai: this.toCloudView(byProvider.get('openai')),
        gemini: this.toCloudView(byProvider.get('gemini')),
        ollama: this.toOllamaView(byProvider.get('ollama')),
      },
    };
  }

  async upsertCredential(
    userId: string,
    dto: UpsertAiCredentialDto,
  ): Promise<AiCredentialsStatusResponseDto> {
    if (dto.provider === 'ollama') {
      const rawUrl = dto.baseUrl?.trim() ?? '';
      if (!rawUrl) {
        throw new BadRequestException(
          'Enter your Personal Ollama URL before saving.',
        );
      }

      let validated: ValidatedOllamaUrl;
      try {
        validated = validateAndClassifyOllamaUrl(rawUrl);
      } catch (err) {
        throw new BadRequestException(
          err instanceof Error ? err.message : 'Invalid Personal Ollama URL.',
        );
      }

      await this.repository.upsert({
        user_id: userId,
        provider: 'ollama',
        encrypted_secret: null,
        masked_preview: null,
        custom_base_url: validated.normalizedUrl,
        connection_mode: validated.connectionMode,
        last_tested_at: null,
        last_test_status: null,
        last_test_message: null,
      });

      return this.getCredentialsStatus(userId);
    }

    const rawKey = dto.apiKey?.trim() ?? '';
    if (rawKey.length < 10) {
      throw new BadRequestException(
        `Enter a valid ${dto.provider === 'openai' ? 'OpenAI' : 'Google Gemini'} API key before saving.`,
      );
    }

    const encrypted = encryptAiSecret(rawKey);
    const masked = maskAiSecret(rawKey);

    await this.repository.upsert({
      user_id: userId,
      provider: dto.provider,
      encrypted_secret: encrypted,
      masked_preview: masked,
      custom_base_url: null,
      connection_mode: null,
      last_tested_at: null,
      last_test_status: null,
      last_test_message: null,
    });

    return this.getCredentialsStatus(userId);
  }

  async removeCredential(
    userId: string,
    provider: ByokProvider,
  ): Promise<AiCredentialsStatusResponseDto> {
    await this.repository.deleteByUserAndProvider(userId, provider);
    return this.getCredentialsStatus(userId);
  }

  /**
   * Resolves the strict per-caller AI governance policy:
   * - `super_admin` (Eduardo & Monica): allowed to use owner-hosted keys & Mac Ollama, or override with BYOK.
   * - `user` (public): NEVER allowed to consume owner keys or home Mac Ollama; uses ONLY own BYOK / personal Ollama / free on-device AI.
   */
  async resolveExecutionPolicy(
    userId?: string,
  ): Promise<AiCallerExecutionPolicy> {
    if (!userId) {
      return {
        role: 'user',
        allowServerManagedProviders: false,
      };
    }

    const [role, rows] = await Promise.all([
      this.repository.getUserRole(userId),
      this.repository.listByUser(userId).catch(() => []),
    ]);

    let openaiApiKey: string | null = null;
    let geminiApiKey: string | null = null;
    let personalOllamaHttpsUrl: string | null = null;
    let personalOllamaLanUrl: string | null = null;

    for (const row of rows) {
      if (row.provider === 'openai' && row.encrypted_secret) {
        try {
          openaiApiKey = decryptAiSecret(row.encrypted_secret);
        } catch {
          openaiApiKey = null;
        }
      } else if (row.provider === 'gemini' && row.encrypted_secret) {
        try {
          geminiApiKey = decryptAiSecret(row.encrypted_secret);
        } catch {
          geminiApiKey = null;
        }
      } else if (row.provider === 'ollama' && row.custom_base_url) {
        if (row.connection_mode === 'backend_https') {
          personalOllamaHttpsUrl = row.custom_base_url;
        } else if (row.connection_mode === 'direct_lan') {
          personalOllamaLanUrl = row.custom_base_url;
        }
      }
    }

    return {
      role,
      allowServerManagedProviders: role === 'super_admin',
      openaiApiKey,
      geminiApiKey,
      personalOllamaHttpsUrl,
      personalOllamaLanUrl,
    };
  }

  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeoutMs = 8000,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  async testCredential(
    userId: string,
    dto: TestAiCredentialDto,
  ): Promise<TestAiCredentialResponseDto> {
    const stored = await this.repository.findByUserAndProvider(
      userId,
      dto.provider,
    );
    const startMs = Date.now();

    if (dto.provider === 'ollama') {
      const targetUrl = dto.baseUrl?.trim() || stored?.custom_base_url || '';
      if (!targetUrl) {
        throw new BadRequestException(
          'Enter or save a Personal Ollama URL before testing.',
        );
      }

      let classified: ValidatedOllamaUrl;
      try {
        classified = validateAndClassifyOllamaUrl(targetUrl);
      } catch (err) {
        throw new BadRequestException(
          err instanceof Error ? err.message : 'Invalid Personal Ollama URL.',
        );
      }

      if (classified.connectionMode === 'direct_lan') {
        const message =
          'Private home Wi-Fi Ollama URL validated. Your phone tests and connects to it directly over your LAN (never dialed by the cloud server).';
        if (stored) {
          await this.repository.updateTestStatus(
            userId,
            'ollama',
            'ok',
            message,
          );
        }
        return {
          ok: true,
          provider: 'ollama',
          connectionMode: 'direct_lan',
          message,
          latencyMs: Date.now() - startMs,
        };
      }

      try {
        const safe = await assertPublicHttpsOllamaSafe(
          classified.normalizedUrl,
        );
        const res = await this.fetchWithTimeout(
          `${safe.normalizedUrl}/api/tags`,
          { method: 'GET' },
          5000,
        );
        if (!res.ok) {
          const message = `Personal Ollama returned HTTP ${res.status}. Check that your HTTPS tunnel is online.`;
          if (stored) {
            await this.repository.updateTestStatus(
              userId,
              'ollama',
              'error',
              message,
            );
          }
          return {
            ok: false,
            provider: 'ollama',
            connectionMode: 'backend_https',
            message,
            latencyMs: Date.now() - startMs,
          };
        }
        const json = (await res.json()) as { models?: unknown[] };
        const count = Array.isArray(json?.models) ? json.models.length : 0;
        const message = `Connected securely over HTTPS (${count} model${count === 1 ? '' : 's'} detected).`;
        if (stored) {
          await this.repository.updateTestStatus(
            userId,
            'ollama',
            'ok',
            message,
          );
        }
        return {
          ok: true,
          provider: 'ollama',
          connectionMode: 'backend_https',
          message,
          latencyMs: Date.now() - startMs,
          modelsDetected: count,
        };
      } catch (err) {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : 'Could not reach your Personal Ollama HTTPS server.';
        if (stored) {
          await this.repository.updateTestStatus(
            userId,
            'ollama',
            'error',
            message,
          );
        }
        return {
          ok: false,
          provider: 'ollama',
          connectionMode: 'backend_https',
          message,
          latencyMs: Date.now() - startMs,
        };
      }
    }

    let apiKeyToTest = dto.apiKey?.trim() || '';
    if (!apiKeyToTest && stored?.encrypted_secret) {
      apiKeyToTest = decryptAiSecret(stored.encrypted_secret);
    }
    if (!apiKeyToTest) {
      throw new BadRequestException(
        `Enter or save your ${dto.provider === 'openai' ? 'OpenAI' : 'Google Gemini'} API key before testing.`,
      );
    }

    try {
      const res =
        dto.provider === 'openai'
          ? await this.fetchWithTimeout(
              'https://api.openai.com/v1/models',
              {
                method: 'GET',
                headers: { Authorization: `Bearer ${apiKeyToTest}` },
              },
              8000,
            )
          : await this.fetchWithTimeout(
              'https://generativelanguage.googleapis.com/v1beta/models',
              {
                method: 'GET',
                headers: { 'X-goog-api-key': apiKeyToTest },
              },
              8000,
            );

      const latencyMs = Date.now() - startMs;
      if (res.ok) {
        const message =
          dto.provider === 'openai'
            ? 'OpenAI key verified and ready to use.'
            : 'Google Gemini key verified and ready to use.';
        if (stored) {
          await this.repository.updateTestStatus(
            userId,
            dto.provider,
            'ok',
            message,
          );
        }
        return { ok: true, provider: dto.provider, message, latencyMs };
      }

      const message =
        res.status === 401 || res.status === 403
          ? 'That API key was rejected by the provider. Double-check the key and try again.'
          : `Provider returned HTTP ${res.status} while checking your key.`;
      if (stored) {
        await this.repository.updateTestStatus(
          userId,
          dto.provider,
          'error',
          message,
        );
      }
      return { ok: false, provider: dto.provider, message, latencyMs };
    } catch {
      const message =
        'Could not reach the provider to verify your key right now. Check your connection and try again.';
      if (stored) {
        await this.repository.updateTestStatus(
          userId,
          dto.provider,
          'error',
          message,
        );
      }
      return {
        ok: false,
        provider: dto.provider,
        message,
        latencyMs: Date.now() - startMs,
      };
    }
  }
}
