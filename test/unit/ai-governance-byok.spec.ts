import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  decryptAiSecret,
  encryptAiSecret,
  maskAiSecret,
} from 'src/ai/core/credentials-crypto';
import { validateAndClassifyOllamaUrl } from 'src/ai/core/ollama-url-guard';
import { AiCallerExecutionPolicy } from 'src/ai/models/ai-credentials.dto';
import { GeminiProviderService } from 'src/ai/providers/gemini-provider.service';
import { OllamaProviderService } from 'src/ai/providers/ollama-provider.service';
import { OpenAiProviderService } from 'src/ai/providers/openai-provider.service';
import {
  AiCredentialsRepository,
  StoredAiCredentialRow,
} from 'src/ai/repositories/ai-credentials.repository';
import { AiCredentialsService } from 'src/ai/services/ai-credentials.service';
import { AiService } from 'src/ai/services/ai.service';
import { UserMapper } from 'src/mappers/user/user.mapper';
import { UserRepository } from 'src/repositories/user/user.repository';
import { UserService } from 'src/services/user/user.service';

describe('Phase 13, Milestone 13.5 — Public Multi-User AI Governance, Super Admin & BYOK', () => {
  const originalEncryptionKey = process.env.AI_CREDENTIALS_ENCRYPTION_KEY;
  const originalOpenAiKey = process.env.OPENAI_API_KEY;
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.AI_CREDENTIALS_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  afterAll(() => {
    if (originalEncryptionKey === undefined) {
      delete process.env.AI_CREDENTIALS_ENCRYPTION_KEY;
    } else {
      process.env.AI_CREDENTIALS_ENCRYPTION_KEY = originalEncryptionKey;
    }
    if (originalOpenAiKey === undefined) {
      delete process.env.OPENAI_API_KEY;
    } else {
      process.env.OPENAI_API_KEY = originalOpenAiKey;
    }
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  });

  describe('AES-256-GCM BYOK secret encryption & masking', () => {
    it('encrypts and decrypts secrets with random IVs and never embeds plaintext', () => {
      const secret = 'sk-proj-test-cadence-byok-key-998877';
      const firstCipher = encryptAiSecret(secret);
      const secondCipher = encryptAiSecret(secret);

      expect(firstCipher.startsWith('v1:')).toBe(true);
      expect(firstCipher).not.toContain(secret);
      expect(firstCipher).not.toBe(secondCipher);
      expect(decryptAiSecret(firstCipher)).toBe(secret);
      expect(decryptAiSecret(secondCipher)).toBe(secret);
    });

    it('rejects tampered ciphertext or malformed payloads', () => {
      const cipher = encryptAiSecret('AIzaSyTestGeminiKey123456789');
      const parts = cipher.split(':');
      parts[3] = Buffer.from('tampered-bytes').toString('base64');

      expect(() => decryptAiSecret(parts.join(':'))).toThrow();
      expect(() => decryptAiSecret('invalid-format')).toThrow();
    });

    it('creates non-reversible masked previews for display', () => {
      expect(maskAiSecret('sk-proj-test-9988')).toBe('sk-p••••9988');
      expect(maskAiSecret('shortkey')).toBe('sh••••ey');
    });
  });

  describe('SSRF-safe Personal Ollama URL validator & classifier', () => {
    it('blocks cloud metadata IPs, unspecified hosts, embedded credentials, and plain HTTP public URLs', () => {
      expect(() =>
        validateAndClassifyOllamaUrl('http://169.254.169.254/latest/meta-data'),
      ).toThrow(/metadata|link-local/i);
      expect(() =>
        validateAndClassifyOllamaUrl('http://0.0.0.0:11434'),
      ).toThrow(/metadata|link-local/i);
      expect(() =>
        validateAndClassifyOllamaUrl('http://metadata.google.internal'),
      ).toThrow(/not allowed/i);
      expect(() =>
        validateAndClassifyOllamaUrl('http://user:pass@192.168.1.50:11434'),
      ).toThrow(/usernames or passwords/i);
      expect(() =>
        validateAndClassifyOllamaUrl('http://ollama.public-host.example.com'),
      ).toThrow(/https:\/\//i);
      expect(() =>
        validateAndClassifyOllamaUrl('ftp://192.168.1.50:11434'),
      ).toThrow(/https:\/\/ or http:\/\//i);
    });

    it('classifies private home LAN URLs as direct_lan and public HTTPS URLs as backend_https', () => {
      const lan = validateAndClassifyOllamaUrl(
        'http://192.168.1.50:11434/api/chat',
      );
      expect(lan.connectionMode).toBe('direct_lan');
      expect(lan.normalizedUrl).toBe('http://192.168.1.50:11434');

      const local = validateAndClassifyOllamaUrl('http://localhost:11434/');
      expect(local.connectionMode).toBe('direct_lan');
      expect(local.normalizedUrl).toBe('http://localhost:11434');

      const pub = validateAndClassifyOllamaUrl(
        'https://ollama.example.com/api/tags',
      );
      expect(pub.connectionMode).toBe('backend_https');
      expect(pub.normalizedUrl).toBe('https://ollama.example.com');
    });
  });

  describe('AiService super_admin vs public user isolation', () => {
    it('prevents public users without BYOK from accessing server keys or owner Mac Ollama', async () => {
      process.env.OPENAI_API_KEY = 'sk-owner-secret-should-never-leak';
      process.env.GEMINI_API_KEY = 'AIzaOwnerSecretShouldNeverLeak';

      const mockOllama = {
        getChatCompletionWithMeta: jest
          .fn()
          .mockRejectedValue(new Error('Personal Ollama not configured')),
        getVisionCompletionWithMeta: jest
          .fn()
          .mockRejectedValue(new Error('Personal Ollama not configured')),
        discoverStatus: jest.fn().mockResolvedValue({
          reachable: false,
          activeHost: null,
          hostsChecked: 0,
          installedModels: [],
        }),
      };
      const mockGemini = {
        getChatCompletion: jest
          .fn()
          .mockRejectedValue(new Error('Gemini key not configured')),
        getVisionCompletion: jest
          .fn()
          .mockRejectedValue(new Error('Gemini key not configured')),
      };
      const mockOpenAi = {
        getChatCompletion: jest
          .fn()
          .mockRejectedValue(new Error('OpenAI key not configured')),
        getVisionCompletion: jest
          .fn()
          .mockRejectedValue(new Error('OpenAI key not configured')),
      };

      const aiService = new AiService(
        mockOllama as unknown as OllamaProviderService,
        mockGemini as unknown as GeminiProviderService,
        mockOpenAi as unknown as OpenAiProviderService,
      );

      const publicUserPolicy: AiCallerExecutionPolicy = {
        role: 'user',
        allowServerManagedProviders: false,
        openaiApiKey: null,
        geminiApiKey: null,
        personalOllamaHttpsUrl: null,
        personalOllamaLanUrl: null,
      };

      // Direct provider request blocked immediately without dialing provider
      await expect(
        aiService.getAiChatCompletion(
          'sys',
          [],
          'How much did I spend?',
          'openai',
          'gpt-5.4-mini',
          ['openai', 'gemini', 'ollama'],
          { policy: publicUserPolicy },
        ),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(mockOpenAi.getChatCompletion).not.toHaveBeenCalled();

      // Auto fallback chain passes allowServerDefault: false and surfaces 503 BYOK guidance
      await expect(
        aiService.getAiChatCompletion(
          'sys',
          [],
          'How much did I spend?',
          'auto',
          'default',
          ['openai', 'gemini', 'ollama'],
          { policy: publicUserPolicy },
        ),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(mockOpenAi.getChatCompletion).toHaveBeenCalledWith(
        'sys',
        [],
        'How much did I spend?',
        undefined,
        { apiKeyOverride: null, allowServerDefault: false },
      );

      // Model discovery hides owner config and Mac Ollama host completely
      const discovery =
        await aiService.discoverAvailableModels(publicUserPolicy);
      expect(discovery.providers.openai.configured).toBe(false);
      expect(discovery.providers.gemini.configured).toBe(false);
      expect(discovery.providers.ollama.reachable).toBe(false);
      expect(discovery.providers.ollama.activeHost).toBeNull();
    });

    it('routes public user BYOK OpenAI requests strictly with their own decrypted apiKeyOverride', async () => {
      const mockOllama = { getChatCompletionWithMeta: jest.fn() };
      const mockGemini = { getChatCompletion: jest.fn() };
      const mockOpenAi = {
        getChatCompletion: jest.fn().mockResolvedValue('You spent £14.20.'),
      };

      const aiService = new AiService(
        mockOllama as unknown as OllamaProviderService,
        mockGemini as unknown as GeminiProviderService,
        mockOpenAi as unknown as OpenAiProviderService,
      );

      const byokPolicy: AiCallerExecutionPolicy = {
        role: 'user',
        allowServerManagedProviders: false,
        openaiApiKey: 'sk-user-byok-key-1234',
        geminiApiKey: null,
        personalOllamaHttpsUrl: null,
      };

      const result = await aiService.getAiChatCompletion(
        'sys',
        [],
        'Summary please',
        'auto',
        'default',
        ['openai'],
        { policy: byokPolicy },
      );

      expect(result.providerUsed).toBe('openai');
      expect(result.responseText).toBe('You spent £14.20.');
      expect(mockOpenAi.getChatCompletion).toHaveBeenCalledWith(
        'sys',
        [],
        'Summary please',
        undefined,
        { apiKeyOverride: 'sk-user-byok-key-1234', allowServerDefault: false },
      );
    });

    it('preserves owner-managed access and diagnostics for super_admin callers', async () => {
      process.env.OPENAI_API_KEY = 'sk-owner-managed-key';
      const mockOllama = {
        discoverStatus: jest.fn().mockResolvedValue({
          reachable: true,
          activeHost: 'http://192.168.1.50:11434',
          hostsChecked: 2,
          installedModels: ['gemma4:e4b'],
        }),
      };
      const mockGemini = {};
      const mockOpenAi = {};

      const aiService = new AiService(
        mockOllama as unknown as OllamaProviderService,
        mockGemini as unknown as GeminiProviderService,
        mockOpenAi as unknown as OpenAiProviderService,
      );

      const adminPolicy: AiCallerExecutionPolicy = {
        role: 'super_admin',
        allowServerManagedProviders: true,
      };

      const discovery = await aiService.discoverAvailableModels(adminPolicy);
      expect(discovery.providers.openai.configured).toBe(true);
      expect(discovery.providers.ollama.reachable).toBe(true);
      expect(discovery.providers.ollama.activeHost).toBe(
        'http://192.168.1.50:11434',
      );
    });
  });

  describe('AiCredentialsService CRUD, encryption & LAN test behavior', () => {
    it('encrypts API keys at rest, returns only masked previews, and decrypts only inside resolveExecutionPolicy', async () => {
      const store = new Map<string, StoredAiCredentialRow>();
      const mockRepo = {
        getUserRole: jest.fn().mockResolvedValue('user'),
        listByUser: jest
          .fn()
          .mockImplementation(async () => Array.from(store.values())),
        findByUserAndProvider: jest
          .fn()
          .mockImplementation(
            async (_u: string, p: string) => store.get(p) ?? null,
          ),
        upsert: jest.fn().mockImplementation(async (payload) => {
          const row: StoredAiCredentialRow = {
            id: `row-${payload.provider}`,
            user_id: payload.user_id,
            provider: payload.provider,
            encrypted_secret: payload.encrypted_secret ?? null,
            masked_preview: payload.masked_preview ?? null,
            custom_base_url: payload.custom_base_url ?? null,
            connection_mode: payload.connection_mode ?? null,
            last_tested_at: null,
            last_test_status: null,
            last_test_message: null,
            updated_at: new Date().toISOString(),
          };
          store.set(payload.provider, row);
          return row;
        }),
        updateTestStatus: jest.fn().mockResolvedValue(undefined),
        deleteByUserAndProvider: jest
          .fn()
          .mockImplementation(async (_u: string, p: string) => {
            store.delete(p);
          }),
      };

      const service = new AiCredentialsService(
        mockRepo as unknown as AiCredentialsRepository,
      );

      const rawKey = 'sk-proj-public-user-byok-7766';
      const status = await service.upsertCredential('user-123', {
        provider: 'openai',
        apiKey: rawKey,
      });

      expect(status.role).toBe('user');
      expect(status.canUseOwnerManagedAi).toBe(false);
      expect(status.credentials.openai.configured).toBe(true);
      expect(status.credentials.openai.maskedPreview).toBe('sk-p••••7766');
      expect(JSON.stringify(status)).not.toContain(rawKey);

      const savedRow = store.get('openai');
      expect(savedRow?.encrypted_secret?.startsWith('v1:')).toBe(true);
      expect(savedRow?.encrypted_secret).not.toContain(rawKey);

      const policy = await service.resolveExecutionPolicy('user-123');
      expect(policy.allowServerManagedProviders).toBe(false);
      expect(policy.openaiApiKey).toBe(rawKey);

      // Save & test direct LAN Personal Ollama URL without cloud outbound fetch
      const fetchSpy = jest.spyOn(global, 'fetch');
      const ollamaStatus = await service.upsertCredential('user-123', {
        provider: 'ollama',
        baseUrl: 'http://192.168.1.99:11434',
      });
      expect(ollamaStatus.credentials.ollama.connectionMode).toBe('direct_lan');

      const lanTest = await service.testCredential('user-123', {
        provider: 'ollama',
      });
      expect(lanTest.ok).toBe(true);
      expect(lanTest.connectionMode).toBe('direct_lan');
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();

      // Rejects SSRF metadata URL
      await expect(
        service.upsertCredential('user-123', {
          provider: 'ollama',
          baseUrl: 'http://169.254.169.254/latest/meta-data',
        }),
      ).rejects.toThrow(BadRequestException);

      // Remove credential
      const afterRemove = await service.removeCredential('user-123', 'openai');
      expect(afterRemove.credentials.openai.configured).toBe(false);
    });
  });

  describe('UserMapper anti-escalation defense', () => {
    it('exposes role as read-only on profile responses and strips role from profile updates', () => {
      const mapper = new UserMapper();
      const response = mapper.toProfileResponse({
        id: 'u-1',
        role: 'super_admin',
        theme_mode: 'light',
      });
      expect(response.role).toBe('super_admin');

      const updatePayload = mapper.toUpdatePersistence({
        payday_day: 25,
        role: 'super_admin',
      } as unknown as Record<string, unknown>);
      expect(updatePayload).toEqual({ payday_day: 25 });
      expect((updatePayload as Record<string, unknown>).role).toBeUndefined();
    });

    it('rejects empty or role-only PUT /user/profile payloads with 400 BadRequestException instead of 500', async () => {
      const repoMock = {
        getProfile: jest.fn(),
        updateProfile: jest.fn(),
      };
      const service = new UserService(repoMock as unknown as UserRepository);

      await expect(
        service.updateProfile('user-1', {
          role: 'super_admin',
        } as unknown as Record<string, unknown>),
      ).rejects.toThrow(BadRequestException);
      expect(repoMock.updateProfile).not.toHaveBeenCalled();
    });
  });
});
