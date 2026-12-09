import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { extractServerExecutableProviders } from 'src/ai/core/models';
import { AiChatMapper } from 'src/ai/mappers/ai-chat.mapper';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiActionRouter } from 'src/ai/services/action-router.service';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiService } from 'src/ai/services/ai.service';
import { AiToolExecutorService } from 'src/ai/services/ai-tool-executor.service';
import { AiToolRegistry } from 'src/ai/services/tool-registry.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { GeminiProviderService } from 'src/ai/providers/gemini-provider.service';
import { OllamaProviderService } from 'src/ai/providers/ollama-provider.service';
import { OpenAiProviderService } from 'src/ai/providers/openai-provider.service';

describe('Phase 13, Milestone 13.3 — On-Device Context, Interpretation & Strict Segment Routing', () => {
  describe('extractServerExecutableProviders (strictProviderOrder)', () => {
    it('executes strictly the requested server segment without auto-appending paid cloud providers', () => {
      // Mac First Segment 1: only Ollama — must NEVER auto-append OpenAI or Gemini
      expect(
        extractServerExecutableProviders(['ollama'], undefined, false, true),
      ).toEqual(['ollama']);

      // Cloud Safety Net Segment 3: OpenAI -> Gemini only
      expect(
        extractServerExecutableProviders(
          ['openai', 'gemini'],
          undefined,
          false,
          true,
        ),
      ).toEqual(['openai', 'gemini']);

      // Local Only strips paid cloud even in strict mode
      expect(
        extractServerExecutableProviders(
          ['openai', 'gemini'],
          undefined,
          true,
          true,
        ),
      ).toEqual([]);

      // Client-only segment produces empty server list
      expect(
        extractServerExecutableProviders(['on_device'], undefined, false, true),
      ).toEqual([]);
    });

    it('keeps default non-strict auto-append behavior for legacy callers', () => {
      expect(extractServerExecutableProviders(['ollama'])).toEqual([
        'ollama',
        'openai',
        'gemini',
      ]);
    });
  });

  describe('AiService strict segment execution (Mac First -> Phone -> Cloud)', () => {
    it('fails cleanly when Mac Ollama segment fails under strictProviderOrder without calling paid cloud', async () => {
      const mockOllama = {
        getChatCompletionWithMeta: jest
          .fn()
          .mockRejectedValue(new Error('Ollama host unreachable')),
        getCompletionWithMeta: jest.fn(),
        discoverStatus: jest.fn(),
      };
      const mockOpenAi = {
        getChatCompletion: jest.fn().mockResolvedValue('{"reply":"OpenAI"}'),
        getCompletion: jest.fn(),
      };
      const mockGemini = {
        getChatCompletion: jest.fn().mockResolvedValue('{"reply":"Gemini"}'),
        getCompletion: jest.fn(),
      };

      const aiService = new AiService(
        mockOllama as unknown as OllamaProviderService,
        mockGemini as unknown as GeminiProviderService,
        mockOpenAi as unknown as OpenAiProviderService,
      );

      await expect(
        aiService.getAiChatCompletion(
          'sys',
          [],
          'What is my Safe to Spend?',
          'auto',
          'default',
          ['ollama'],
          { strictProviderOrder: true, localOnly: false },
        ),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(mockOllama.getChatCompletionWithMeta).toHaveBeenCalledTimes(1);
      expect(mockOpenAi.getChatCompletion).not.toHaveBeenCalled();
      expect(mockGemini.getChatCompletion).not.toHaveBeenCalled();
    });
  });

  describe('AiChatService.buildLocalContext & interpretLocalResponse', () => {
    let service: AiChatService;

    const mockAiService = {
      getAiChatCompletion: jest.fn(),
      discoverAvailableModels: jest.fn(),
    };

    const mockAiChatRepository = {
      getUser: jest
        .fn()
        .mockResolvedValue({ id: 'edu-user-1', email: 'edu@example.com' }),
    };

    const mockAiToolExecutor = {
      preloadCoreContext: jest.fn(),
      executeReadTool: jest.fn(),
      executeConfirmedAction: jest.fn(),
    };

    beforeEach(async () => {
      jest.clearAllMocks();

      mockAiToolExecutor.preloadCoreContext.mockImplementation(
        (fetchedState: Record<string, unknown>) => {
          fetchedState.household = {
            loaded: true,
            data: {
              status: null,
              profile: {
                ai_provider_order: ['on_device', 'ollama', 'openai', 'gemini'],
                ai_local_only: true,
                ai_tier_models: { on_device: 'aicore:full' },
              },
              jointTopUp: null,
            },
          };
          fetchedState.accounts = {
            loaded: true,
            data: [
              {
                id: 'acc-hsbc-1',
                name: 'HSBC Main',
                type: 'checking',
                balance: 1450.25,
                is_joint: false,
              },
            ],
          };
          fetchedState.categories = {
            loaded: true,
            data: [
              { id: 'cat-groceries-1', name: 'Groceries', type: 'expense' },
            ],
          };
          return Promise.resolve([
            { id: 'edu-user-1', display_name: 'Eduardo' },
          ]);
        },
      );

      mockAiToolExecutor.executeReadTool.mockImplementation(
        (action: { type: string }, fetchedState: Record<string, unknown>) => {
          if (action.type === 'get_dashboard_summary') {
            fetchedState.dashboardSummary = {
              loaded: true,
              data: {
                safeToSpendToday: 420.5,
                safe_to_spend_today: 420.5,
              },
            };
            return Promise.resolve(true);
          }
          if (action.type === 'get_debts') {
            fetchedState.debts = {
              loaded: true,
              data: [
                {
                  id: 'debt-1',
                  creditor: 'Barclaycard',
                  outstanding_balance: 500,
                },
              ],
            };
            return Promise.resolve(true);
          }
          return Promise.resolve(false);
        },
      );

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AiChatService,
          AiToolRegistry,
          AiActionRouter,
          AiChatMapper,
          { provide: AiService, useValue: mockAiService },
          { provide: AiChatRepository, useValue: mockAiChatRepository },
          { provide: AccountsRepository, useValue: {} },
          { provide: AiToolExecutorService, useValue: mockAiToolExecutor },
        ],
      }).compile();

      service = module.get<AiChatService>(AiChatService);
    });

    it('buildLocalContext preloads core + dashboard summary, ignores mutation tools, and makes zero LLM calls', async () => {
      const result = await service.buildLocalContext(
        {
          includeDashboardSummary: true,
          requestedTools: [
            { type: 'get_debts', parameters: { view: 'personal' } },
            // Mutation attempt MUST be ignored strictly
            { type: 'delete_account', parameters: { id: 'acc-hsbc-1' } },
          ],
        },
        { id: 'edu-user-1', email: 'edu@example.com' },
      );

      expect(mockAiService.getAiChatCompletion).not.toHaveBeenCalled();
      expect(mockAiToolExecutor.executeConfirmedAction).not.toHaveBeenCalled();
      expect(result.loadedTools).toEqual([
        'get_dashboard_summary',
        'get_debts',
      ]);
      expect(result.localOnly).toBe(true);
      expect(result.aiProviderOrder).toEqual([
        'on_device',
        'ollama',
        'openai',
        'gemini',
      ]);
      expect(result.aiTierModels).toEqual({ on_device: 'aicore:full' });
      expect(result.systemPrompt).toContain('HSBC Main');
      expect(result.systemPrompt).toContain('acc-hsbc-1');
      expect(result.systemPrompt).toContain('420.5');
    });

    it('interpretLocalResponse executes read tools and returns needs_tool_followup with refreshed prompt', async () => {
      const result = await service.interpretLocalResponse(
        {
          rawResponse: JSON.stringify({
            reply: 'Checking your debts now.',
            actions: [{ type: 'get_debts', parameters: { view: 'personal' } }],
          }),
          providerUsed: 'on_device',
          modelUsed: 'Gemini Nano 4 Full [TPU]',
        },
        { id: 'edu-user-1', email: 'edu@example.com' },
      );

      expect(result.status).toBe('needs_tool_followup');
      expect(result.executedTools).toEqual([
        { type: 'get_debts', parameters: { view: 'personal' } },
      ]);
      expect(result.systemPrompt).toContain('Barclaycard');
      expect(result.toolSummaryMessage).toContain('GBP');
    });

    it('interpretLocalResponse intercepts 100% of mutations into editable AiActionDraft with zero silent DB writes', async () => {
      const result = await service.interpretLocalResponse(
        {
          rawResponse: JSON.stringify({
            reply: 'I prepared your £42.50 Tesco groceries expense.',
            actions: [
              {
                type: 'create_transaction',
                parameters: {
                  amount: 42.5,
                  type: 'expense',
                  account_name: 'HSBC Main',
                  category_name: 'Groceries',
                  note: 'Tesco weekly shop',
                },
              },
            ],
          }),
          providerUsed: 'on_device',
          modelUsed: 'Gemma 4 E4B (Phone)',
        },
        { id: 'edu-user-1', email: 'edu@example.com' },
      );

      expect(result.status).toBe('final');
      expect(mockAiToolExecutor.executeConfirmedAction).not.toHaveBeenCalled();
      expect(result.response?.providerUsed).toBe('on_device');
      expect(result.response?.modelUsed).toBe('Gemma 4 E4B (Phone)');
      const draft = result.response?.draft as Record<string, unknown>;
      expect(draft).toBeDefined();
      expect(draft.actionType).toBe('create_transaction');
      expect(draft.needsConfirmation).toBe(true);
      expect(draft.accountId).toBe('acc-hsbc-1');
      expect(draft.categoryId).toBe('cat-groceries-1');
    });

    it('interpretLocalResponse tolerates key drift and strips ghost confirm text when no draft is present', async () => {
      const result = await service.interpretLocalResponse(
        {
          rawResponse: JSON.stringify({
            response:
              'Your Safe to Spend today is £420.50. Please review the details below and tap Confirm to proceed.',
          }),
          providerUsed: 'on_device',
          modelUsed: 'Gemma 4 E2B (Phone)',
        },
        { id: 'edu-user-1', email: 'edu@example.com' },
      );

      expect(result.status).toBe('final');
      expect(result.response?.draft).toBeUndefined();
      expect(String(result.response?.reply)).toContain('£420.50');
      expect(String(result.response?.reply).toLowerCase()).not.toContain(
        'tap confirm',
      );
      expect(result.response?.providerUsed).toBe('on_device');
      expect(result.response?.modelUsed).toBe('Gemma 4 E2B (Phone)');
    });
  });
});
