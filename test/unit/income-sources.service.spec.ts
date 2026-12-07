import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { UserRepository } from 'src/repositories/user/user.repository';
import { IncomeSourcesService } from 'src/services/income-sources/income-sources.service';
import { UserService } from 'src/services/user/user.service';

describe('IncomeSourcesService, Profile Preferences & Migration (Milestone 4.1)', () => {
  const EDUARDO_ID = 'eduardo-uuid';
  const HSBC_ID = 'acc-hsbc';

  describe('SQL Migration Assertions (20261201143500)', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/20261201143500_income_sources_and_payday_cycle_preferences.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    it('adds payday_weekend_adjustment & reporting_cycle_mode to public.profiles with CHECK constraints', () => {
      expect(sql).toContain(
        "ADD COLUMN IF NOT EXISTS payday_weekend_adjustment TEXT NOT NULL DEFAULT 'none'",
      );
      expect(sql).toContain(
        "ADD COLUMN IF NOT EXISTS reporting_cycle_mode TEXT NOT NULL DEFAULT 'payday'",
      );
      expect(sql).toContain(
        "CHECK (payday_weekend_adjustment IN ('none', 'previous_working_day', 'next_working_day'))",
      );
      expect(sql).toContain(
        "CHECK (reporting_cycle_mode IN ('payday', 'calendar'))",
      );
    });

    it('creates public.income_sources with strict partner-privacy RLS and account access checks', () => {
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.income_sources');
      expect(sql).toContain(
        'expected_amount_minor BIGINT NOT NULL CHECK (expected_amount_minor > 0)',
      );
      expect(sql).toContain(
        'is_household_visible BOOLEAN NOT NULL DEFAULT false',
      );
      expect(sql).toContain(
        'ALTER TABLE public.income_sources ENABLE ROW LEVEL SECURITY;',
      );
      expect(sql).toContain('is_household_visible = true');
      expect(sql).toContain(
        'public.can_access_account(account_id, auth.uid())',
      );
    });
  });

  describe('IncomeSourcesService CRUD & Cycle Preview', () => {
    let service: IncomeSourcesService;

    const mockIncomeRepo = {
      getAll: jest.fn(),
      findById: jest.fn(),
      findAccessibleAccount: jest.fn(),
      clearPrimaryForUser: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const mockUserRepo = {
      fetchUserProfile: jest.fn(),
      getProfile: jest.fn(),
      updateProfile: jest.fn(),
    };

    beforeEach(async () => {
      jest.clearAllMocks();
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          IncomeSourcesService,
          { provide: IncomeSourcesRepository, useValue: mockIncomeRepo },
          { provide: UserRepository, useValue: mockUserRepo },
        ],
      }).compile();

      service = module.get<IncomeSourcesService>(IncomeSourcesService);
    });

    it('creates a primary monthly salary, demotes previous primary, and computes decimal & monthly equivalents', async () => {
      mockIncomeRepo.findAccessibleAccount.mockResolvedValue({ id: HSBC_ID });
      mockIncomeRepo.clearPrimaryForUser.mockResolvedValue(undefined);
      mockIncomeRepo.create.mockResolvedValue({
        id: 'inc-1',
        user_id: EDUARDO_ID,
        account_id: HSBC_ID,
        name: 'Primary Salary',
        expected_amount_minor: 244000,
        frequency: 'monthly',
        payday_day: 4,
        weekend_adjustment: 'previous_working_day',
        next_expected_date: '2026-07-03',
        is_primary: true,
        is_household_visible: false,
        is_active: true,
        created_at: '2026-06-15T10:00:00Z',
        accounts: { name: 'HSBC Main' },
      });

      const res = await service.create(
        {
          name: 'Primary Salary',
          account_id: HSBC_ID,
          expected_amount: 2440,
          frequency: 'monthly',
          payday_day: 4,
          weekend_adjustment: 'previous_working_day',
          next_expected_date: '2026-07-03',
          is_primary: true,
        },
        EDUARDO_ID,
      );

      expect(mockIncomeRepo.clearPrimaryForUser).toHaveBeenCalledWith(
        EDUARDO_ID,
      );
      expect(mockIncomeRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: EDUARDO_ID,
          expected_amount_minor: 244000,
          payday_day: 4,
          weekend_adjustment: 'previous_working_day',
          is_primary: true,
          is_household_visible: false,
        }),
      );
      expect(res.expected_amount).toBe(2440);
      expect(res.monthly_equivalent).toBe(2440);
      expect(res.account_name).toBe('HSBC Main');
    });

    it('rejects invalid payloads, inaccessible accounts, and non-owner updates', async () => {
      await expect(
        service.create({ name: '', expected_amount: 1000 }, EDUARDO_ID),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create({ name: 'Job', expected_amount: -50 }, EDUARDO_ID),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(
          { name: 'Job', expected_amount: 2000, payday_day: 32 },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(
          {
            name: 'Job',
            expected_amount: 2000,
            weekend_adjustment: 'invalid_shift',
          },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      mockIncomeRepo.findAccessibleAccount.mockResolvedValueOnce(null);
      await expect(
        service.create(
          { name: 'Job', expected_amount: 2000, account_id: 'partner-acc' },
          EDUARDO_ID,
        ),
      ).rejects.toThrow(NotFoundException);

      // Non-owner update rejected
      mockIncomeRepo.findById.mockResolvedValueOnce({
        id: 'inc-partner',
        user_id: 'monica-uuid',
      });
      await expect(
        service.update('inc-partner', { expected_amount: 3000 }, EDUARDO_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('allows manual adjustment to next_expected_date and computes live cycle window using primary income source', async () => {
      mockIncomeRepo.findById.mockResolvedValueOnce({
        id: 'inc-1',
        user_id: EDUARDO_ID,
        is_primary: true,
      });
      mockIncomeRepo.update.mockResolvedValueOnce({
        id: 'inc-1',
        user_id: EDUARDO_ID,
        account_id: HSBC_ID,
        name: 'Primary Salary',
        expected_amount_minor: 244000,
        frequency: 'monthly',
        payday_day: 4,
        weekend_adjustment: 'previous_working_day',
        next_expected_date: '2026-05-08',
        is_primary: true,
        is_household_visible: false,
        is_active: true,
        created_at: '2026-05-01T10:00:00Z',
        accounts: null,
      });

      const updated = await service.update(
        'inc-1',
        { next_expected_date: '2026-05-08' },
        EDUARDO_ID,
      );
      expect(updated.next_expected_date).toBe('2026-05-08');

      mockUserRepo.fetchUserProfile.mockResolvedValueOnce({
        payday_day: 1,
        minimum_safe_buffer: 100,
        payday_weekend_adjustment: 'none',
        reporting_cycle_mode: 'payday',
      });
      mockIncomeRepo.getAll.mockResolvedValueOnce([updated]);

      const cycle = await service.getCycleWindow(EDUARDO_ID, {
        date: '2026-05-02',
      });
      expect(cycle.cycleMode).toBe('payday');
      expect(cycle.usedManualOverride).toBe(true);
      expect(cycle.nextPaydayDate).toBe('2026-05-08');
      expect(cycle.daysUntilPayday).toBe(6);
      expect(cycle.primaryIncomeSource?.expectedAmount).toBe(2440);
    });
  });

  describe('UserService.updateProfile Cycle Preferences Validation', () => {
    it('validates payday_day, minimum_safe_buffer, payday_weekend_adjustment, and reporting_cycle_mode', async () => {
      const mockRepo = {
        getProfile: jest.fn(),
        updateProfile: jest
          .fn()
          .mockImplementation((_id: string, payload: Record<string, unknown>) =>
            Promise.resolve(payload),
          ),
      };
      const userService = new UserService(
        mockRepo as unknown as UserRepository,
      );

      const res = await userService.updateProfile(EDUARDO_ID, {
        payday_day: 4,
        minimum_safe_buffer: 100,
        payday_weekend_adjustment: 'previous_working_day',
        reporting_cycle_mode: 'payday',
      });
      expect(res).toEqual({
        payday_day: 4,
        minimum_safe_buffer: 100,
        payday_weekend_adjustment: 'previous_working_day',
        reporting_cycle_mode: 'payday',
      });

      await expect(
        userService.updateProfile(EDUARDO_ID, { payday_day: 0 }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        userService.updateProfile(EDUARDO_ID, {
          payday_weekend_adjustment: 'random',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        userService.updateProfile(EDUARDO_ID, {
          reporting_cycle_mode: 'weekly',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
