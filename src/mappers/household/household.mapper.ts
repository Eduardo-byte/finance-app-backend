import { Injectable } from '@nestjs/common';
import {
  HouseholdProfileRecord,
  JointAccountRecord,
  JointRecurringRecord,
  ProfileShareRecord,
} from 'src/repositories/household/household.repository';
import { normalizeRecurringToMonthlyMinor } from 'src/utils/accounts/account-eligibility.util';

export interface MappedHouseholdPartnerSummary {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
}

export interface MappedHouseholdInviteSummary {
  id: string;
  sharerId: string;
  sharerEmail: string | null;
  sharerName: string | null;
  sharedWithEmail: string;
  status: 'pending' | 'accepted';
  createdAt: string;
}

export interface MappedHouseholdJointAccount {
  id: string;
  name: string;
  balance: number;
  balanceMinor: number;
}

export interface MappedHouseholdRecurringBill {
  id: string;
  note: string;
  frequency: string;
  amount: number;
  monthlyEquivalent: number;
  monthlyEquivalentMinor: number;
  accountId: string;
}

@Injectable()
export class HouseholdMapper {
  formatDisplayName(
    profile: HouseholdProfileRecord | null | undefined,
  ): string {
    const raw =
      profile?.first_name?.trim() ||
      profile?.email?.split('@')[0]?.trim() ||
      'Partner';
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  toPartnerSummary(
    partnerId: string,
    profile: HouseholdProfileRecord | undefined,
  ): MappedHouseholdPartnerSummary {
    return {
      id: partnerId,
      email: profile?.email ?? null,
      firstName: profile?.first_name ?? null,
      lastName: profile?.last_name ?? null,
      displayName: this.formatDisplayName(profile),
    };
  }

  toIncomingInviteSummary(
    invite: ProfileShareRecord,
    sharerProfile: HouseholdProfileRecord | undefined,
  ): MappedHouseholdInviteSummary {
    return {
      id: invite.id,
      sharerId: invite.sharer_id,
      sharerEmail: sharerProfile?.email ?? null,
      sharerName: sharerProfile ? this.formatDisplayName(sharerProfile) : null,
      sharedWithEmail: invite.shared_with_email,
      status: invite.status,
      createdAt: invite.created_at,
    };
  }

  toSentInviteSummary(
    invite: ProfileShareRecord,
    userEmail: string,
  ): MappedHouseholdInviteSummary {
    return {
      id: invite.id,
      sharerId: invite.sharer_id,
      sharerEmail: userEmail || null,
      sharerName: null,
      sharedWithEmail: invite.shared_with_email,
      status: invite.status,
      createdAt: invite.created_at,
    };
  }

  toJointAccountSummary(
    account: JointAccountRecord,
  ): MappedHouseholdJointAccount {
    const balanceMinor = Number(account.balance_minor || 0);
    return {
      id: account.id,
      name: account.name,
      balance: balanceMinor / 100,
      balanceMinor,
    };
  }

  toRecurringBillSummary(
    bill: JointRecurringRecord,
  ): MappedHouseholdRecurringBill {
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
  }
}
