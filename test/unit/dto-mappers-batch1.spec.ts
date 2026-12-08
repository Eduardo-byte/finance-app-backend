import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { AccountTypesMapper } from 'src/mappers/account-types/account-types.mapper';
import { AccountsMapper } from 'src/mappers/accounts/accounts.mapper';
import { AuthMapper } from 'src/mappers/auth/auth.mapper';
import { CategoriesMapper } from 'src/mappers/categories/categories.mapper';
import { DatabaseMapper } from 'src/mappers/database/database.mapper';
import { ExpenseNaturesMapper } from 'src/mappers/expense-natures/expense-natures.mapper';
import { HealthMapper } from 'src/mappers/health/health.mapper';
import { HouseholdMapper } from 'src/mappers/household/household.mapper';
import { UserMapper } from 'src/mappers/user/user.mapper';
import {
  CreateAccountTypeDto,
  UpdateAccountTypeDto,
} from 'src/models/account-types.dto';
import { CreateAccountDto, UpdateAccountDto } from 'src/models/accounts.dto';
import {
  LoginDto,
  RefreshTokenDto,
  SignUpDto,
  UpdatePasswordDto,
} from 'src/models/auth.dto';
import {
  CreateCategoryDto,
  UpdateCategoryDto,
} from 'src/models/categories.dto';
import { DatabaseQueryDto } from 'src/models/database.dto';
import {
  CreateExpenseNatureDto,
  UpdateExpenseNatureDto,
} from 'src/models/expense-natures.dto';
import {
  InviteActionDto,
  InvitePartnerDto,
  JointTopUpQueryDto,
} from 'src/models/household.dto';
import { UpdateUserProfileDto } from 'src/models/user.dto';

describe('Batch 1 DTO ValidationPipe & Pure Mappers', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
  });

  const validateBody = async <T>(
    metatype: new () => T,
    payload: Record<string, unknown>,
  ): Promise<T> => {
    return (await pipe.transform(payload, {
      type: 'body',
      metatype,
    })) as T;
  };

  const validateQuery = async <T>(
    metatype: new () => T,
    payload: Record<string, unknown>,
  ): Promise<T> => {
    return (await pipe.transform(payload, {
      type: 'query',
      metatype,
    })) as T;
  };

  describe('Auth DTOs & AuthMapper', () => {
    it('validates login/signup/password/refresh DTOs and strips unexpected keys', async () => {
      const login = await validateBody(LoginDto, {
        email: 'eduardo@example.com',
        password: 'secret-password',
        isAdmin: true,
      });
      expect(login).toEqual({
        email: 'eduardo@example.com',
        password: 'secret-password',
      });

      const refresh = await validateBody(RefreshTokenDto, {
        refresh_token: 'refresh-123',
        injected: 'nope',
      });
      expect(refresh).toEqual({ refresh_token: 'refresh-123' });

      await expect(
        validateBody(LoginDto, { email: 'not-an-email', password: 'abc' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(SignUpDto, { email: 'a@b.com', password: '123' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(UpdatePasswordDto, { password: 'short' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('maps auth responses cleanly', () => {
      const mapper = new AuthMapper();
      expect(mapper.toAuthResponse({ user: { id: 'u1' } })).toEqual({
        user: { id: 'u1' },
      });
      expect(mapper.toUpdatePasswordResponse({ id: 'u1' })).toEqual({
        success: true,
        data: { id: 'u1' },
      });
    });
  });

  describe('User DTO & UserMapper', () => {
    it('validates profile updates, strips injected fields, and rejects out-of-range values', async () => {
      const valid = await validateBody(UpdateUserProfileDto, {
        payday_day: 25,
        minimum_safe_buffer: 500,
        payday_weekend_adjustment: 'previous_working_day',
        reporting_cycle_mode: 'payday',
        id: 'spoofed-id',
        email: 'spoofed@example.com',
      });
      expect(valid).toEqual({
        payday_day: 25,
        minimum_safe_buffer: 500,
        payday_weekend_adjustment: 'previous_working_day',
        reporting_cycle_mode: 'payday',
      });

      await expect(
        validateBody(UpdateUserProfileDto, { payday_day: 32 }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(UpdateUserProfileDto, { minimum_safe_buffer: -5 }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(UpdateUserProfileDto, { reporting_cycle_mode: 'weekly' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('maps profile response and persistence cleanly', () => {
      const mapper = new UserMapper();
      expect(
        mapper.toUpdatePersistence({
          payday_day: 25,
          minimum_safe_buffer: 400,
          first_name: 'Eduardo',
        }),
      ).toEqual({
        payday_day: 25,
        minimum_safe_buffer: 400,
        first_name: 'Eduardo',
      });
      expect(mapper.toProfileResponse({ id: 'u1', payday_day: 25 })).toEqual({
        id: 'u1',
        payday_day: 25,
      });
    });
  });

  describe('Household DTOs & HouseholdMapper', () => {
    it('validates invite payloads and joint-topup query params', async () => {
      const invite = await validateBody(InvitePartnerDto, {
        email: 'monica@example.com',
        sharer_id: 'spoofed',
      });
      expect(invite).toEqual({ email: 'monica@example.com' });

      const action = await validateBody(InviteActionDto, {
        inviteId: 'inv-1',
      });
      expect(action).toEqual({ inviteId: 'inv-1' });

      const query = await validateQuery(JointTopUpQueryDto, {
        mode: 'percentage',
        myPercentage: '60',
        extra: 'stripped',
      });
      expect(query).toEqual({ mode: 'percentage', myPercentage: '60' });

      await expect(
        validateBody(InvitePartnerDto, { email: 'bad-email' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateQuery(JointTopUpQueryDto, { mode: 'invalid_mode' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('maps partner, invites, joint accounts, and recurring bills', () => {
      const mapper = new HouseholdMapper();
      expect(
        mapper.toPartnerSummary('p1', {
          id: 'p1',
          email: 'monica@example.com',
          first_name: 'monica',
          last_name: 'Santos',
        }),
      ).toEqual({
        id: 'p1',
        email: 'monica@example.com',
        firstName: 'monica',
        lastName: 'Santos',
        displayName: 'Monica',
      });

      expect(
        mapper.toJointAccountSummary({
          id: 'acc-j',
          user_id: 'u1',
          name: 'Lloyds Joint',
          type: 'bank',
          account_purpose: 'spending',
          balance_minor: 300000,
          included_in_safe_to_spend: true,
          is_joint: true,
        }),
      ).toEqual({
        id: 'acc-j',
        name: 'Lloyds Joint',
        balance: 3000,
        balanceMinor: 300000,
      });
    });
  });

  describe('Accounts DTOs & AccountsMapper', () => {
    it('validates create/update DTOs, preserves APK PUT id, and strips mass-assignment keys', async () => {
      const created = await validateBody(CreateAccountDto, {
        name: 'HSBC Main',
        type: 'bank',
        balance: 2500.5,
        is_joint: false,
        account_purpose: 'spending',
        institution: 'hsbc',
        user_id: 'hacker-id',
        balance_minor: 9999999,
      });
      expect(created).toEqual({
        name: 'HSBC Main',
        type: 'bank',
        balance: 2500.5,
        is_joint: false,
        account_purpose: 'spending',
        institution: 'hsbc',
      });

      const updated = await validateBody(UpdateAccountDto, {
        id: 'acc-1',
        name: 'HSBC Main Updated',
        institution: null,
        user_id: 'hacker-id',
      });
      expect(updated).toEqual({
        id: 'acc-1',
        name: 'HSBC Main Updated',
        institution: null,
      });

      await expect(
        validateBody(CreateAccountDto, {
          name: 'Bad Purpose',
          account_purpose: 'crypto_vault',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(CreateAccountDto, {
          name: 'Neg Limit',
          credit_limit_minor: -100,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('strips id/user_id/balance_minor in AccountsMapper persistence helpers', () => {
      const mapper = new AccountsMapper();
      expect(
        mapper.toUpdatePersistence({
          id: 'acc-1',
          name: 'HSBC Main',
          user_id: 'spoofed',
          balance_minor: 123456,
          balance: 1000,
        }),
      ).toEqual({
        name: 'HSBC Main',
        balance: 1000,
      });
    });
  });

  describe('Reference Domains (AccountTypes, Categories, ExpenseNatures)', () => {
    it('validates create/update DTOs and maps trimmed persistence fields', async () => {
      const accType = await validateBody(CreateAccountTypeDto, {
        name: 'Holiday Pot',
        user_id: 'spoof',
      });
      expect(accType).toEqual({ name: 'Holiday Pot' });
      expect(
        new AccountTypesMapper().toCreatePersistence({
          name: '  Holiday Pot  ',
          id: 'strip-me',
        }),
      ).toEqual({ name: 'Holiday Pot' });

      const accTypeUpdate = await validateBody(UpdateAccountTypeDto, {
        id: 'at-1',
        name: 'ISA',
      });
      expect(accTypeUpdate).toEqual({ id: 'at-1', name: 'ISA' });

      const cat = await validateBody(CreateCategoryDto, {
        name: 'Groceries',
        type: 'expense',
        icon: 'tags',
        default_expense_kind: 'variable',
        default_priority: 'essential',
        user_id: 'spoof',
      });
      expect(cat).toEqual({
        name: 'Groceries',
        type: 'expense',
        icon: 'tags',
        default_expense_kind: 'variable',
        default_priority: 'essential',
      });
      expect(
        new CategoriesMapper().toUpdatePersistence({
          id: 'cat-1',
          name: '  Food  ',
          type: 'expense',
          default_expense_kind: 'fixed',
          default_priority: 'essential',
          user_id: 'spoof',
        }),
      ).toEqual({
        name: 'Food',
        type: 'expense',
        default_expense_kind: 'fixed',
        default_priority: 'essential',
      });

      await expect(
        validateBody(CreateCategoryDto, { name: 'Bad', type: 'transfer' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(CreateCategoryDto, {
          name: 'Bad Kind',
          type: 'expense',
          default_expense_kind: 'monthly',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(CreateCategoryDto, {
          name: 'Bad Priority',
          type: 'expense',
          default_priority: 'urgent',
        }),
      ).rejects.toThrow(BadRequestException);

      const catUpdate = await validateBody(UpdateCategoryDto, {
        id: 'cat-1',
        name: 'Dining Out',
      });
      expect(catUpdate).toEqual({ id: 'cat-1', name: 'Dining Out' });

      const nature = await validateBody(CreateExpenseNatureDto, {
        name: 'Essential',
      });
      expect(nature).toEqual({ name: 'Essential' });
      expect(
        new ExpenseNaturesMapper().toUpdatePersistence({
          id: 'nat-1',
          name: '  Recurring  ',
          user_id: 'spoof',
        }),
      ).toEqual({ name: 'Recurring' });

      const natureUpdate = await validateBody(UpdateExpenseNatureDto, {
        id: 'nat-1',
        name: 'Fixed',
      });
      expect(natureUpdate).toEqual({ id: 'nat-1', name: 'Fixed' });
    });
  });

  describe('HealthMapper & DatabaseQueryDto / DatabaseMapper', () => {
    it('maps health liveness, readiness, and unreachable error envelopes', () => {
      const mapper = new HealthMapper();
      const ts = Date.UTC(2026, 11, 7, 12, 0, 0);
      expect(mapper.toLivenessResponse('connected', true, ts)).toEqual({
        status: 'ok',
        database: 'connected',
        dbChecked: true,
        timestamp: '2026-12-07T12:00:00.000Z',
      });
      expect(mapper.toDatabaseResponse(ts)).toEqual({
        status: 'ok',
        database: 'connected',
        timestamp: '2026-12-07T12:00:00.000Z',
      });
      expect(mapper.toUnreachableErrorPayload(ts)).toEqual({
        status: 'error',
        database: 'unreachable',
        timestamp: '2026-12-07T12:00:00.000Z',
      });
    });

    it('accepts exact frontend supabase.ts default query payload and rejects invalid queries', async () => {
      const valid = await validateBody(DatabaseQueryDto, {
        table: 'profile_shares',
        method: 'GET',
        filters: { status: 'accepted' },
        data: null,
        select: '*',
        order: null,
        limit: 0,
      });
      expect(new DatabaseMapper().toNormalizedQuery(valid)).toEqual({
        table: 'profile_shares',
        method: 'GET',
        filters: { status: 'accepted' },
        data: null,
        select: '*',
        order: undefined,
        limit: undefined,
      });

      await expect(
        validateBody(DatabaseQueryDto, {
          table: 'accounts',
          method: 'DROP',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        validateBody(DatabaseQueryDto, {
          table: 'accounts',
          method: 'GET',
          limit: -1,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
