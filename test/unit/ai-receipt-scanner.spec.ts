import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AiChatMapper } from 'src/ai/mappers/ai-chat.mapper';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiActionRouter } from 'src/ai/services/action-router.service';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiService } from 'src/ai/services/ai.service';
import { AiToolExecutorService } from 'src/ai/services/ai-tool-executor.service';
import { AiToolRegistry } from 'src/ai/services/tool-registry.service';
import { GeminiProviderService } from 'src/ai/providers/gemini-provider.service';
import { OllamaProviderService } from 'src/ai/providers/ollama-provider.service';
import { OpenAiProviderService } from 'src/ai/providers/openai-provider.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';

describe('Phase 13, Milestone 13.4 — Multimodal Receipt Photo Scanner', () => {
  describe('AiService.getAiVisionCompletion fallback & Local Only guard', () => {
    it('falls back from Mac Ollama vision -> Gemini 3.8 Flash vision -> OpenAI vision cleanly', async () => {
      const mockOllama = {
        getVisionCompletionWithMeta: jest
          .fn()
          .mockRejectedValue(new Error('Mac Ollama unreachable')),
      };
      const mockGemini = {
        getVisionCompletion: jest
          .fn()
          .mockResolvedValue('{"merchant":"Tesco Express","amount":5.55}'),
      };
      const mockOpenAi = {
        getVisionCompletion: jest.fn(),
      };

      const aiService = new AiService(
        mockOllama as unknown as OllamaProviderService,
        mockGemini as unknown as GeminiProviderService,
        mockOpenAi as unknown as OpenAiProviderService,
      );

      const result = await aiService.getAiVisionCompletion(
        'sys',
        'scan receipt',
        'ZmFrZQ==',
        'image/png',
        'auto',
        'default',
        ['ollama', 'gemini', 'openai'],
      );

      expect(mockOllama.getVisionCompletionWithMeta).toHaveBeenCalledTimes(1);
      expect(mockGemini.getVisionCompletion).toHaveBeenCalledTimes(1);
      expect(mockOpenAi.getVisionCompletion).not.toHaveBeenCalled();
      expect(result.providerUsed).toBe('gemini');
      expect(result.modelUsed).toBe('gemini-3.8-flash');
    });

    it('blocks paid cloud vision with HTTP 503 when Local Only mode is enabled', async () => {
      const mockOllama = {
        getVisionCompletionWithMeta: jest
          .fn()
          .mockRejectedValue(new Error('Mac offline')),
      };
      const mockGemini = { getVisionCompletion: jest.fn() };
      const mockOpenAi = { getVisionCompletion: jest.fn() };

      const aiService = new AiService(
        mockOllama as unknown as OllamaProviderService,
        mockGemini as unknown as GeminiProviderService,
        mockOpenAi as unknown as OpenAiProviderService,
      );

      await expect(
        aiService.getAiVisionCompletion(
          'sys',
          'scan receipt',
          'ZmFrZQ==',
          'image/jpeg',
          'auto',
          'default',
          ['ollama', 'gemini', 'openai'],
          { localOnly: true },
        ),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(mockGemini.getVisionCompletion).not.toHaveBeenCalled();
      expect(mockOpenAi.getVisionCompletion).not.toHaveBeenCalled();
    });
  });

  describe('AiChatService.scanReceipt', () => {
    let service: AiChatService;

    const mockAiService = {
      getAiChatCompletion: jest.fn(),
      getAiVisionCompletion: jest.fn(),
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
                ai_provider_order: ['on_device', 'ollama', 'gemini', 'openai'],
                ai_local_only: false,
                ai_tier_models: {},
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
              { id: 'cat-dining-1', name: 'Dining Out', type: 'expense' },
            ],
          };
          return Promise.resolve([
            { id: 'edu-user-1', display_name: 'Eduardo' },
            { id: 'mon-user-2', display_name: 'Monica' },
          ]);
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

    it('rejects empty receipt scan requests with 400 BadRequestException', async () => {
      await expect(
        service.scanReceipt({}, { id: 'edu-user-1', email: 'edu@example.com' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('builds a UUID-resolved TransactionDraft from zero-upload on-device rawExtractionJson with UK date normalization and 50/50 couple split', async () => {
      const result = await service.scanReceipt(
        {
          rawExtractionJson: JSON.stringify({
            merchant: 'Tesco Express',
            amount: '£5.55',
            date: '09/12/2026',
            categoryName: 'Groceries',
            accountName: 'HSBC Main',
            lineItemsSummary: 'Meal Deal £3.90, Milk £1.65',
            confidence: 0.94,
          }),
          note: 'Split 50/50 with Monica',
          providerUsed: 'on_device',
          modelUsed: 'Gemini Nano 4 Full [TPU]',
        },
        { id: 'edu-user-1', email: 'edu@example.com' },
      );

      expect(mockAiService.getAiVisionCompletion).not.toHaveBeenCalled();
      expect(mockAiToolExecutor.executeConfirmedAction).not.toHaveBeenCalled();
      expect(result.providerUsed).toBe('on_device');
      expect(result.modelUsed).toBe('Gemini Nano 4 Full [TPU]');
      expect(result.extraction).toEqual({
        merchant: 'Tesco Express',
        amount: 5.55,
        date: '2026-12-09',
        categoryName: 'Groceries',
        lineItemsSummary: 'Meal Deal £3.90, Milk £1.65',
        confidence: 0.94,
      });
      expect(result.draft.actionType).toBe('create_transaction');
      expect(result.draft.needsConfirmation).toBe(true);
      expect(result.draft.accountId).toBe('acc-hsbc-1');
      expect(result.draft.categoryId).toBe('cat-groceries-1');
      const payload = result.draft.payload as Record<string, unknown>;
      expect(payload.allocation_mode).toBe('equal_split');
      expect(payload.responsibility_type).toBe('reimbursable_split');
    });

    it('scans base64 image via AiService.getAiVisionCompletion when rawExtractionJson is absent', async () => {
      mockAiService.getAiVisionCompletion.mockResolvedValueOnce({
        responseText: JSON.stringify({
          merchant: 'Pret A Manger',
          amount: 8.2,
          date: '2026-12-09',
          categoryName: 'Dining Out',
          lineItemsSummary: 'Latte, Chicken Baguette',
          confidence: 0.91,
        }),
        providerUsed: 'gemini',
        modelUsed: 'gemini-3.8-flash',
      });

      const result = await service.scanReceipt(
        {
          imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
          mimeType: 'image/png',
          provider: 'auto',
        },
        { id: 'edu-user-1', email: 'edu@example.com' },
      );

      expect(mockAiService.getAiVisionCompletion).toHaveBeenCalledTimes(1);
      expect(result.providerUsed).toBe('gemini');
      expect(result.modelUsed).toBe('gemini-3.8-flash');
      expect(result.extraction.merchant).toBe('Pret A Manger');
      expect(result.extraction.amount).toBe(8.2);
      expect(result.draft.categoryId).toBe('cat-dining-1');
      expect(result.reply).toContain('£8.20');
    });
  });
});
