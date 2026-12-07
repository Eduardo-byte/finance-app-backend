import { Test, TestingModule } from '@nestjs/testing';
import { CategoriesService } from 'src/services/categories/categories.service';
import { CategoriesRepository } from 'src/repositories/categories/categories.repository';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let repository: CategoriesRepository;

  const mockCategoriesRepository = {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: CategoriesRepository,
          useValue: mockCategoriesRepository,
        },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
    repository = module.get<CategoriesRepository>(CategoriesRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAll', () => {
    it('should return all categories for a user', async () => {
      const mockResult = [{ id: '1', name: 'Food', user_id: 'user-1' }];
      mockCategoriesRepository.getAll.mockResolvedValue(mockResult);

      const result = await service.getAll('user-1');
      expect(repository.getAll).toHaveBeenCalledWith('user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('create', () => {
    it('should create a new category', async () => {
      const body = { name: 'Rent' };
      const mockResult = { id: '2', name: 'Rent', user_id: 'user-1' };
      mockCategoriesRepository.create.mockResolvedValue(mockResult);

      const result = await service.create(body, 'user-1');
      expect(repository.create).toHaveBeenCalledWith(body, 'user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('update', () => {
    it('should update an existing category', async () => {
      const body = { name: 'Food & Drinks' };
      const mockResult = { id: '1', name: 'Food & Drinks', user_id: 'user-1' };
      mockCategoriesRepository.update.mockResolvedValue(mockResult);

      const result = await service.update('1', body, 'user-1');
      expect(repository.update).toHaveBeenCalledWith('1', body, 'user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('delete', () => {
    it('should delete a category', async () => {
      const mockResult = { success: true };
      mockCategoriesRepository.delete.mockResolvedValue(mockResult);

      const result = await service.delete('1', 'user-1');
      expect(repository.delete).toHaveBeenCalledWith('1', 'user-1');
      expect(result).toEqual(mockResult);
    });
  });
});
