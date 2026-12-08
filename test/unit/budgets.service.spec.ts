import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { BudgetsService } from 'src/services/budgets/budgets.service';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';

describe('BudgetsService', () => {
  let service: BudgetsService;
  let repository: BudgetsRepository;

  const mockBudgetsRepository = {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BudgetsService,
        {
          provide: BudgetsRepository,
          useValue: mockBudgetsRepository,
        },
      ],
    }).compile();

    service = module.get<BudgetsService>(BudgetsService);
    repository = module.get<BudgetsRepository>(BudgetsRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAll', () => {
    it('should return all budgets for a user', async () => {
      const mockResult = [
        { id: 'bud-1', category_id: 'cat-1', amount: 500, user_id: 'user-1' },
      ];
      mockBudgetsRepository.getAll.mockResolvedValue(mockResult);

      const result = await service.getAll('user-1');
      expect(repository.getAll).toHaveBeenCalledWith('user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('create', () => {
    it('should create a new budget', async () => {
      const body = { category_id: 'cat-1', amount: 500 };
      const mockResult = {
        id: 'bud-1',
        category_id: 'cat-1',
        amount: 500,
        user_id: 'user-1',
      };
      mockBudgetsRepository.create.mockResolvedValue(mockResult);

      const result = await service.create(body, 'user-1');
      expect(repository.create).toHaveBeenCalledWith(body, 'user-1');
      expect(result).toEqual(mockResult);
    });

    it('maps Postgres 23505 duplicate budget violations to a friendly 409 ConflictException', async () => {
      mockBudgetsRepository.create.mockRejectedValueOnce({
        code: '23505',
        message: 'duplicate key value violates unique constraint',
      });

      await expect(
        service.create(
          { category_id: 'cat-1', amount: 300, month: 12, year: 2026 },
          'user-1',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('should update a budget amount', async () => {
      const mockResult = {
        id: 'bud-1',
        category_id: 'cat-1',
        amount: 600,
        user_id: 'user-1',
      };
      mockBudgetsRepository.update.mockResolvedValue(mockResult);

      const result = await service.update('bud-1', 600, 'user-1');
      expect(repository.update).toHaveBeenCalledWith('bud-1', 600, 'user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('delete', () => {
    it('should delete a budget', async () => {
      const mockResult = { success: true };
      mockBudgetsRepository.delete.mockResolvedValue(mockResult);

      const result = await service.delete('bud-1', 'user-1');
      expect(repository.delete).toHaveBeenCalledWith('bud-1', 'user-1');
      expect(result).toEqual(mockResult);
    });
  });
});
