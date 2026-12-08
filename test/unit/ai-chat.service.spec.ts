import { Test, TestingModule } from '@nestjs/testing';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiService } from 'src/ai/services/ai.service';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiToolRegistry } from 'src/ai/services/tool-registry.service';
import { AiActionRouter } from 'src/ai/services/action-router.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';

describe('AiChatService', () => {
  let service: AiChatService;
  let aiService: AiService;
  let repository: AiChatRepository;

  const mockAiService = {
    getAiChatCompletion: jest.fn(),
  };

  const mockAiChatRepository = {
    getUser: jest.fn(),
    fetchAccounts: jest.fn(),
    fetchCategories: jest.fn(),
    fetchTransactions: jest.fn(),
    fetchBudgets: jest.fn(),
    fetchSavingGoals: jest.fn(),
    fetchRecurringBills: jest.fn(),
  };

  const mockAccountsRepository = {};

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiChatService,
        AiToolRegistry,
        AiActionRouter,
        {
          provide: AiService,
          useValue: mockAiService,
        },
        {
          provide: AiChatRepository,
          useValue: mockAiChatRepository,
        },
        {
          provide: AccountsRepository,
          useValue: mockAccountsRepository,
        },
      ],
    }).compile();

    service = module.get<AiChatService>(AiChatService);
    aiService = module.get<AiService>(AiService);
    repository = module.get<AiChatRepository>(AiChatRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('cleanAndParseJson', () => {
    it('should parse clean JSON', () => {
      const text = '{"reply": "hello", "actions": []}';
      const result = (service as any).cleanAndParseJson(text);
      expect(result).toEqual({ reply: 'hello', actions: [] });
    });

    it('should parse JSON wrapped in markdown codeblocks', () => {
      const text = '```json\n{"reply": "hello", "actions": []}\n```';
      const result = (service as any).cleanAndParseJson(text);
      expect(result).toEqual({ reply: 'hello', actions: [] });
    });

    it('should extract JSON from surrounding text', () => {
      const text =
        'Here is the response: {"reply": "hello", "actions": []} hope that helps!';
      const result = (service as any).cleanAndParseJson(text);
      expect(result).toEqual({ reply: 'hello', actions: [] });
    });
  });

  describe('mapActionToDraft', () => {
    it('should map create_transaction action to a draft', () => {
      const action = {
        type: 'create_transaction',
        parameters: {
          amount: 25.5,
          type: 'expense',
          category_name: 'Groceries',
          note: 'Tesco purchase',
          scope: 'shared',
        },
      };

      const fetchedState = {
        accounts: {
          loaded: true,
          data: [{ id: 'acc-1', name: 'Main', type: 'checking', balance: 100 }],
        },
        categories: {
          loaded: true,
          data: [{ id: 'cat-1', name: 'Groceries', type: 'expense' }],
        },
        recentTransactions: { loaded: false, data: null },
        budgets: { loaded: false, data: null },
        recurringBills: { loaded: false, data: null },
        savingGoals: { loaded: false, data: null },
      };

      const result = (service as any).mapActionToDraft(action, fetchedState);
      expect(result).toMatchObject({
        actionType: 'create_transaction',
        domain: 'transactions',
        riskLevel: 'normal',
        amount: 25.5,
        description: 'Tesco purchase',
        categoryName: 'Groceries',
        categoryId: 'cat-1',
        accountId: 'acc-1',
        type: 'expense',
        scope: 'shared',
        confidence: 0.95,
        needsConfirmation: true,
      });
      expect(result.payerId).toBeUndefined();
      expect(result.allocatedUserId).toBeUndefined();
      expect(result.allocationMode).toBeUndefined();
    });

    it('should fallback correctly if categories or accounts are not loaded', () => {
      const action = {
        type: 'create_transaction',
        parameters: {
          amount: 10,
          type: 'income',
          category_name: 'Salary',
          note: 'Monthly pay',
        },
      };

      const fetchedState = {
        accounts: { loaded: false, data: null },
        categories: { loaded: false, data: null },
        recentTransactions: { loaded: false, data: null },
        budgets: { loaded: false, data: null },
        recurringBills: { loaded: false, data: null },
        savingGoals: { loaded: false, data: null },
      };

      const result = (service as any).mapActionToDraft(action, fetchedState);
      expect(result).toMatchObject({
        actionType: 'create_transaction',
        domain: 'transactions',
        riskLevel: 'normal',
        amount: 10,
        description: 'Monthly pay',
        categoryName: 'Salary',
        type: 'income',
        scope: 'household',
        confidence: 0.95,
        needsConfirmation: true,
      });
      expect(result.categoryId).toBeUndefined();
      expect(result.accountId).toBeUndefined();
      expect(result.payerId).toBeUndefined();
      expect(result.allocatedUserId).toBeUndefined();
      expect(result.allocationMode).toBeUndefined();
    });

    it('should map create_account action to a draft', () => {
      const action = {
        type: 'create_account',
        parameters: {
          name: 'HSBC',
          type: 'bank',
          balance: 100,
        },
      };

      const fetchedState = {
        accounts: { loaded: false, data: null },
        categories: { loaded: false, data: null },
        recentTransactions: { loaded: false, data: null },
        budgets: { loaded: false, data: null },
        recurringBills: { loaded: false, data: null },
        savingGoals: { loaded: false, data: null },
      };

      const result = (service as any).mapActionToDraft(action, fetchedState);
      expect(result).toMatchObject({
        actionType: 'create_account',
        domain: 'accounts',
        riskLevel: 'normal',
        type: 'create_account',
        name: 'HSBC',
        account_type: 'bank',
        balance: 100,
        confidence: 0.95,
        needsConfirmation: true,
      });
    });
  });
});
