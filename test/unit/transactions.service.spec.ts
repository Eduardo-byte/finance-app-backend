import { Test, TestingModule } from '@nestjs/testing';
import { TransactionsService } from 'src/services/transactions.service';
import { TransactionsRepository } from 'src/repositories/transactions.repository';
import { UserRepository } from 'src/repositories/user.repository';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let repository: TransactionsRepository;

  const mockTransactionsRepository = {
    getAll: jest.fn(),
    findById: jest.fn(),
    findAccountSummaryById: jest.fn(),
    fetchAllocations: jest.fn(),
    replaceTransactionAllocations: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    getRecurring: jest.fn(),
    createRecurring: jest.fn(),
    deleteRecurring: jest.fn(),
  };

  const mockUserRepository = {
    fetchHouseholdId: jest.fn().mockResolvedValue('household-1'),
    fetchHouseholdMembers: jest.fn().mockResolvedValue(['user-1']),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        {
          provide: TransactionsRepository,
          useValue: mockTransactionsRepository,
        },
        {
          provide: UserRepository,
          useValue: mockUserRepository,
        },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
    repository = module.get<TransactionsRepository>(TransactionsRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAll', () => {
    it('should return transactions filtered by month and year', async () => {
      const mockResult = [
        { id: 'tx-1', amount: 50, month: '06', year: '2026' },
      ];
      mockTransactionsRepository.getAll.mockResolvedValue(mockResult);

      const result = await service.getAll('06', '2026');
      expect(repository.getAll).toHaveBeenCalledWith({
        month: '06',
        year: '2026',
      });
      expect(result).toEqual(mockResult);
    });
  });

  describe('create', () => {
    it('should create a new transaction with created_by_id, paid_by_id, and allocations', async () => {
      const body = { account_id: 'acc-1', amount: 150, type: 'expense' };
      const mockResult = {
        id: 'tx-2',
        account_id: 'acc-1',
        amount: 150,
        type: 'expense',
        user_id: 'user-1',
        created_by_id: 'user-1',
        paid_by_id: 'user-1',
      };
      mockTransactionsRepository.findAccountSummaryById.mockResolvedValue({
        id: 'acc-1',
        user_id: 'user-1',
        is_joint: false,
      });
      mockTransactionsRepository.create.mockResolvedValue(mockResult);
      mockTransactionsRepository.replaceTransactionAllocations.mockResolvedValue(
        undefined,
      );

      const result = await service.create(body, 'user-1');
      expect(repository.create).toHaveBeenCalledWith(
        {
          account_id: 'acc-1',
          amount: 150,
          type: 'expense',
          paid_by_id: 'user-1',
          created_by_id: 'user-1',
        },
        'user-1',
      );
      expect(repository.replaceTransactionAllocations).toHaveBeenCalledWith(
        'tx-2',
        [{ user_id: 'user-1', amount_minor: 15000 }],
      );
      expect(result).toEqual({
        ...mockResult,
        allocations: [{ user_id: 'user-1', amount_minor: 15000 }],
      });
    });
  });

  describe('update', () => {
    it('should update a transaction and scale existing allocations when amount changes', async () => {
      const body = { amount: 200 };
      const mockExisting = {
        id: 'tx-1',
        account_id: 'acc-1',
        amount: 150,
        amount_minor: 15000,
        type: 'expense',
        user_id: 'user-1',
        paid_by_id: 'user-1',
        created_by_id: 'user-1',
      };
      const mockResult = { ...mockExisting, amount: 200 };
      mockTransactionsRepository.findById.mockResolvedValue(mockExisting);
      mockTransactionsRepository.findAccountSummaryById.mockResolvedValue({
        id: 'acc-1',
        user_id: 'user-1',
        is_joint: false,
      });
      mockTransactionsRepository.fetchAllocations.mockResolvedValue([
        { transaction_id: 'tx-1', user_id: 'user-1', amount_minor: 15000 },
      ]);
      mockTransactionsRepository.update.mockResolvedValue(mockResult);
      mockTransactionsRepository.replaceTransactionAllocations.mockResolvedValue(
        undefined,
      );

      const result = await service.update('tx-1', body, 'user-1');
      expect(repository.update).toHaveBeenCalledWith('tx-1', body, 'user-1');
      expect(repository.replaceTransactionAllocations).toHaveBeenCalledWith(
        'tx-1',
        [{ user_id: 'user-1', amount_minor: 20000 }],
      );
      expect(result).toEqual({
        ...mockResult,
        allocations: [{ user_id: 'user-1', amount_minor: 20000 }],
      });
    });
  });

  describe('delete', () => {
    it('should delete a transaction', async () => {
      const mockResult = { success: true };
      mockTransactionsRepository.delete.mockResolvedValue(mockResult);

      const result = await service.delete('tx-1', 'user-1');
      expect(repository.delete).toHaveBeenCalledWith('tx-1', 'user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('recurring bills', () => {
    it('should get recurring bills', async () => {
      const mockResult = [{ id: 'rec-1', name: 'Netflix' }];
      mockTransactionsRepository.getRecurring.mockResolvedValue(mockResult);

      const result = await service.getRecurring('user-1');
      expect(repository.getRecurring).toHaveBeenCalledWith('user-1');
      expect(result).toEqual(mockResult);
    });

    it('should create a recurring bill', async () => {
      const body = { name: 'Spotify', amount: 10 };
      const mockResult = {
        id: 'rec-2',
        name: 'Spotify',
        amount: 10,
        user_id: 'user-1',
      };
      mockTransactionsRepository.createRecurring.mockResolvedValue(mockResult);

      const result = await service.createRecurring(body, 'user-1');
      expect(repository.createRecurring).toHaveBeenCalledWith(body, 'user-1');
      expect(result).toEqual(mockResult);
    });

    it('should delete a recurring bill', async () => {
      const mockResult = { success: true };
      mockTransactionsRepository.deleteRecurring.mockResolvedValue(mockResult);

      const result = await service.deleteRecurring('rec-1', 'user-1');
      expect(repository.deleteRecurring).toHaveBeenCalledWith(
        'rec-1',
        'user-1',
      );
      expect(result).toEqual(mockResult);
    });
  });
});
