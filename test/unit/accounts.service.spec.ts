import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from 'src/services/accounts/accounts.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';

describe('AccountsService', () => {
  let service: AccountsService;
  let repository: AccountsRepository;

  const mockAccountsRepository = {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountsService,
        {
          provide: AccountsRepository,
          useValue: mockAccountsRepository,
        },
      ],
    }).compile();

    service = module.get<AccountsService>(AccountsService);
    repository = module.get<AccountsRepository>(AccountsRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAll', () => {
    it('should return all accounts', async () => {
      const mockResult = [
        { id: 'acc-1', name: 'Main Checking', balance: 5000 },
      ];
      mockAccountsRepository.getAll.mockResolvedValue(mockResult);

      const result = await service.getAll();
      expect(repository.getAll).toHaveBeenCalled();
      expect(result).toEqual(mockResult);
    });
  });

  describe('create', () => {
    it('should create a new account', async () => {
      const body = { name: 'Savings', balance: 1000 };
      const mockResult = {
        id: 'acc-2',
        name: 'Savings',
        balance: 1000,
        user_id: 'user-1',
      };
      mockAccountsRepository.create.mockResolvedValue(mockResult);

      const result = await service.create(body, 'user-1');
      expect(repository.create).toHaveBeenCalledWith(body, 'user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('update', () => {
    it('should update an account', async () => {
      const body = { name: 'Main Checking Edited' };
      const mockResult = {
        id: 'acc-1',
        name: 'Main Checking Edited',
        balance: 5000,
        user_id: 'user-1',
      };
      mockAccountsRepository.update.mockResolvedValue(mockResult);

      const result = await service.update('acc-1', body, 'user-1');
      expect(repository.update).toHaveBeenCalledWith('acc-1', body, 'user-1');
      expect(result).toEqual(mockResult);
    });
  });

  describe('delete', () => {
    it('should delete an account', async () => {
      const mockResult = { success: true };
      mockAccountsRepository.delete.mockResolvedValue(mockResult);

      const result = await service.delete('acc-1', 'user-1');
      expect(repository.delete).toHaveBeenCalledWith('acc-1', 'user-1');
      expect(result).toEqual(mockResult);
    });
  });
});
