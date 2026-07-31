import { Test, TestingModule } from '@nestjs/testing';
import { TransactionsService } from 'src/services/transactions.service';
import { TransactionsRepository } from 'src/repositories/transactions.repository';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let repository: TransactionsRepository;

  const mockTransactionsRepository = {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    getRecurring: jest.fn(),
    createRecurring: jest.fn(),
    deleteRecurring: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        {
          provide: TransactionsRepository,
          useValue: mockTransactionsRepository,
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
    it('should create a new transaction', async () => {
      const body = { amount: 150 };
      const mockResult = { id: 'tx-2', amount: 150, user_id: 'user-1' };
      mockTransactionsRepository.create.mockResolvedValue(mockResult);

      const result = await service.create(body, 'user-1');
      expect(repository.create).toHaveBeenCalledWith(body, 'user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('update', () => {
    it('should update a transaction', async () => {
      const body = { amount: 200 };
      const mockResult = { id: 'tx-1', amount: 200, user_id: 'user-1' };
      mockTransactionsRepository.update.mockResolvedValue(mockResult);

      const result = await service.update('tx-1', body, 'user-1');
      expect(repository.update).toHaveBeenCalledWith('tx-1', body, 'user-1');
      expect(result).toEqual(mockResult);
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
