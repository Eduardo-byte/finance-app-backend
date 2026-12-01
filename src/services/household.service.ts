import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  HouseholdProfileRecord,
  HouseholdRepository,
  ProfileShareRecord,
} from 'src/repositories/household.repository';
import {
  calculateJointTopUpSplit,
  isAccountEligibleForSafeToSpend,
  JointContributionMode,
  normalizeRecurringToMonthlyMinor,
} from 'src/utils/account-eligibility.util';
import { getUtcMonthBounds } from 'src/utils/date.util';

export interface HouseholdPartnerSummary {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
}

export interface HouseholdInviteSummary {
  id: string;
  sharerId: string;
  sharerEmail: string | null;
  sharerName: string | null;
  sharedWithEmail: string;
  status: 'pending' | 'accepted';
  createdAt: string;
}

export interface HouseholdStatusResponse {
  householdId: string | null;
  partner: HouseholdPartnerSummary | null;
  incomingInvites: HouseholdInviteSummary[];
  sentInvites: HouseholdInviteSummary[];
}

export interface JointTopUpQueryParams {
  mode?: string;
  myPercentage?: string;
  myFixedAmount?: string;
  partnerFixedAmount?: string;
  month?: string;
  year?: string;
  includeExistingBalance?: string;
}

export interface JointTopUpResponse {
  hasPartner: boolean;
  partnerName: string | null;
  contributionMode: JointContributionMode;
  month: number;
  year: number;
  includeExistingBalance: boolean;
  jointAccounts: Array<{
    id: string;
    name: string;
    balance: number;
    balanceMinor: number;
  }>;
  totalJointBalance: number;
  totalJointRecurringMonthly: number;
  currentMonthJointSpend: number;
  recommendedTotalTopUp: number;
  myContribution: {
    percentage: number;
    monthlyTarget: number;
    recommendedTopUp: number;
  };
  partnerContribution: {
    name: string | null;
    percentage: number;
    monthlyTarget: number;
    recommendedTopUp: number;
  };
  fundingGap: number;
  surplus: number;
  recurringBills: Array<{
    id: string;
    note: string;
    frequency: string;
    amount: number;
    monthlyEquivalent: number;
    accountId: string;
  }>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class HouseholdService {
  constructor(private readonly householdRepository: HouseholdRepository) {}

  private formatDisplayName(
    profile: HouseholdProfileRecord | null | undefined,
  ): string {
    const raw =
      profile?.first_name?.trim() ||
      profile?.email?.split('@')[0]?.trim() ||
      'Partner';
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  private async resolveActivePartnerId(
    userId: string,
    userEmail: string,
  ): Promise<{ householdId: string | null; partnerId: string | null }> {
    const householdId =
      await this.householdRepository.findHouseholdIdByUser(userId);
    if (householdId) {
      const members =
        await this.householdRepository.findHouseholdMembers(householdId);
      const householdPartner = members.find((memberId) => memberId !== userId);
      if (householdPartner) {
        return { householdId, partnerId: householdPartner };
      }
    }

    // Legacy fallback: check accepted profile_shares in case a prior flow didn't merge households
    const sentAccepted = await this.householdRepository.findSentShares(
      userId,
      'accepted',
    );
    if (sentAccepted[0]?.shared_with_user_id) {
      return { householdId, partnerId: sentAccepted[0].shared_with_user_id };
    }

    const incomingAccepted = await this.householdRepository.findIncomingShares(
      userId,
      userEmail,
      'accepted',
    );
    if (incomingAccepted[0]?.sharer_id) {
      return { householdId, partnerId: incomingAccepted[0].sharer_id };
    }

    return { householdId, partnerId: null };
  }

  async getHouseholdStatus(
    userId: string,
    userEmail: string,
  ): Promise<HouseholdStatusResponse> {
    const { householdId, partnerId } = await this.resolveActivePartnerId(
      userId,
      userEmail,
    );

    const [sentPending, incomingPending] = await Promise.all([
      this.householdRepository.findSentShares(userId, 'pending'),
      this.householdRepository.findIncomingShares(userId, userEmail, 'pending'),
    ]);

    const profileIdsToFetch = new Set<string>();
    if (partnerId) profileIdsToFetch.add(partnerId);
    for (const invite of incomingPending) {
      profileIdsToFetch.add(invite.sharer_id);
    }

    const profiles = await this.householdRepository.findProfilesByIds(
      Array.from(profileIdsToFetch),
    );
    const profileMap = new Map(
      profiles.map((profile) => [profile.id, profile]),
    );

    let partner: HouseholdPartnerSummary | null = null;
    if (partnerId) {
      const partnerProfile = profileMap.get(partnerId);
      partner = {
        id: partnerId,
        email: partnerProfile?.email ?? null,
        firstName: partnerProfile?.first_name ?? null,
        lastName: partnerProfile?.last_name ?? null,
        displayName: this.formatDisplayName(partnerProfile),
      };
    }

    const incomingInvites: HouseholdInviteSummary[] = incomingPending.map(
      (invite) => {
        const sharerProfile = profileMap.get(invite.sharer_id);
        return {
          id: invite.id,
          sharerId: invite.sharer_id,
          sharerEmail: sharerProfile?.email ?? null,
          sharerName: sharerProfile
            ? this.formatDisplayName(sharerProfile)
            : null,
          sharedWithEmail: invite.shared_with_email,
          status: invite.status,
          createdAt: invite.created_at,
        };
      },
    );

    const sentInvites: HouseholdInviteSummary[] = sentPending.map((invite) => ({
      id: invite.id,
      sharerId: invite.sharer_id,
      sharerEmail: userEmail || null,
      sharerName: null,
      sharedWithEmail: invite.shared_with_email,
      status: invite.status,
      createdAt: invite.created_at,
    }));

    return {
      householdId,
      partner,
      incomingInvites,
      sentInvites,
    };
  }

  async invitePartner(
    userId: string,
    userEmail: string,
    rawPartnerEmail?: string,
  ): Promise<{
    success: boolean;
    invite: ProfileShareRecord;
    household: HouseholdStatusResponse;
  }> {
    const normalizedEmail = (rawPartnerEmail || '').trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      throw new BadRequestException(
        'Please enter a valid partner email address.',
      );
    }

    if (userEmail && normalizedEmail === userEmail.trim().toLowerCase()) {
      throw new BadRequestException(
        'You cannot invite your own email address.',
      );
    }

    const { partnerId } = await this.resolveActivePartnerId(userId, userEmail);
    if (partnerId) {
      throw new ConflictException(
        'Your account is already linked with a partner. Unlink first to invite someone else.',
      );
    }

    const [sentPending, incomingPending] = await Promise.all([
      this.householdRepository.findSentShares(userId, 'pending'),
      this.householdRepository.findIncomingShares(userId, userEmail, 'pending'),
    ]);

    const duplicateSent = sentPending.some(
      (invite) => invite.shared_with_email.toLowerCase() === normalizedEmail,
    );
    if (duplicateSent) {
      throw new ConflictException(
        'A pending invitation has already been sent to this email address.',
      );
    }

    const targetProfile =
      await this.householdRepository.findProfileByEmail(normalizedEmail);

    if (targetProfile) {
      const duplicateIncoming = incomingPending.some(
        (invite) => invite.sharer_id === targetProfile.id,
      );
      if (duplicateIncoming) {
        throw new ConflictException(
          'This partner has already sent you a pending invitation. Accept it instead.',
        );
      }
    }

    const invite = await this.householdRepository.createPendingShare(
      userId,
      normalizedEmail,
      targetProfile?.id ?? null,
    );

    const household = await this.getHouseholdStatus(userId, userEmail);
    return { success: true, invite, household };
  }

  async acceptInvite(
    userId: string,
    userEmail: string,
    inviteId?: string,
  ): Promise<{ success: boolean; household: HouseholdStatusResponse }> {
    const trimmedInviteId = (inviteId || '').trim();
    if (!trimmedInviteId) {
      throw new BadRequestException('inviteId is required.');
    }

    const invite =
      await this.householdRepository.findShareById(trimmedInviteId);
    if (!invite) {
      throw new NotFoundException('Invitation not found.');
    }

    const normalizedUserEmail = userEmail.trim().toLowerCase();
    const isRecipient =
      invite.shared_with_user_id === userId ||
      (Boolean(normalizedUserEmail) &&
        invite.shared_with_email.toLowerCase() === normalizedUserEmail);

    if (!isRecipient) {
      throw new ForbiddenException(
        'You do not have permission to accept this invitation.',
      );
    }

    if (invite.status !== 'pending') {
      throw new BadRequestException('This invitation is no longer pending.');
    }

    const { partnerId: myExistingPartner } = await this.resolveActivePartnerId(
      userId,
      userEmail,
    );
    if (myExistingPartner && myExistingPartner !== invite.sharer_id) {
      throw new ConflictException(
        'You are already linked to another partner. Unlink first before accepting.',
      );
    }

    const [sharerProfile] = await this.householdRepository.findProfilesByIds([
      invite.sharer_id,
    ]);
    const { partnerId: sharerExistingPartner } =
      await this.resolveActivePartnerId(
        invite.sharer_id,
        sharerProfile?.email || '',
      );
    if (sharerExistingPartner && sharerExistingPartner !== userId) {
      throw new ConflictException(
        'This user is already linked to another partner.',
      );
    }

    // Rule F6: Canonical synchronization across profile_shares, households, household_members & account_members
    await this.householdRepository.acceptShareAndEnsureReciprocal(
      invite.id,
      invite.sharer_id,
      userId,
      sharerProfile?.email ?? null,
    );
    await this.householdRepository.mergeUsersIntoHousehold(
      invite.sharer_id,
      userId,
    );
    await this.householdRepository.syncJointAccountsForCouple(
      invite.sharer_id,
      userId,
    );

    const household = await this.getHouseholdStatus(userId, userEmail);
    return { success: true, household };
  }

  async cancelInvite(
    userId: string,
    userEmail: string,
    inviteId?: string,
  ): Promise<{ success: boolean; household: HouseholdStatusResponse }> {
    const trimmedInviteId = (inviteId || '').trim();
    if (!trimmedInviteId) {
      throw new BadRequestException('inviteId is required.');
    }

    const invite =
      await this.householdRepository.findShareById(trimmedInviteId);
    if (!invite) {
      throw new NotFoundException('Invitation not found.');
    }

    const normalizedUserEmail = userEmail.trim().toLowerCase();
    const isSharer = invite.sharer_id === userId;
    const isRecipient =
      invite.shared_with_user_id === userId ||
      (Boolean(normalizedUserEmail) &&
        invite.shared_with_email.toLowerCase() === normalizedUserEmail);

    if (!isSharer && !isRecipient) {
      throw new ForbiddenException(
        'You do not have permission to cancel or decline this invitation.',
      );
    }

    if (invite.status !== 'pending') {
      throw new BadRequestException(
        'Only pending invitations can be canceled. Use unlink to end an active partnership.',
      );
    }

    await this.householdRepository.deleteShareById(invite.id);
    const household = await this.getHouseholdStatus(userId, userEmail);
    return { success: true, household };
  }

  async unlinkPartner(
    userId: string,
    userEmail: string,
  ): Promise<{ success: boolean; household: HouseholdStatusResponse }> {
    const { partnerId } = await this.resolveActivePartnerId(userId, userEmail);
    if (!partnerId) {
      throw new BadRequestException(
        'You do not have an active linked partner to unlink.',
      );
    }

    const [partnerProfile] = await this.householdRepository.findProfilesByIds([
      partnerId,
    ]);

    // Rule F6: Canonical unlink across profile_shares, households, household_members & account_members
    await this.householdRepository.deleteAllSharesBetween(
      userId,
      partnerId,
      userEmail,
      partnerProfile?.email ?? null,
    );
    await this.householdRepository.separateUsersIntoOwnHouseholds(
      userId,
      partnerId,
    );
    await this.householdRepository.detachJointAccountsForUnlink(
      userId,
      partnerId,
    );

    const household = await this.getHouseholdStatus(userId, userEmail);
    return { success: true, household };
  }

  private parseNonNegativeMinorParam(
    raw: string | undefined,
    paramName: string,
  ): number {
    if (raw === undefined || raw.trim() === '') {
      throw new BadRequestException(`${paramName} is required for fixed mode.`);
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new BadRequestException(
        `${paramName} must be a non-negative number.`,
      );
    }
    return Math.round(parsed * 100);
  }

  async getJointTopUp(
    userId: string,
    userEmail: string,
    query: JointTopUpQueryParams = {},
  ): Promise<JointTopUpResponse> {
    const rawMode = (query.mode || 'equal').trim().toLowerCase();
    if (
      rawMode !== 'equal' &&
      rawMode !== 'percentage' &&
      rawMode !== 'fixed'
    ) {
      throw new BadRequestException(
        'Invalid mode. Expected equal, percentage, or fixed.',
      );
    }
    const mode: JointContributionMode = rawMode;

    let myPercentage: number | undefined;
    if (mode === 'percentage') {
      if (
        query.myPercentage === undefined ||
        query.myPercentage.trim() === ''
      ) {
        throw new BadRequestException(
          'myPercentage (0-100) is required when mode is percentage.',
        );
      }
      const parsedPct = Number(query.myPercentage);
      if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
        throw new BadRequestException(
          'myPercentage must be a number between 0 and 100.',
        );
      }
      myPercentage = parsedPct;
    }

    let myFixedMinor: number | undefined;
    let partnerFixedMinor: number | null | undefined;
    if (mode === 'fixed') {
      myFixedMinor = this.parseNonNegativeMinorParam(
        query.myFixedAmount,
        'myFixedAmount',
      );
      if (
        query.partnerFixedAmount !== undefined &&
        query.partnerFixedAmount.trim() !== ''
      ) {
        partnerFixedMinor = this.parseNonNegativeMinorParam(
          query.partnerFixedAmount,
          'partnerFixedAmount',
        );
      } else {
        partnerFixedMinor = null;
      }
    }

    const now = new Date();
    const targetMonth = query.month
      ? parseInt(query.month, 10)
      : now.getUTCMonth() + 1;
    const targetYear = query.year
      ? parseInt(query.year, 10)
      : now.getUTCFullYear();

    if (
      !Number.isInteger(targetMonth) ||
      targetMonth < 1 ||
      targetMonth > 12 ||
      !Number.isInteger(targetYear) ||
      targetYear < 2000 ||
      targetYear > 2100
    ) {
      throw new BadRequestException(
        'month (1-12) and year (2000-2100) must be valid integers.',
      );
    }

    const includeExistingBalance =
      (query.includeExistingBalance || 'true').trim().toLowerCase() !== 'false';

    const { partnerId } = await this.resolveActivePartnerId(userId, userEmail);
    if (!partnerId) {
      return {
        hasPartner: false,
        partnerName: null,
        contributionMode: mode,
        month: targetMonth,
        year: targetYear,
        includeExistingBalance,
        jointAccounts: [],
        totalJointBalance: 0,
        totalJointRecurringMonthly: 0,
        currentMonthJointSpend: 0,
        recommendedTotalTopUp: 0,
        myContribution: {
          percentage: mode === 'percentage' ? (myPercentage ?? 50) : 100,
          monthlyTarget: 0,
          recommendedTopUp: 0,
        },
        partnerContribution: {
          name: null,
          percentage: 0,
          monthlyTarget: 0,
          recommendedTopUp: 0,
        },
        fundingGap: 0,
        surplus: 0,
        recurringBills: [],
      };
    }

    const [partnerProfile] = await this.householdRepository.findProfilesByIds([
      partnerId,
    ]);
    const partnerName = this.formatDisplayName(partnerProfile);
    const memberIds = [userId, partnerId];

    const rawJointAccounts =
      await this.householdRepository.findHouseholdJointAccounts(memberIds);
    const spendableJointAccounts = rawJointAccounts.filter((acc) =>
      isAccountEligibleForSafeToSpend(acc),
    );
    const jointAccountIds = spendableJointAccounts.map((acc) => acc.id);

    const { startDate, endDate } = getUtcMonthBounds(targetYear, targetMonth);
    const [recurringRows, jointTxs] = await Promise.all([
      this.householdRepository.findActiveRecurringForAccounts(
        jointAccountIds,
        memberIds,
      ),
      this.householdRepository.findVisibleJointTransactionsInRange(
        jointAccountIds,
        startDate,
        endDate,
      ),
    ]);

    const totalJointBalanceMinor = spendableJointAccounts.reduce(
      (sum, acc) => sum + Number(acc.balance_minor || 0),
      0,
    );

    const recurringBills = recurringRows.map((bill) => {
      const amountMinor = Math.round(Number(bill.amount || 0) * 100);
      const monthlyEquivalentMinor = normalizeRecurringToMonthlyMinor(
        amountMinor,
        bill.frequency,
      );
      return {
        id: bill.id,
        note: bill.note || 'Joint Recurring Bill',
        frequency: bill.frequency,
        amount: amountMinor / 100,
        monthlyEquivalent: monthlyEquivalentMinor / 100,
        monthlyEquivalentMinor,
        accountId: bill.account_id,
      };
    });

    const totalJointRecurringMonthlyMinor = recurringBills.reduce(
      (sum, bill) => sum + bill.monthlyEquivalentMinor,
      0,
    );

    const rawCurrentMonthJointSpendMinor = jointTxs.reduce((sum, tx) => {
      const minor = Number(tx.amount_minor || 0);
      return tx.type === 'refund' ? sum - minor : sum + minor;
    }, 0);
    const currentMonthJointSpendMinor = Math.max(
      0,
      rawCurrentMonthJointSpendMinor,
    );

    const recommendedTotalTopUpMinor = includeExistingBalance
      ? Math.max(
          0,
          totalJointRecurringMonthlyMinor - Math.max(0, totalJointBalanceMinor),
        )
      : totalJointRecurringMonthlyMinor;

    const split = calculateJointTopUpSplit({
      mode,
      targetMonthlyMinor: totalJointRecurringMonthlyMinor,
      recommendedTotalTopUpMinor,
      myPercentage,
      myFixedMinor,
      partnerFixedMinor,
    });

    return {
      hasPartner: true,
      partnerName,
      contributionMode: mode,
      month: targetMonth,
      year: targetYear,
      includeExistingBalance,
      jointAccounts: spendableJointAccounts.map((acc) => {
        const balanceMinor = Number(acc.balance_minor || 0);
        return {
          id: acc.id,
          name: acc.name,
          balance: balanceMinor / 100,
          balanceMinor,
        };
      }),
      totalJointBalance: totalJointBalanceMinor / 100,
      totalJointRecurringMonthly: totalJointRecurringMonthlyMinor / 100,
      currentMonthJointSpend: currentMonthJointSpendMinor / 100,
      recommendedTotalTopUp: recommendedTotalTopUpMinor / 100,
      myContribution: {
        percentage: split.myPercentage,
        monthlyTarget: split.myMonthlyTargetMinor / 100,
        recommendedTopUp: split.myTopUpMinor / 100,
      },
      partnerContribution: {
        name: partnerName,
        percentage: split.partnerPercentage,
        monthlyTarget: split.partnerMonthlyTargetMinor / 100,
        recommendedTopUp: split.partnerTopUpMinor / 100,
      },
      fundingGap: split.fundingGapMinor / 100,
      surplus: split.surplusMinor / 100,
      recurringBills: recurringBills.map((bill) => ({
        id: bill.id,
        note: bill.note,
        frequency: bill.frequency,
        amount: bill.amount,
        monthlyEquivalent: bill.monthlyEquivalent,
        accountId: bill.accountId,
      })),
    };
  }
}
