import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  AuthenticatedHouseholdRequest,
  HouseholdController,
} from 'src/controllers/household/household.controller';
import { SupabaseService } from 'src/db/supabase.service';
import { CategoriesRepository } from 'src/repositories/categories/categories.repository';
import {
  HouseholdRepository,
  ProfileShareRecord,
} from 'src/repositories/household/household.repository';
import { SavingsRepository } from 'src/repositories/savings/savings.repository';
import { TransactionsRepository } from 'src/repositories/transactions/transactions.repository';
import { HouseholdService } from 'src/services/household/household.service';

describe('HouseholdModule & Unlocked Partner Repositories', () => {
  const EDUARDO_ID = 'eduardo-uuid';
  const MONICA_ID = 'monica-uuid';
  const HOUSEHOLD_ID = 'household-uuid';

  const createMockRepo = () => ({
    findHouseholdIdByUser: jest.fn<Promise<string | null>, [string]>(),
    findHouseholdIdsByUser: jest.fn<Promise<string[]>, [string]>(),
    findHouseholdMembers: jest.fn<Promise<string[]>, [string]>(),
    findProfilesByIds: jest.fn(),
    findProfileByEmail: jest.fn(),
    findShareById: jest.fn<Promise<ProfileShareRecord | null>, [string]>(),
    findSentShares: jest.fn(),
    findIncomingShares: jest.fn(),
    createPendingShare: jest.fn(),
    acceptShareAndEnsureReciprocal: jest.fn().mockResolvedValue(undefined),
    deleteShareById: jest.fn().mockResolvedValue(undefined),
    deleteAllSharesBetween: jest.fn().mockResolvedValue(undefined),
    mergeUsersIntoHousehold: jest.fn().mockResolvedValue(HOUSEHOLD_ID),
    separateUsersIntoOwnHouseholds: jest.fn().mockResolvedValue(HOUSEHOLD_ID),
    syncJointAccountsForCouple: jest.fn().mockResolvedValue(undefined),
    detachJointAccountsForUnlink: jest.fn().mockResolvedValue(undefined),
  });

  let mockRepo: ReturnType<typeof createMockRepo>;
  let service: HouseholdService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRepo = createMockRepo();
    service = new HouseholdService(mockRepo as unknown as HouseholdRepository);
  });

  describe('getHouseholdStatus', () => {
    it('returns linked partner profile and householdId for an active couple', async () => {
      mockRepo.findHouseholdIdByUser.mockResolvedValue(HOUSEHOLD_ID);
      mockRepo.findHouseholdMembers.mockResolvedValue([EDUARDO_ID, MONICA_ID]);
      mockRepo.findSentShares.mockResolvedValue([]);
      mockRepo.findIncomingShares.mockResolvedValue([]);
      mockRepo.findProfilesByIds.mockResolvedValue([
        {
          id: MONICA_ID,
          email: 'monica@example.com',
          first_name: 'monica',
          last_name: 'Santos',
        },
      ]);

      const status = await service.getHouseholdStatus(
        EDUARDO_ID,
        'eduardo@example.com',
      );

      expect(status).toEqual({
        householdId: HOUSEHOLD_ID,
        partner: {
          id: MONICA_ID,
          email: 'monica@example.com',
          firstName: 'monica',
          lastName: 'Santos',
          displayName: 'Monica',
        },
        incomingInvites: [],
        sentInvites: [],
      });
    });

    it('returns partner: null and enriched incoming/sent invites when unlinked', async () => {
      mockRepo.findHouseholdIdByUser.mockResolvedValue('solo-house');
      mockRepo.findHouseholdMembers.mockResolvedValue([EDUARDO_ID]);
      mockRepo.findSentShares.mockImplementation(
        async (_id: string, status?: string) =>
          status === 'pending'
            ? [
                {
                  id: 'sent-1',
                  sharer_id: EDUARDO_ID,
                  shared_with_email: 'friend@example.com',
                  shared_with_user_id: null,
                  status: 'pending',
                  created_at: '2026-11-30T10:00:00Z',
                },
              ]
            : [],
      );
      mockRepo.findIncomingShares.mockImplementation(
        async (_id: string, _email: string, status?: string) =>
          status === 'pending'
            ? [
                {
                  id: 'inc-1',
                  sharer_id: MONICA_ID,
                  shared_with_email: 'eduardo@example.com',
                  shared_with_user_id: EDUARDO_ID,
                  status: 'pending',
                  created_at: '2026-11-30T11:00:00Z',
                },
              ]
            : [],
      );
      mockRepo.findProfilesByIds.mockResolvedValue([
        {
          id: MONICA_ID,
          email: 'monica@example.com',
          first_name: 'Monica',
          last_name: 'Santos',
        },
      ]);

      const status = await service.getHouseholdStatus(
        EDUARDO_ID,
        'eduardo@example.com',
      );

      expect(status.partner).toBeNull();
      expect(status.incomingInvites).toHaveLength(1);
      expect(status.incomingInvites[0].sharerEmail).toBe('monica@example.com');
      expect(status.incomingInvites[0].sharerName).toBe('Monica');
      expect(status.sentInvites).toHaveLength(1);
      expect(status.sentInvites[0].sharedWithEmail).toBe('friend@example.com');
    });
  });

  describe('invitePartner', () => {
    const setupUnlinked = () => {
      mockRepo.findHouseholdIdByUser.mockResolvedValue('solo-house');
      mockRepo.findHouseholdMembers.mockResolvedValue([EDUARDO_ID]);
      mockRepo.findSentShares.mockResolvedValue([]);
      mockRepo.findIncomingShares.mockResolvedValue([]);
      mockRepo.findProfilesByIds.mockResolvedValue([]);
    };

    it('creates a normalized pending invite and links target user_id when profile exists', async () => {
      setupUnlinked();
      mockRepo.findProfileByEmail.mockResolvedValue({
        id: MONICA_ID,
        email: 'monica@example.com',
        first_name: 'Monica',
        last_name: 'Santos',
      });
      const createdShare: ProfileShareRecord = {
        id: 'inv-1',
        sharer_id: EDUARDO_ID,
        shared_with_email: 'monica@example.com',
        shared_with_user_id: MONICA_ID,
        status: 'pending',
        created_at: '2026-11-30T12:00:00Z',
      };
      mockRepo.createPendingShare.mockResolvedValue(createdShare);

      const result = await service.invitePartner(
        EDUARDO_ID,
        'eduardo@example.com',
        '  Monica@Example.com ',
      );

      expect(mockRepo.createPendingShare).toHaveBeenCalledWith(
        EDUARDO_ID,
        'monica@example.com',
        MONICA_ID,
      );
      expect(result.success).toBe(true);
      expect(result.invite).toEqual(createdShare);
    });

    it('rejects invalid email and self-invitation', async () => {
      await expect(
        service.invitePartner(
          EDUARDO_ID,
          'eduardo@example.com',
          'not-an-email',
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.invitePartner(
          EDUARDO_ID,
          'eduardo@example.com',
          'EDUARDO@example.com',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects inviting when already linked or when duplicate pending invite exists', async () => {
      mockRepo.findHouseholdIdByUser.mockResolvedValue(HOUSEHOLD_ID);
      mockRepo.findHouseholdMembers.mockResolvedValue([EDUARDO_ID, MONICA_ID]);

      await expect(
        service.invitePartner(
          EDUARDO_ID,
          'eduardo@example.com',
          'someone@example.com',
        ),
      ).rejects.toThrow(ConflictException);

      // Unlinked, but duplicate sent pending invite
      setupUnlinked();
      mockRepo.findSentShares.mockImplementation(
        async (_id: string, status?: string) =>
          status === 'pending'
            ? [
                {
                  id: 'inv-dup',
                  sharer_id: EDUARDO_ID,
                  shared_with_email: 'monica@example.com',
                  shared_with_user_id: MONICA_ID,
                  status: 'pending',
                  created_at: '2026-11-30T12:00:00Z',
                },
              ]
            : [],
      );

      await expect(
        service.invitePartner(
          EDUARDO_ID,
          'eduardo@example.com',
          'monica@example.com',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('acceptInvite', () => {
    const pendingInvite: ProfileShareRecord = {
      id: 'inv-accept',
      sharer_id: EDUARDO_ID,
      shared_with_email: 'monica@example.com',
      shared_with_user_id: MONICA_ID,
      status: 'pending',
      created_at: '2026-11-30T12:00:00Z',
    };

    it('canonically syncs profile_shares, merges households, and syncs joint accounts', async () => {
      mockRepo.findShareById.mockResolvedValue(pendingInvite);
      mockRepo.findHouseholdIdByUser
        .mockResolvedValueOnce('monica-solo') // recipient pre-check
        .mockResolvedValueOnce('eduardo-solo') // sharer pre-check
        .mockResolvedValueOnce(HOUSEHOLD_ID); // post-accept refresh
      mockRepo.findHouseholdMembers
        .mockResolvedValueOnce([MONICA_ID])
        .mockResolvedValueOnce([EDUARDO_ID])
        .mockResolvedValueOnce([EDUARDO_ID, MONICA_ID]);
      mockRepo.findSentShares.mockResolvedValue([]);
      mockRepo.findIncomingShares.mockResolvedValue([]);
      mockRepo.findProfilesByIds.mockResolvedValue([
        {
          id: EDUARDO_ID,
          email: 'eduardo@example.com',
          first_name: 'Eduardo',
          last_name: 'Brito',
        },
      ]);

      const result = await service.acceptInvite(
        MONICA_ID,
        'monica@example.com',
        'inv-accept',
      );

      expect(mockRepo.acceptShareAndEnsureReciprocal).toHaveBeenCalledWith(
        'inv-accept',
        EDUARDO_ID,
        MONICA_ID,
        'eduardo@example.com',
      );
      expect(mockRepo.mergeUsersIntoHousehold).toHaveBeenCalledWith(
        EDUARDO_ID,
        MONICA_ID,
      );
      expect(mockRepo.syncJointAccountsForCouple).toHaveBeenCalledWith(
        EDUARDO_ID,
        MONICA_ID,
      );
      expect(result.success).toBe(true);
      expect(result.household.partner?.displayName).toBe('Eduardo');
    });

    it('enforces invite existence, recipient ownership, and pending status', async () => {
      await expect(
        service.acceptInvite(MONICA_ID, 'monica@example.com', ''),
      ).rejects.toThrow(BadRequestException);

      mockRepo.findShareById.mockResolvedValueOnce(null);
      await expect(
        service.acceptInvite(MONICA_ID, 'monica@example.com', 'missing'),
      ).rejects.toThrow(NotFoundException);

      mockRepo.findShareById.mockResolvedValueOnce(pendingInvite);
      await expect(
        service.acceptInvite(
          'intruder-id',
          'intruder@example.com',
          'inv-accept',
        ),
      ).rejects.toThrow(ForbiddenException);

      mockRepo.findShareById.mockResolvedValueOnce({
        ...pendingInvite,
        status: 'accepted',
      });
      await expect(
        service.acceptInvite(MONICA_ID, 'monica@example.com', 'inv-accept'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('cancelInvite', () => {
    const pendingInvite: ProfileShareRecord = {
      id: 'inv-cancel',
      sharer_id: EDUARDO_ID,
      shared_with_email: 'monica@example.com',
      shared_with_user_id: MONICA_ID,
      status: 'pending',
      created_at: '2026-11-30T12:00:00Z',
    };

    it('allows either sharer or recipient to cancel/decline a pending invite', async () => {
      mockRepo.findShareById.mockResolvedValue(pendingInvite);
      mockRepo.findHouseholdIdByUser.mockResolvedValue('solo');
      mockRepo.findHouseholdMembers.mockResolvedValue([EDUARDO_ID]);
      mockRepo.findSentShares.mockResolvedValue([]);
      mockRepo.findIncomingShares.mockResolvedValue([]);
      mockRepo.findProfilesByIds.mockResolvedValue([]);

      const resSharer = await service.cancelInvite(
        EDUARDO_ID,
        'eduardo@example.com',
        'inv-cancel',
      );
      expect(resSharer.success).toBe(true);
      expect(mockRepo.deleteShareById).toHaveBeenCalledWith('inv-cancel');

      const resRecipient = await service.cancelInvite(
        MONICA_ID,
        'monica@example.com',
        'inv-cancel',
      );
      expect(resRecipient.success).toBe(true);
    });

    it('blocks third parties and accepted shares from cancelInvite', async () => {
      mockRepo.findShareById.mockResolvedValueOnce(pendingInvite);
      await expect(
        service.cancelInvite(
          'stranger-id',
          'stranger@example.com',
          'inv-cancel',
        ),
      ).rejects.toThrow(ForbiddenException);

      mockRepo.findShareById.mockResolvedValueOnce({
        ...pendingInvite,
        status: 'accepted',
      });
      await expect(
        service.cancelInvite(EDUARDO_ID, 'eduardo@example.com', 'inv-cancel'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('unlinkPartner', () => {
    it('deletes shares, separates households, and detaches joint account memberships', async () => {
      mockRepo.findHouseholdIdByUser.mockResolvedValue(HOUSEHOLD_ID);
      mockRepo.findHouseholdMembers
        .mockResolvedValueOnce([EDUARDO_ID, MONICA_ID]) // pre-unlink
        .mockResolvedValueOnce([EDUARDO_ID]); // post-unlink refresh
      mockRepo.findSentShares.mockResolvedValue([]);
      mockRepo.findIncomingShares.mockResolvedValue([]);
      mockRepo.findProfilesByIds.mockResolvedValueOnce([
        {
          id: MONICA_ID,
          email: 'monica@example.com',
          first_name: 'Monica',
          last_name: 'Santos',
        },
      ]);
      mockRepo.findProfilesByIds.mockResolvedValueOnce([]);

      const result = await service.unlinkPartner(
        EDUARDO_ID,
        'eduardo@example.com',
      );

      expect(mockRepo.deleteAllSharesBetween).toHaveBeenCalledWith(
        EDUARDO_ID,
        MONICA_ID,
        'eduardo@example.com',
        'monica@example.com',
      );
      expect(mockRepo.separateUsersIntoOwnHouseholds).toHaveBeenCalledWith(
        EDUARDO_ID,
        MONICA_ID,
      );
      expect(mockRepo.detachJointAccountsForUnlink).toHaveBeenCalledWith(
        EDUARDO_ID,
        MONICA_ID,
      );
      expect(result.success).toBe(true);
      expect(result.household.partner).toBeNull();
    });

    it('throws BadRequestException when user has no active partner', async () => {
      mockRepo.findHouseholdIdByUser.mockResolvedValue('solo');
      mockRepo.findHouseholdMembers.mockResolvedValue([EDUARDO_ID]);
      mockRepo.findSentShares.mockResolvedValue([]);
      mockRepo.findIncomingShares.mockResolvedValue([]);

      await expect(
        service.unlinkPartner(EDUARDO_ID, 'eduardo@example.com'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('HouseholdController', () => {
    it('delegates all 5 household routes to HouseholdService with user context', async () => {
      const mockService = {
        getHouseholdStatus: jest.fn().mockResolvedValue({ householdId: 'h1' }),
        invitePartner: jest.fn().mockResolvedValue({ success: true }),
        acceptInvite: jest.fn().mockResolvedValue({ success: true }),
        cancelInvite: jest.fn().mockResolvedValue({ success: true }),
        unlinkPartner: jest.fn().mockResolvedValue({ success: true }),
      };

      const controller = new HouseholdController(
        mockService as unknown as HouseholdService,
      );
      const req = {
        user: { id: EDUARDO_ID, email: 'eduardo@example.com' },
        token: 'jwt',
      } as unknown as AuthenticatedHouseholdRequest;

      await controller.getHousehold(req);
      await controller.invitePartner({ email: 'monica@example.com' }, req);
      await controller.acceptInvite({ inviteId: 'inv-1' }, req);
      await controller.cancelInvite({ inviteId: 'inv-2' }, req);
      await controller.unlinkPartner(req);

      expect(mockService.getHouseholdStatus).toHaveBeenCalledWith(
        EDUARDO_ID,
        'eduardo@example.com',
      );
      expect(mockService.invitePartner).toHaveBeenCalledWith(
        EDUARDO_ID,
        'eduardo@example.com',
        'monica@example.com',
      );
      expect(mockService.acceptInvite).toHaveBeenCalledWith(
        EDUARDO_ID,
        'eduardo@example.com',
        'inv-1',
      );
      expect(mockService.cancelInvite).toHaveBeenCalledWith(
        EDUARDO_ID,
        'eduardo@example.com',
        'inv-2',
      );
      expect(mockService.unlinkPartner).toHaveBeenCalledWith(
        EDUARDO_ID,
        'eduardo@example.com',
      );
    });
  });

  describe('Unlocked Partner Repository Filters (RLS-Reliant)', () => {
    it('CategoriesRepository.getAll relies on RLS without filtering by user_id', async () => {
      const eqMock = jest.fn();
      const selectMock = jest.fn().mockResolvedValue({
        data: [{ id: 'cat-1', name: 'Groceries', user_id: EDUARDO_ID }],
        error: null,
      });
      const supabaseSvc = {
        getClient: jest.fn(() => ({
          from: jest.fn(() => ({ select: selectMock, eq: eqMock })),
        })),
      } as unknown as SupabaseService;

      const repo = new CategoriesRepository(supabaseSvc);
      const rows = await repo.getAll(MONICA_ID);

      expect(rows).toHaveLength(1);
      expect(selectMock).toHaveBeenCalledWith('*');
      expect(eqMock).not.toHaveBeenCalled();
    });

    it('TransactionsRepository.update and delete rely on RLS without user_id filter and throw 404 when blocked', async () => {
      const eqCalls: [string, unknown][] = [];
      const updateBuilder = {
        update: jest.fn().mockReturnThis(),
        eq: jest.fn((col: string, val: unknown) => {
          eqCalls.push([col, val]);
          return updateBuilder;
        }),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: { id: 'tx-1', note: 'Updated' },
          error: null,
        }),
      };

      const deleteBuilder = {
        delete: jest.fn().mockReturnThis(),
        eq: jest.fn((col: string, val: unknown) => {
          eqCalls.push([col, val]);
          return deleteBuilder;
        }),
        select: jest
          .fn()
          .mockResolvedValueOnce({ data: [{ id: 'tx-1' }], error: null })
          .mockResolvedValueOnce({ data: [], error: null }),
      };

      const fromMock = jest
        .fn()
        .mockReturnValueOnce(updateBuilder)
        .mockReturnValueOnce(deleteBuilder)
        .mockReturnValueOnce(deleteBuilder);

      const supabaseSvc = {
        getClient: jest.fn(() => ({ from: fromMock })),
      } as unknown as SupabaseService;

      const repo = new TransactionsRepository(supabaseSvc);
      await repo.update('tx-1', { note: 'Updated' }, MONICA_ID);
      await expect(repo.delete('tx-1', MONICA_ID)).resolves.toEqual({
        success: true,
      });
      await expect(repo.delete('tx-private', MONICA_ID)).rejects.toThrow(
        NotFoundException,
      );

      expect(eqCalls).toEqual([
        ['id', 'tx-1'],
        ['id', 'tx-1'],
        ['id', 'tx-private'],
      ]);
    });

    it('SavingsRepository.update relies on RLS without filtering by user_id', async () => {
      const eqCalls: [string, unknown][] = [];
      const updateBuilder = {
        update: jest.fn().mockReturnThis(),
        eq: jest.fn((col: string, val: unknown) => {
          eqCalls.push([col, val]);
          return updateBuilder;
        }),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: { id: 'goal-1', current_amount: 550, is_shared: true },
          error: null,
        }),
      };

      const supabaseSvc = {
        getClient: jest.fn(() => ({
          from: jest.fn(() => updateBuilder),
        })),
      } as unknown as SupabaseService;

      const repo = new SavingsRepository(supabaseSvc);
      const updated = await repo.update(
        'goal-1',
        { current_amount: 550 },
        MONICA_ID,
      );

      expect(updated.current_amount).toBe(550);
      expect(eqCalls).toEqual([['id', 'goal-1']]);
    });
  });
});
