import {
  BadRequestException,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import {
  AI_MODEL_CATALOG,
  AI_MODELS,
  AI_PROVIDER_ORDER_PRESETS,
  DEFAULT_AI_PROVIDER_ORDER,
  DEPRECATED_AI_MODEL_PATTERNS,
  extractServerExecutableProviders,
  normalizeProviderOrder,
  resolveOllamaFallbackModels,
  resolveProviderForModel,
  sanitizeAiTierModels,
} from 'src/ai/core/models';
import {
  buildDashboardInsightsPrompt,
  buildSystemPrompt,
} from 'src/ai/core/prompts';
import {
  AiChatMapper,
  AiFetchedState,
  dedupeChoiceAndNextStepPills,
} from 'src/ai/mappers/ai-chat.mapper';
import { AiChatRequestDto } from 'src/ai/models/ai-chat.dto';
import { GeminiProviderService } from 'src/ai/providers/gemini-provider.service';
import { OllamaProviderService } from 'src/ai/providers/ollama-provider.service';
import { OpenAiProviderService } from 'src/ai/providers/openai-provider.service';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiActionRouter } from 'src/ai/services/action-router.service';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiToolExecutorService } from 'src/ai/services/ai-tool-executor.service';
import { AiService } from 'src/ai/services/ai.service';
import { AiToolRegistry } from 'src/ai/services/tool-registry.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';

describe('Phase 9B, Milestone 9B.1 — Configurable AI Routing, Multi-Host Ollama & Active Model Matrix', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.AI_PROVIDER_ORDER;
    delete process.env.OLLAMA_MAC_MINI_URL;
    delete process.env.OLLAMA_MBP_URL;
    delete process.env.OLLAMA_URL;
    delete process.env.OLLAMA_MODEL;
    delete process.env.OPENAI_MODEL;
    delete process.env.GEMINI_MODEL;
    delete process.env.OLLAMA_PROBE_TIMEOUT_MS;
    delete process.env.OLLAMA_REQUEST_TIMEOUT_MS;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('enforces Rule F16 active model catalog with zero deprecated models and expected defaults', () => {
    expect(AI_MODELS.openai.defaultModel).toBe('gpt-5.4-mini');
    expect(AI_MODELS.gemini.defaultModel).toBe('gemini-3.8-flash');
    expect(AI_MODELS.ollama.defaultModel).toBe('gemma4:latest');
    expect(DEFAULT_AI_PROVIDER_ORDER).toEqual([
      'openai',
      'gemini',
      'ollama',
      'on_device',
    ]);
    expect(AI_PROVIDER_ORDER_PRESETS.map((p) => p.id)).toEqual([
      'phone_first',
      'mac_first',
      'openai_first',
      'gemini_first',
    ]);

    for (const entry of AI_MODEL_CATALOG) {
      const lowerModel = entry.model.toLowerCase();
      for (const banned of DEPRECATED_AI_MODEL_PATTERNS) {
        expect(lowerModel).not.toContain(banned);
      }
    }

    expect(
      AI_MODEL_CATALOG.filter((m) => m.provider === 'openai').map(
        (m) => m.model,
      ),
    ).toEqual(['gpt-5.4-nano', 'gpt-5.4-mini', 'gpt-5.4', 'gpt-5.4-pro']);
    expect(
      AI_MODEL_CATALOG.filter((m) => m.provider === 'gemini').map(
        (m) => m.model,
      ),
    ).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
      'gemini-4-neon',
    ]);
    expect(
      AI_MODEL_CATALOG.filter((m) => m.provider === 'ollama').map(
        (m) => m.model,
      ),
    ).toEqual([
      'gemma4:latest',
      'gemma4:12b',
      'gemma4:e4b',
      'gemma4:e2b',
      'llama3.2:3b',
    ]);
    expect(
      AI_MODEL_CATALOG.find((m) => m.provider === 'ollama' && m.isDefault)
        ?.model,
    ).toBe('gemma4:latest');
  });

  it('normalizes configurable 4-provider orders, enforces Local Only filtering, sanitizes tier models, and resolves Gemma 4 E4B <-> E2B pairs', () => {
    expect(normalizeProviderOrder()).toEqual([
      'openai',
      'gemini',
      'ollama',
      'on_device',
    ]);
    expect(
      normalizeProviderOrder(['on_device', 'ollama', 'openai', 'gemini']),
    ).toEqual(['on_device', 'ollama', 'openai', 'gemini']);
    expect(normalizeProviderOrder(['ollama', 'openai', 'gemini'])).toEqual([
      'ollama',
      'openai',
      'gemini',
      'on_device',
    ]);
    expect(normalizeProviderOrder(['gemini'])).toEqual([
      'gemini',
      'openai',
      'ollama',
      'on_device',
    ]);
    expect(normalizeProviderOrder(undefined, 'local, openai, gemini')).toEqual([
      'ollama',
      'openai',
      'gemini',
      'on_device',
    ]);

    expect(
      extractServerExecutableProviders(
        ['on_device', 'ollama', 'openai', 'gemini'],
        undefined,
        false,
      ),
    ).toEqual(['ollama', 'openai', 'gemini']);
    expect(
      extractServerExecutableProviders(
        ['on_device', 'ollama', 'openai', 'gemini'],
        undefined,
        true,
      ),
    ).toEqual(['ollama']);

    expect(
      sanitizeAiTierModels({
        on_device: '  gemma-4-e4b  ',
        ollama: 'qwen3:8b',
        openai: '   ',
        gemini: null,
        invalid_tier: 'ignored',
      }),
    ).toEqual({
      on_device: 'gemma-4-e4b',
      ollama: 'qwen3:8b',
    });

    expect(resolveOllamaFallbackModels()).toEqual([
      'gemma4:latest',
      'gemma4:12b',
      'gemma4:e4b',
      'gemma4:e2b',
    ]);
    expect(resolveOllamaFallbackModels('gemma4:latest')).toEqual([
      'gemma4:latest',
      'gemma4:12b',
      'gemma4:e4b',
      'gemma4:e2b',
    ]);
    expect(resolveOllamaFallbackModels('gemma4:e4b')).toEqual([
      'gemma4:e4b',
      'gemma4:e2b',
    ]);
    expect(resolveOllamaFallbackModels('gemma4:e2b')).toEqual([
      'gemma4:e2b',
      'gemma4:e4b',
    ]);
    expect(resolveOllamaFallbackModels('llama3.2:3b')).toEqual(['llama3.2:3b']);
    expect(resolveProviderForModel('gpt-5.4-pro')).toBe('openai');
    expect(resolveProviderForModel('gemini-4-neon')).toBe('gemini');
    expect(resolveProviderForModel('gemma4:latest')).toBe('ollama');
    expect(resolveProviderForModel('gemma4:e4b')).toBe('ollama');
    expect(resolveProviderForModel('default')).toBeNull();
  });

  it('routes Auto mode using configurable providerOrder (default OpenAI->Gemini->Ollama, Local-First, and Gemini-First)', async () => {
    const callOrder: string[] = [];

    const mockOpenAi = {
      getChatCompletion: jest.fn().mockImplementation(async () => {
        callOrder.push('openai');
        throw new Error('OpenAI unavailable');
      }),
      getCompletion: jest.fn(),
    } as unknown as OpenAiProviderService;

    const mockGemini = {
      getChatCompletion: jest.fn().mockImplementation(async () => {
        callOrder.push('gemini');
        throw new Error('Gemini billing disabled');
      }),
      getCompletion: jest.fn(),
    } as unknown as GeminiProviderService;

    const mockOllama = {
      getChatCompletionWithMeta: jest.fn().mockImplementation(async () => {
        callOrder.push('ollama');
        return {
          text: '{"reply":"Local answer"}',
          modelUsed: 'gemma4:e4b',
          hostUsed: 'http://192.168.1.50:11434',
        };
      }),
      getCompletionWithMeta: jest.fn(),
      discoverStatus: jest.fn(),
    } as unknown as OllamaProviderService;

    const aiService = new AiService(mockOllama, mockGemini, mockOpenAi);

    // 1. Default order: OpenAI -> Gemini -> Ollama
    const res1 = await aiService.getAiChatCompletion(
      'sys',
      [],
      'Hi',
      'auto',
      'default',
    );
    expect(callOrder).toEqual(['openai', 'gemini', 'ollama']);
    expect(res1.providerUsed).toBe('ollama');
    expect(res1.modelUsed).toBe('gemma4:e4b');

    // 2. Local-First order from Settings: Ollama -> OpenAI -> Gemini
    callOrder.length = 0;
    const res2 = await aiService.getAiChatCompletion(
      'sys',
      [],
      'Hi',
      'auto',
      'default',
      ['ollama', 'openai', 'gemini'],
    );
    expect(callOrder).toEqual(['ollama']);
    expect(res2.providerUsed).toBe('ollama');

    // 3. Gemini-First order from Settings: Gemini -> OpenAI -> Ollama
    callOrder.length = 0;
    (mockOpenAi.getChatCompletion as jest.Mock).mockImplementationOnce(
      async () => {
        callOrder.push('openai');
        return '{"reply":"OpenAI fallback"}';
      },
    );
    const res3 = await aiService.getAiChatCompletion(
      'sys',
      [],
      'Hi',
      'auto',
      'default',
      ['gemini', 'openai', 'ollama'],
    );
    expect(callOrder).toEqual(['gemini', 'openai']);
    expect(res3.providerUsed).toBe('openai');
    expect(res3.modelUsed).toBe('gpt-5.4-mini');

    // 4. Direct model chip routes straight to that exact provider
    callOrder.length = 0;
    (mockOpenAi.getChatCompletion as jest.Mock).mockImplementationOnce(
      async () => {
        callOrder.push('openai-direct');
        return '{"reply":"Direct GPT-5.4 Pro"}';
      },
    );
    const res4 = await aiService.getAiChatCompletion(
      'sys',
      [],
      'Plan my year',
      'openai',
      'gpt-5.4-pro',
      ['ollama', 'gemini', 'openai'],
    );
    expect(callOrder).toEqual(['openai-direct']);
    expect(res4.providerUsed).toBe('openai');
    expect(res4.modelUsed).toBe('gpt-5.4-pro');
  });

  it('probes Mac mini -> MBP -> OLLAMA_URL and executes mutual Gemma 4 E4B <-> E2B fallback', async () => {
    process.env.OLLAMA_MAC_MINI_URL = 'http://192.168.1.50:11434/api/generate';
    process.env.OLLAMA_MBP_URL = 'http://192.168.1.51:11434/';
    process.env.OLLAMA_URL = 'http://localhost:11434/api/generate';

    const provider = new OllamaProviderService();
    expect(provider.getCandidateHosts()).toEqual([
      'http://192.168.1.50:11434',
      'http://192.168.1.51:11434',
      'http://localhost:11434',
    ]);

    const attemptedGenerateModels: string[] = [];
    global.fetch = jest
      .fn()
      .mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === 'http://192.168.1.50:11434/api/tags') {
          throw new Error('ECONNREFUSED');
        }
        if (url === 'http://192.168.1.51:11434/api/tags') {
          return {
            ok: true,
            json: async () => ({
              models: [
                { name: 'gemma4:e4b' },
                { name: 'gemma4:e2b' },
                { name: 'qwen2.5:7b' },
              ],
            }),
          };
        }
        if (url === 'http://192.168.1.51:11434/api/chat') {
          const rawBody = typeof init?.body === 'string' ? init.body : '{}';
          const body = JSON.parse(rawBody) as {
            model?: string;
            think?: boolean;
            messages?: Array<{ role: string; content: string }>;
          };
          expect(body.think).toBe(false);
          expect(Array.isArray(body.messages)).toBe(true);
          expect(body.messages?.[0]?.role).toBe('system');
          attemptedGenerateModels.push(body.model || '');
          // Fail first candidate to prove mutual fallback to the peer model
          if (attemptedGenerateModels.length === 1) {
            return {
              ok: false,
              status: 500,
              text: async () => 'OOM loading first model',
            };
          }
          return {
            ok: true,
            json: async () => ({
              message: {
                role: 'assistant',
                content: '{"reply":"Recovered via peer model"}',
              },
            }),
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

    // Direction 1: E4B -> E2B
    const e4bFallback = await provider.getChatCompletionWithMeta(
      'sys',
      [],
      'Hello',
      'gemma4:e4b',
    );
    expect(attemptedGenerateModels).toEqual(['gemma4:e4b', 'gemma4:e2b']);
    expect(e4bFallback.modelUsed).toBe('gemma4:e2b');
    expect(e4bFallback.hostUsed).toBe('http://192.168.1.51:11434');

    // Direction 2: E2B -> E4B
    attemptedGenerateModels.length = 0;
    const e2bFallback = await provider.getChatCompletionWithMeta(
      'sys',
      [],
      'Hello',
      'gemma4:e2b',
    );
    expect(attemptedGenerateModels).toEqual(['gemma4:e2b', 'gemma4:e4b']);
    expect(e2bFallback.modelUsed).toBe('gemma4:e4b');
  });

  it('maps GET /ai/models discovery response with dynamic Ollama tags and validates providerOrder via ValidationPipe', async () => {
    process.env.OPENAI_API_KEY = 'configured-test-key';
    delete process.env.GEMINI_API_KEY;
    delete process.env.OLLAMA_MODEL;

    const mockOllama = {
      discoverStatus: jest.fn().mockResolvedValue({
        reachable: true,
        activeHost: 'http://192.168.1.50:11434',
        hostsChecked: 1,
        installedModels: ['gemma4:e4b', 'qwen2.5:7b'],
      }),
    } as unknown as OllamaProviderService;

    const aiService = new AiService(
      mockOllama,
      {} as GeminiProviderService,
      {} as OpenAiProviderService,
    );
    const mapper = new AiChatMapper();

    const discovery = await aiService.discoverAvailableModels();
    const mapped = mapper.toModelsDiscoveryResponse(discovery);

    expect(mapped.defaultProviderOrder).toEqual([
      'openai',
      'gemini',
      'ollama',
      'on_device',
    ]);
    expect(mapped.providerOrderPresets).toHaveLength(4);
    expect(mapped.providers.openai.configured).toBe(true);
    expect(mapped.providers.gemini.configured).toBe(false);
    expect(mapped.providers.ollama.reachable).toBe(true);
    expect(mapped.providers.ollama.defaultModel).toBe('gemma4:latest');

    const dynamicQwen = mapped.models.find((m) => m.model === 'qwen2.5:7b');
    expect(dynamicQwen).toBeDefined();
    expect(dynamicQwen?.discoveredDynamically).toBe(true);
    expect(dynamicQwen?.available).toBe(true);

    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const validDto = (await pipe.transform(
      {
        message: 'Check my balance',
        provider: 'auto',
        providerOrder: ['ollama', 'openai', 'gemini'],
      },
      { type: 'body', metatype: AiChatRequestDto },
    )) as AiChatRequestDto;
    expect(validDto.providerOrder).toEqual(['ollama', 'openai', 'gemini']);

    await expect(
      pipe.transform(
        {
          message: 'Check my balance',
          providerOrder: ['invalid_provider'],
        },
        { type: 'body', metatype: AiChatRequestDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('builds calm, zero-emoji GBP (£) prompts with zero USD ($) symbols', () => {
    const chatPrompt = buildSystemPrompt({
      totalBalance: 1250.5,
      formattedAccounts: '- HSBC Current (bank): £1250.50',
    });
    const insightsPrompt = buildDashboardInsightsPrompt();
    const emojiRe = /\p{Extended_Pictographic}/u;

    expect(chatPrompt).toContain('TOTAL NET WORTH: £1250.50');
    expect(chatPrompt).toContain('£');
    expect(chatPrompt).toContain('Safe to Spend Today');
    expect(chatPrompt).toContain(
      'Never ask whether the user wants personal or household',
    );
    expect(chatPrompt).not.toContain('TOTAL NET WORTH: $');
    expect(emojiRe.test(chatPrompt)).toBe(false);

    expect(insightsPrompt).toContain('£');
    expect(insightsPrompt).not.toContain('use "$"');
    expect(emojiRe.test(insightsPrompt)).toBe(false);
  });

  it('uses Supabase profiles.ai_provider_order as fallback in AiChatService when request omits providerOrder', async () => {
    const mockAiService = {
      getAiChatCompletion: jest.fn().mockResolvedValue({
        responseText: '{"reply":"All set!"}',
        providerUsed: 'ollama',
        modelUsed: 'gemma4:e4b',
      }),
    } as unknown as AiService;

    const mockToolExecutor = {
      preloadCoreContext: jest
        .fn()
        .mockImplementation((state: AiFetchedState) => {
          state.household = {
            loaded: true,
            data: {
              status: null,
              profile: {
                id: 'user-1',
                ai_provider_order: ['ollama', 'gemini', 'openai'],
              },
              jointTopUp: null,
            },
          };
          return Promise.resolve([]);
        }),
    } as unknown as AiToolExecutorService;

    const chatService = new AiChatService(
      mockAiService,
      {} as AiChatRepository,
      {} as AccountsRepository,
      {} as AiToolRegistry,
      new AiActionRouter(),
      new AiChatMapper(),
      mockToolExecutor,
    );

    await chatService.processChat(
      'Check my balance',
      [],
      'auto',
      'default',
      undefined,
      { id: 'user-1', email: 'ed@example.com' },
    );

    expect(mockAiService.getAiChatCompletion).toHaveBeenCalledWith(
      expect.any(String),
      [],
      'Check my balance',
      'auto',
      'default',
      ['ollama', 'gemini', 'openai'],
    );
  });

  it('deduplicates paraphrased nextSteps against green choices while keeping distinct complementary pills', () => {
    // Case 1: duplicate "Use HSBC Main" vs "HSBC Main" -> strips redundant grey pills
    const dupes = dedupeChoiceAndNextStepPills(
      [
        { text: 'HSBC Main', value: 'Use HSBC Main' },
        { text: 'Lloyds Joint Current', value: 'Use Lloyds Joint Current' },
      ],
      [
        { text: 'Use HSBC Main', value: 'Log this coffee from HSBC Main' },
        {
          text: 'Use Lloyds Joint Current',
          value: 'Log this coffee from Lloyds Joint Current',
        },
      ],
      false,
    );
    expect(dupes.choices).toHaveLength(2);
    expect(dupes.nextSteps).toBeNull();

    // Case 2: distinct green quick answers + grey alternatives -> preserves both tiers
    const complementary = dedupeChoiceAndNextStepPills(
      [
        { text: '£2.50', value: '£2.50' },
        { text: '£3.00', value: '£3.00' },
        { text: '£4.00', value: '£4.00' },
      ],
      [
        { text: 'Use a different amount', value: 'Use a different amount' },
        {
          text: 'Make it a dining out expense',
          value: 'Make it a dining out expense',
        },
        {
          text: 'Show recent transactions',
          value: 'Show recent transactions',
        },
      ],
      false,
    );
    expect(complementary.choices).toHaveLength(3);
    expect(complementary.nextSteps).toHaveLength(3);

    // Case 3: pending confirmation draft suppresses competing grey nextSteps
    const withDraft = dedupeChoiceAndNextStepPills(
      null,
      [{ text: 'Show dashboard', value: 'Show dashboard' }],
      true,
    );
    expect(withDraft.nextSteps).toBeNull();
  });

  it('keeps explicit missing Ollama model selection honest (503) while falling back to installed models in Auto/default mode and retrying without think on 400', async () => {
    process.env.OLLAMA_URL = 'http://127.0.0.1:11434';
    const provider = new OllamaProviderService();

    const chatCalls: Array<{ model?: string; think?: boolean }> = [];
    global.fetch = jest
      .fn()
      .mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === 'http://127.0.0.1:11434/api/tags') {
          return {
            ok: true,
            json: async () => ({
              models: [
                { name: 'gemma4:12b' },
                { name: 'gemma4:latest' },
                { name: 'gemma3:1b' },
              ],
            }),
          };
        }
        if (url === 'http://127.0.0.1:11434/api/chat') {
          const rawBody = typeof init?.body === 'string' ? init.body : '{}';
          const body = JSON.parse(rawBody) as {
            model?: string;
            think?: boolean;
          };
          chatCalls.push({ model: body.model, think: body.think });
          if (body.think === false && chatCalls.length === 1) {
            return {
              ok: false,
              status: 400,
              text: async () => 'json: unknown field "think"',
            };
          }
          return {
            ok: true,
            json: async () => ({
              message: {
                role: 'assistant',
                content: '{"reply":"Hello from local Gemma 4!"}',
              },
            }),
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

    // 1. Explicit uninstalled model must NOT be silently hijacked — returns clean 503 with installed tags
    await expect(
      provider.getChatCompletionWithMeta('sys', [], 'Hi', 'gemma4:e4b'),
    ).rejects.toThrow(ServiceUnavailableException);
    await expect(
      provider.getChatCompletionWithMeta('sys', [], 'Hi', 'gemma4:e4b'),
    ).rejects.toThrow(/gemma4:latest/);
    expect(chatCalls).toHaveLength(0);

    // 2. Default / Auto mode gracefully falls back to installed gemma4:latest AND retries cleanly if "think" gets 400
    const autoResult = await provider.getChatCompletionWithMeta(
      'sys',
      [],
      'Hi',
      'default',
    );
    expect(autoResult.modelUsed).toBe('gemma4:latest');
    expect(autoResult.text).toBe('{"reply":"Hello from local Gemma 4!"}');
    expect(chatCalls).toEqual([
      { model: 'gemma4:latest', think: false },
      { model: 'gemma4:latest', think: undefined },
    ]);

    // 3. Timeout / AbortError maps to clean 503 with helpful cold-load hint (not raw 500 AbortError)
    const abortErr = new Error('This operation was aborted');
    abortErr.name = 'AbortError';
    global.fetch = jest.fn().mockImplementation(async (url: string) => {
      if (url === 'http://127.0.0.1:11434/api/tags') {
        return {
          ok: true,
          json: async () => ({ models: [{ name: 'gemma4:12b' }] }),
        };
      }
      throw abortErr;
    });
    await expect(
      provider.getChatCompletionWithMeta('sys', [], 'Hi', 'gemma4:12b'),
    ).rejects.toThrow(ServiceUnavailableException);
    await expect(
      provider.getChatCompletionWithMeta('sys', [], 'Hi', 'gemma4:12b'),
    ).rejects.toThrow(/120s/);

    // 4. Unreachable Ollama host returns clean ServiceUnavailableException (503)
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(
      provider.getChatCompletionWithMeta('sys', [], 'Hi', 'gemma4:latest'),
    ).rejects.toThrow(ServiceUnavailableException);

    // 5. Passes num_ctx=8192 and omits format:'json' on Apple MLX runner models to avoid grammar deadlocks
    const capturedBodies: Array<{
      model?: string;
      format?: string;
      options?: { num_ctx?: number; num_predict?: number };
    }> = [];
    global.fetch = jest
      .fn()
      .mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === 'http://127.0.0.1:11434/api/tags') {
          return {
            ok: true,
            json: async () => ({
              models: [
                { name: 'gemma4:12b', details: { runner: 'mlx' } },
                { name: 'gemma4:latest', details: { runner: 'ggml' } },
              ],
            }),
          };
        }
        if (url === 'http://127.0.0.1:11434/api/chat') {
          const rawBody = typeof init?.body === 'string' ? init.body : '{}';
          capturedBodies.push(
            JSON.parse(rawBody) as {
              model?: string;
              format?: string;
              options?: { num_ctx?: number; num_predict?: number };
            },
          );
          return {
            ok: true,
            json: async () => ({
              message: { role: 'assistant', content: '{"reply":"Fast reply"}' },
            }),
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

    await provider.getChatCompletionWithMeta('sys', [], 'Hi', 'gemma4:12b');
    await provider.getChatCompletionWithMeta('sys', [], 'Hi', 'gemma4:latest');
    expect(capturedBodies).toEqual([
      {
        model: 'gemma4:12b',
        messages: expect.any(Array),
        stream: false,
        think: false,
        options: { num_ctx: 8192, num_predict: 1024 },
      },
      {
        model: 'gemma4:latest',
        messages: expect.any(Array),
        format: 'json',
        stream: false,
        think: false,
        options: { num_ctx: 8192, num_predict: 1024 },
      },
    ]);
  });

  it('sorts installed/available local Ollama models ahead of uninstalled catalog tags in GET /ai/models', async () => {
    const mockOllama = {
      discoverStatus: jest.fn().mockResolvedValue({
        reachable: true,
        activeHost: 'http://127.0.0.1:11434',
        hostsChecked: 1,
        installedModels: ['gemma4:12b', 'gemma4:latest', 'gemma3:1b'],
      }),
    } as unknown as OllamaProviderService;

    const aiService = new AiService(
      mockOllama,
      {} as GeminiProviderService,
      {} as OpenAiProviderService,
    );
    const mapper = new AiChatMapper();
    const mapped = mapper.toModelsDiscoveryResponse(
      await aiService.discoverAvailableModels(),
    );

    const ollamaEntries = mapped.models.filter((m) => m.provider === 'ollama');
    const firstUnavailableIdx = ollamaEntries.findIndex((m) => !m.available);
    const lastAvailableIdx = ollamaEntries
      .map((m) => m.available)
      .lastIndexOf(true);

    expect(lastAvailableIdx).toBeGreaterThanOrEqual(2);
    expect(firstUnavailableIdx).toBeGreaterThan(lastAvailableIdx);
    expect(
      ollamaEntries.filter((m) => m.available).map((m) => m.model),
    ).toEqual(['gemma4:latest', 'gemma4:12b', 'gemma3:1b']);
  });

  it('blocks paid cloud providers when localOnly is true and applies per-tier custom model overrides in Auto mode', async () => {
    const mockOpenAi = {
      getChatCompletion: jest.fn().mockResolvedValue('{"reply":"OpenAI ok"}'),
    } as unknown as OpenAiProviderService;
    const mockGemini = {
      getChatCompletion: jest.fn().mockResolvedValue('{"reply":"Gemini ok"}'),
    } as unknown as GeminiProviderService;
    const mockOllama = {
      getChatCompletionWithMeta: jest
        .fn()
        .mockRejectedValueOnce(new Error('Mac offline'))
        .mockResolvedValueOnce({
          text: '{"reply":"Mac custom ok"}',
          modelUsed: 'qwen3:8b',
        }),
    } as unknown as OllamaProviderService;

    const aiService = new AiService(mockOllama, mockGemini, mockOpenAi);

    // Local Only ON + Mac offline -> NEVER calls OpenAI or Gemini
    await expect(
      aiService.getAiChatCompletion(
        'sys',
        [],
        'Hello',
        'auto',
        undefined,
        ['on_device', 'ollama', 'openai', 'gemini'],
        { localOnly: true, tierModels: { ollama: 'qwen3:8b' } },
      ),
    ).rejects.toThrow(/Local Only mode is enabled/i);
    expect(mockOpenAi.getChatCompletion).not.toHaveBeenCalled();
    expect(mockGemini.getChatCompletion).not.toHaveBeenCalled();

    // Local Only ON + Mac online -> passes custom tier model 'qwen3:8b'
    const macReply = await aiService.getAiChatCompletion(
      'sys',
      [],
      'Hello',
      'auto',
      undefined,
      ['on_device', 'ollama', 'openai', 'gemini'],
      { localOnly: true, tierModels: { ollama: 'qwen3:8b' } },
    );
    expect(macReply.providerUsed).toBe('ollama');
    expect(macReply.modelUsed).toBe('qwen3:8b');
    expect(mockOllama.getChatCompletionWithMeta).toHaveBeenLastCalledWith(
      'sys',
      [],
      'Hello',
      'qwen3:8b',
    );

    // Local Only OFF -> passes custom OpenAI tier model 'gpt-5.4-pro'
    const openAiReply = await aiService.getAiChatCompletion(
      'sys',
      [],
      'Hello',
      'auto',
      undefined,
      ['openai', 'gemini', 'ollama', 'on_device'],
      { localOnly: false, tierModels: { openai: 'gpt-5.4-pro' } },
    );
    expect(openAiReply.providerUsed).toBe('openai');
    expect(openAiReply.modelUsed).toBe('gpt-5.4-pro');
    expect(mockOpenAi.getChatCompletion).toHaveBeenCalledWith(
      'sys',
      [],
      'Hello',
      'gpt-5.4-pro',
    );
  });
});
