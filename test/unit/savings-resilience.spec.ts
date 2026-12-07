import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';
import { BudgetsRepository } from 'src/repositories/budgets/budgets.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import { SavingsRepository } from 'src/repositories/savings/savings.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { SavingsService } from 'src/services/savings/savings.service';
import { TransactionsService } from 'src/services/transactions/transactions.service';
import {
  calculateSavingsResilience,
  VALID_SAVING_CONTRIBUTION_REASONS,
  VALID_SAVING_GOAL_TYPES,
} from 'src/utils/savings/savings-resilience.util';

describe('Phase 7 Milestone 7.1 — Savings & Emergency Fund Resilience (SavingsModule v2)', () => {
  describe('SQL migration integrity (20261203191500_savings_resilience_and_contributions.sql)', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/20261203191500_savings_resilience_and_contributions.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    it('extends saving_goals and creates saving_goal_contributions with RLS and can_access_saving_goal()', () => {
      expect(sql).toContain('ALTER TABLE public.saving_goals');
      expect(sql).toContain('ADD COLUMN IF NOT EXISTS goal_type TEXT');
      expect(sql).toContain(
        'ADD COLUMN IF NOT EXISTS monthly_contribution_minor BIGINT',
      );
      expect(sql).toContain('ADD COLUMN IF NOT EXISTS priority INT');
      expect(sql).toContain('ADD COLUMN IF NOT EXISTS linked_account_id UUID');
      expect(sql).toContain('ADD COLUMN IF NOT EXISTS is_protected BOOLEAN');
      for (const goalType of VALID_SAVING_GOAL_TYPES) {
        expect(sql).toContain(`'${goalType}'`);
      }
      for (const reason of VALID_SAVING_CONTRIBUTION_REASONS) {
        expect(sql).toContain(`'${reason}'`);
      }
      expect(sql).toContain(
        'CREATE OR REPLACE FUNCTION public.can_access_saving_goal',
      );
      expect(sql).toContain(
        'CREATE TABLE IF NOT EXISTS public.saving_goal_contributions',
      );
      expect(sql).toContain(
        'amount_minor BIGINT NOT NULL CHECK (amount_minor <> 0)',
      );
      expect(sql).toContain(
        'ALTER TABLE public.saving_goal_contributions ENABLE ROW LEVEL SECURITY',
      );
      expect(sql).toContain(
        'public.can_access_saving_goal(goal_id, auth.uid())',
      );
    });
  });

  describe('calculateSavingsResilience (exact-penny partition, coverage months & withdrawal detection)', () => {
    it('partitions Protected + Allocated + Unallocated cleanly and computes Emergency Fund coverage months & Personal isolation', () => {
      const result = calculateSavingsResilience({
        viewMode: 'personal',
        currentUserId: 'user-1',
        todayDate: '2026-04-15',
        accounts: [
          {
            id: 'acc-ef',
            user_id: 'user-1',
            name: 'Emergency Reserve',
            type: 'savings',
            account_purpose: 'emergency_fund',
            balance_minor: 300000, // £3,000 protected
            is_joint: false,
          },
          {
            id: 'acc-sav',
            user_id: 'user-1',
            name: 'General Savings',
            type: 'savings',
            account_purpose: 'savings',
            balance_minor: 80000, // £800 general -> total £3,800
            is_joint: false,
          },
          {
            id: 'acc-partner-sav',
            user_id: 'partner-1',
            name: 'Partner Savings',
            type: 'savings',
            account_purpose: 'savings',
            balance_minor: 500000, // excluded in personal view!
            is_joint: false,
          },
        ],
        memberships: [
          {
            account_id: 'acc-ef',
            user_id: 'user-1',
            ownership_percentage: 100,
          },
          {
            account_id: 'acc-sav',
            user_id: 'user-1',
            ownership_percentage: 100,
          },
          {
            account_id: 'acc-partner-sav',
            user_id: 'partner-1',
            ownership_percentage: 100,
          },
        ],
        goals: [
          {
            id: 'goal-ef',
            user_id: 'user-1',
            name: 'Emergency Fund',
            target_amount: 6000,
            current_amount: 3000,
            goal_type: 'emergency_fund',
            monthly_contribution_minor: 30000, // £300/mo planned
            priority: 1,
            linked_account_id: 'acc-ef',
            is_protected: true,
            is_shared: false,
          },
          {
            id: 'goal-hol',
            user_id: 'user-1',
            name: 'Summer Holiday',
            target_amount: 1500,
            current_amount: 500,
            goal_type: 'holiday',
            monthly_contribution_minor: 20000, // £200/mo planned -> total £500/mo planned
            priority: 2,
            linked_account_id: 'acc-sav',
            is_protected: false,
            is_shared: true,
          },
          {
            id: 'goal-partner',
            user_id: 'partner-1',
            name: 'Partner Shared Goal',
            target_amount: 2000,
            current_amount: 1000,
            goal_type: 'general',
            monthly_contribution_minor: 10000,
            priority: 3,
            is_protected: false,
            is_shared: true,
          },
        ],
        contributions: [
          {
            id: 'c-1',
            goal_id: 'goal-ef',
            user_id: 'user-1',
            amount_minor: 35000, // +£350 this month
            reason_kind: 'goal_transfer',
            created_at: '2026-04-05T10:00:00Z',
          },
          {
            id: 'c-2',
            goal_id: 'goal-hol',
            user_id: 'user-1',
            amount_minor: -10000, // -£100 this month -> net +£250
            reason_kind: 'goal_transfer',
            created_at: '2026-04-10T10:00:00Z',
          },
        ],
        recurringBills: [
          {
            id: 'rec-bills',
            user_id: 'user-1',
            category_id: 'cat-bills',
            amount: 800,
            frequency: 'monthly',
            type: 'expense',
            is_active: true,
          },
        ],
        budgets: [
          {
            id: 'bud-groc',
            user_id: 'user-1',
            category_id: 'cat-groc',
            category_name: 'Groceries',
            amount: 600,
            expense_kind: 'variable',
          },
          {
            id: 'bud-fun',
            user_id: 'user-1',
            category_id: 'cat-fun',
            category_name: 'Entertainment',
            amount: 200,
            expense_kind: 'variable', // discretionary -> excluded from essential expenses
          },
        ],
        monthlyDebtCommitmentsMinor: 10000, // £100/mo -> essential = £800 + £600 + £100 = £1,500/mo!
      });

      // Exact 3-bucket identity: £3,000 + £500 + £300 = £3,800
      expect(result.totalSavingsMinor).toBe(380000);
      expect(result.protectedSavingsMinor).toBe(300000);
      expect(result.allocatedSavingsMinor).toBe(50000);
      expect(result.unallocatedSavingsMinor).toBe(30000);
      expect(
        result.protectedSavingsMinor +
          result.allocatedSavingsMinor +
          result.unallocatedSavingsMinor,
      ).toBe(result.totalSavingsMinor);

      // Essential monthly expenses = £1,500 -> £3,000 emergency fund = 2.00 months exact!
      expect(result.essentialMonthlyExpensesMinor).toBe(150000);
      expect(result.emergencyFundCoverageMonths).toBe(2);
      expect(result.threeMonthTargetMinor).toBe(450000);
      expect(result.threeMonthGapMinor).toBe(150000);
      expect(result.sixMonthTargetMinor).toBe(900000);

      // Planned vs actual monthly savings: planned £500, contributed £350, withdrew £100 -> net £250 (-£250 variance)
      expect(result.plannedMonthlySavingsMinor).toBe(50000);
      expect(result.actualMonthlyContributionsMinor).toBe(35000);
      expect(result.actualMonthlyWithdrawalsMinor).toBe(10000);
      expect(result.actualNetMonthlySavingsMinor).toBe(25000);
      expect(result.monthlySavingsVarianceMinor).toBe(-25000);
      expect(result.repeatedEmergencyWithdrawalDetected).toBe(false);
    });

    it('detects repeated emergency or ordinary-spending-cover withdrawals within trailing 90 days', () => {
      const result = calculateSavingsResilience({
        viewMode: 'personal',
        currentUserId: 'user-1',
        todayDate: '2026-04-15',
        accounts: [],
        memberships: [],
        goals: [
          {
            id: 'goal-ef',
            user_id: 'user-1',
            name: 'Emergency Fund',
            target_amount: 5000,
            current_amount: 2000,
            goal_type: 'emergency_fund',
            is_protected: true,
          },
        ],
        contributions: [
          {
            id: 'w-old',
            goal_id: 'goal-ef',
            user_id: 'user-1',
            amount_minor: -15000,
            reason_kind: 'ordinary_spending_cover',
            created_at: '2025-11-01T10:00:00Z', // > 90 days ago -> ignored
          },
          {
            id: 'w-1',
            goal_id: 'goal-ef',
            user_id: 'user-1',
            amount_minor: -20000,
            reason_kind: 'ordinary_spending_cover',
            created_at: '2026-03-01T10:00:00Z',
          },
          {
            id: 'w-2',
            goal_id: 'goal-ef',
            user_id: 'user-1',
            amount_minor: -15000,
            reason_kind: 'ordinary_spending_cover',
            created_at: '2026-04-10T10:00:00Z',
          },
        ],
        recurringBills: [],
        budgets: [],
      });

      expect(result.repeatedEmergencyWithdrawalDetected).toBe(true);
      expect(result.recentEmergencyWithdrawalCount).toBe(2);
      expect(result.ordinarySpendingCoverCount).toBe(2);
      expect(result.ordinarySpendingCoverTotalMinor).toBe(35000);
      expect(result.resilienceNotice).toMatch(/£350\.00/);
      expect(result.resilienceNotice).toMatch(/2 times/);
    });
  });

  describe('SavingsService v2 (contribute/withdraw internal transfers & rollback)', () => {
    let service: SavingsService;

    const mockSavingsRepo = {
      getAll: jest.fn(),
      findById: jest.fn(),
      findAccessibleAccount: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      getContributionsForGoal: jest.fn(),
      getContributionsSince: jest.fn(),
      createContribution: jest.fn(),
      deleteContribution: jest.fn(),
    };

    const mockAccountsRepo = {
      fetchAccountsWithBalances: jest.fn(),
      fetchAccountMemberships: jest.fn(),
    };

    const mockTransactionsRepo = {
      fetchActiveRecurring: jest.fn(),
      delete: jest.fn(),
    };

    const mockTransactionsService = {
      create: jest.fn(),
    };

    const mockBudgetsRepo = {
      fetchActiveBudgets: jest.fn(),
    };

    const mockDebtsRepo = {
      getAll: jest.fn(),
    };

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          SavingsService,
          { provide: SavingsRepository, useValue: mockSavingsRepo },
          { provide: AccountsRepository, useValue: mockAccountsRepo },
          { provide: TransactionsRepository, useValue: mockTransactionsRepo },
          { provide: TransactionsService, useValue: mockTransactionsService },
          { provide: BudgetsRepository, useValue: mockBudgetsRepo },
          { provide: DebtsRepository, useValue: mockDebtsRepo },
        ],
      }).compile();

      service = module.get<SavingsService>(SavingsService);
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    const emergencyGoal = {
      id: 'goal-1',
      user_id: 'user-1',
      name: 'Emergency Fund',
      target_amount: 5000,
      current_amount: 1000,
      target_date: '2027-01-01',
      icon: 'shield',
      color: '#10b981',
      is_shared: false,
      goal_type: 'emergency_fund' as const,
      monthly_contribution_minor: 50000,
      priority: 1,
      linked_account_id: 'acc-ef',
      is_protected: true,
      created_at: '2026-01-01T00:00:00Z',
    };

    it('logs savings contribution strictly as internal type=transfer (never expense) and updates goal balance', async () => {
      mockSavingsRepo.findById.mockResolvedValue(emergencyGoal);
      mockTransactionsService.create.mockResolvedValue({
        id: 'tx-tr-1',
        type: 'transfer',
        amount: 250,
      });
      mockSavingsRepo.createContribution.mockResolvedValue({
        id: 'contrib-1',
        goal_id: 'goal-1',
        user_id: 'user-1',
        account_id: 'acc-chk',
        transaction_id: 'tx-tr-1',
        amount_minor: 25000,
        reason_kind: 'goal_transfer',
        note: 'April savings',
        created_at: '2026-04-05T00:00:00Z',
      });
      mockSavingsRepo.update.mockResolvedValue({
        ...emergencyGoal,
        current_amount: 1250,
      });

      const res = await service.contribute(
        'goal-1',
        {
          amount: 250,
          from_account_id: 'acc-chk',
          date: '2026-04-05',
          note: 'April savings',
        },
        'user-1',
      );

      expect(mockTransactionsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: 'acc-chk',
          transfer_to_account_id: 'acc-ef',
          amount: 250,
          type: 'transfer',
          status: 'posted',
        }),
        'user-1',
      );
      expect(mockSavingsRepo.update).toHaveBeenCalledWith(
        'goal-1',
        { current_amount: 1250 },
        'user-1',
      );
      expect(res.goal.current_amount).toBe(1250);
      expect(res.contribution.amount).toBe(250);
    });

    it('logs savings withdrawal strictly as internal type=transfer (never income), blocks over-withdraw, and rolls back on error', async () => {
      mockSavingsRepo.findById.mockResolvedValue(emergencyGoal);

      await expect(
        service.withdraw('goal-1', { amount: 1500 }, 'user-1'),
      ).rejects.toThrow(BadRequestException);

      mockTransactionsService.create.mockResolvedValue({
        id: 'tx-wd-1',
        type: 'transfer',
        amount: 200,
      });
      mockSavingsRepo.createContribution.mockResolvedValue({
        id: 'contrib-wd-1',
        goal_id: 'goal-1',
        user_id: 'user-1',
        account_id: 'acc-chk',
        transaction_id: 'tx-wd-1',
        amount_minor: -20000,
        reason_kind: 'ordinary_spending_cover',
        note: 'Shortfall cover',
        created_at: '2026-04-12T00:00:00Z',
      });
      mockSavingsRepo.update.mockRejectedValue(new Error('DB update failed'));
      mockSavingsRepo.deleteContribution.mockResolvedValue(undefined);
      mockTransactionsRepo.delete.mockResolvedValue({ success: true });

      await expect(
        service.withdraw(
          'goal-1',
          {
            amount: 200,
            to_account_id: 'acc-chk',
            reason_kind: 'ordinary_spending_cover',
            date: '2026-04-12',
          },
          'user-1',
        ),
      ).rejects.toThrow('DB update failed');

      expect(mockTransactionsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: 'acc-ef',
          transfer_to_account_id: 'acc-chk',
          amount: 200,
          type: 'transfer',
        }),
        'user-1',
      );
      expect(mockSavingsRepo.deleteContribution).toHaveBeenCalledWith(
        'contrib-wd-1',
        'user-1',
      );
      expect(mockTransactionsRepo.delete).toHaveBeenCalledWith(
        'tx-wd-1',
        'user-1',
      );

      mockSavingsRepo.findById.mockResolvedValue(null);
      await expect(
        service.contribute('missing', { amount: 50 }, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
