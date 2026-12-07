import { Test, TestingModule } from '@nestjs/testing';
import { CategoriesService } from '../src/services/categories/categories.service';
import { CategoriesRepository } from '../src/repositories/categories/categories.repository';
import { TransactionsService } from '../src/services/transactions/transactions.service';
import { TransactionsRepository } from '../src/repositories/transactions/transactions.repository';
import { SupabaseService } from '../src/db/supabase.service';
describe('Money Hub Services (Unit)', () => {
  let categoriesService: CategoriesService;
  let categoriesRepository: CategoriesRepository;
  let transactionsService: TransactionsService;
  let transactionsRepository: TransactionsRepository;

  const mockSupabaseService = {
    getClient: jest.fn().mockReturnValue({
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      single: jest
        .fn()
        .mockReturnValue({ error: null, data: { id: '123', name: 'Mock' } }),
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        CategoriesRepository,
        TransactionsService,
        TransactionsRepository,
        { provide: SupabaseService, useValue: mockSupabaseService },
      ],
    }).compile();

    categoriesService = module.get<CategoriesService>(CategoriesService);
    categoriesRepository =
      module.get<CategoriesRepository>(CategoriesRepository);
    transactionsService = module.get<TransactionsService>(TransactionsService);
    transactionsRepository = module.get<TransactionsRepository>(
      TransactionsRepository,
    );
  });
  describe('Categories Service', () => {
    it('should call update and return the updated category', async () => {
      const spy = jest
        .spyOn(categoriesRepository, 'update')
        .mockResolvedValue({ id: 'cat-1', name: 'New Name' });
      const result = await categoriesService.update(
        'cat-1',
        { name: 'New Name' },
        'user-1',
      );
      expect(spy).toHaveBeenCalledWith('cat-1', { name: 'New Name' }, 'user-1');
      expect(result).toEqual({ id: 'cat-1', name: 'New Name' });
    });

    it('should call delete and return success', async () => {
      const spy = jest
        .spyOn(categoriesRepository, 'delete')
        .mockResolvedValue({ success: true });
      const result = await categoriesService.delete('cat-1', 'user-1');
      expect(spy).toHaveBeenCalledWith('cat-1', 'user-1');
      expect(result).toEqual({ success: true });
    });
  });

  describe('Transactions Service (Recurring Bills)', () => {
    it('should call getRecurring and return a list of bills', async () => {
      const spy = jest
        .spyOn(transactionsRepository, 'getRecurring')
        .mockResolvedValue([{ id: 'bill-1', amount: 100 }]);
      const result = await transactionsService.getRecurring('user-1');
      expect(spy).toHaveBeenCalledWith('user-1');
      expect(result).toEqual([{ id: 'bill-1', amount: 100 }]);
    });

    it('should call createRecurring and return the created bill', async () => {
      const spy = jest
        .spyOn(transactionsRepository, 'createRecurring')
        .mockResolvedValue({ id: 'bill-1', amount: 100 });
      const result = await transactionsService.createRecurring(
        { amount: 100 },
        'user-1',
      );
      expect(spy).toHaveBeenCalledWith({ amount: 100 }, 'user-1');
      expect(result).toEqual({ id: 'bill-1', amount: 100 });
    });

    it('should call deleteRecurring and return success', async () => {
      const spy = jest
        .spyOn(transactionsRepository, 'deleteRecurring')
        .mockResolvedValue({ success: true });
      const result = await transactionsService.deleteRecurring(
        'bill-1',
        'user-1',
      );
      expect(spy).toHaveBeenCalledWith('bill-1', 'user-1');
      expect(result).toEqual({ success: true });
    });
  });
});
