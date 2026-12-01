import { Inject, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';

export interface HouseholdProfileRecord {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
}

export interface ProfileShareRecord {
  id: string;
  sharer_id: string;
  shared_with_email: string;
  shared_with_user_id: string | null;
  status: 'pending' | 'accepted';
  created_at: string;
}

interface HouseholdMemberRow {
  household_id: string;
  user_id: string;
}

interface AccountOwnerRow {
  id: string;
  user_id: string;
  is_joint: boolean;
}

export interface JointAccountRecord {
  id: string;
  user_id: string;
  name: string;
  type: string;
  account_purpose: string | null;
  balance_minor: number;
  included_in_safe_to_spend: boolean;
  is_joint: boolean;
}

export interface JointRecurringRecord {
  id: string;
  user_id: string;
  account_id: string;
  amount: number;
  type: string;
  frequency: string;
  next_run_date: string;
  note: string | null;
}

export interface JointTransactionRecord {
  id: string;
  account_id: string;
  amount_minor: number;
  type: string;
  status: string | null;
}

@Injectable()
export class HouseholdRepository {
  constructor(
    @Inject('SUPABASE_CLIENT') private readonly supabase: SupabaseClient,
  ) {}

  async findHouseholdIdsByUser(userId: string): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('household_members')
      .select('household_id')
      .eq('user_id', userId);

    if (error) throw error;
    const rows =
      (data as unknown as Pick<HouseholdMemberRow, 'household_id'>[]) || [];
    return rows.map((row) => row.household_id);
  }

  async findHouseholdIdByUser(userId: string): Promise<string | null> {
    const ids = await this.findHouseholdIdsByUser(userId);
    return ids[0] || null;
  }

  async findHouseholdMembers(householdId: string): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('household_members')
      .select('user_id')
      .eq('household_id', householdId);

    if (error) throw error;
    const rows =
      (data as unknown as Pick<HouseholdMemberRow, 'user_id'>[]) || [];
    return rows.map((row) => row.user_id);
  }

  async findProfilesByIds(
    userIds: string[],
  ): Promise<HouseholdProfileRecord[]> {
    if (userIds.length === 0) return [];
    const { data, error } = await this.supabase
      .from('profiles')
      .select('id, email, first_name, last_name')
      .in('id', userIds);

    if (error) throw error;
    return data || [];
  }

  async findProfileByEmail(
    email: string,
  ): Promise<HouseholdProfileRecord | null> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('id, email, first_name, last_name')
      .ilike('email', email)
      .maybeSingle();

    if (error) throw error;
    return data || null;
  }

  private readonly SHARE_COLUMNS =
    'id, sharer_id, shared_with_email, shared_with_user_id, status, created_at';

  async findShareById(inviteId: string): Promise<ProfileShareRecord | null> {
    const response = await this.supabase
      .from('profile_shares')
      .select(this.SHARE_COLUMNS)
      .eq('id', inviteId)
      .maybeSingle();

    if (response.error) throw response.error;
    return response.data || null;
  }

  async findSentShares(
    userId: string,
    status?: 'pending' | 'accepted',
  ): Promise<ProfileShareRecord[]> {
    let query = this.supabase
      .from('profile_shares')
      .select(this.SHARE_COLUMNS)
      .eq('sharer_id', userId)
      .order('created_at', { ascending: false });

    if (status) {
      query = query.eq('status', status);
    }

    const response = await query;
    if (response.error) throw response.error;
    return response.data || [];
  }

  async findIncomingShares(
    userId: string,
    userEmail: string,
    status?: 'pending' | 'accepted',
  ): Promise<ProfileShareRecord[]> {
    const normalizedEmail = userEmail.trim().toLowerCase();
    const orFilters = [`shared_with_user_id.eq.${userId}`];
    if (normalizedEmail) {
      orFilters.push(`shared_with_email.ilike.${normalizedEmail}`);
    }

    let query = this.supabase
      .from('profile_shares')
      .select(this.SHARE_COLUMNS)
      .or(orFilters.join(','))
      .order('created_at', { ascending: false });

    if (status) {
      query = query.eq('status', status);
    }

    const response = await query;
    if (response.error) throw response.error;
    return response.data || [];
  }

  async createPendingShare(
    sharerId: string,
    sharedWithEmail: string,
    sharedWithUserId: string | null,
  ): Promise<ProfileShareRecord> {
    const response = await this.supabase
      .from('profile_shares')
      .insert({
        sharer_id: sharerId,
        shared_with_email: sharedWithEmail.trim().toLowerCase(),
        shared_with_user_id: sharedWithUserId,
        status: 'pending',
      })
      .select(this.SHARE_COLUMNS)
      .single();

    if (response.error) throw response.error;
    return response.data;
  }

  async acceptShareAndEnsureReciprocal(
    inviteId: string,
    sharerId: string,
    recipientId: string,
    sharerEmail: string | null,
  ): Promise<void> {
    const { error: acceptError } = await this.supabase
      .from('profile_shares')
      .update({
        status: 'accepted',
        shared_with_user_id: recipientId,
      })
      .eq('id', inviteId);

    if (acceptError) throw acceptError;

    // Ensure reciprocal accepted share exists so bidirectional RLS helpers work symmetrically
    if (sharerEmail) {
      const normalizedSharerEmail = sharerEmail.trim().toLowerCase();
      const { error: reciprocalError } = await this.supabase
        .from('profile_shares')
        .upsert(
          {
            sharer_id: recipientId,
            shared_with_email: normalizedSharerEmail,
            shared_with_user_id: sharerId,
            status: 'accepted',
          },
          { onConflict: 'sharer_id,shared_with_email' },
        );

      if (reciprocalError) throw reciprocalError;
    }
  }

  async deleteShareById(inviteId: string): Promise<void> {
    const { error } = await this.supabase
      .from('profile_shares')
      .delete()
      .eq('id', inviteId);

    if (error) throw error;
  }

  async deleteAllSharesBetween(
    userId: string,
    partnerId: string,
    userEmail?: string | null,
    partnerEmail?: string | null,
  ): Promise<void> {
    const conditions: string[] = [
      `and(sharer_id.eq.${userId},shared_with_user_id.eq.${partnerId})`,
      `and(sharer_id.eq.${partnerId},shared_with_user_id.eq.${userId})`,
    ];

    if (partnerEmail) {
      conditions.push(
        `and(sharer_id.eq.${userId},shared_with_email.ilike.${partnerEmail.trim().toLowerCase()})`,
      );
    }
    if (userEmail) {
      conditions.push(
        `and(sharer_id.eq.${partnerId},shared_with_email.ilike.${userEmail.trim().toLowerCase()})`,
      );
    }

    const { error } = await this.supabase
      .from('profile_shares')
      .delete()
      .or(conditions.join(','));

    if (error) throw error;
  }

  private async createPersonalHousehold(userId: string): Promise<string> {
    const createResponse = await this.supabase
      .from('households')
      .insert({})
      .select('id')
      .single();

    if (createResponse.error) throw createResponse.error;
    const householdRow = createResponse.data as Record<string, unknown>;
    const householdId = String(householdRow.id);

    const { error: memberError } = await this.supabase
      .from('household_members')
      .upsert(
        { household_id: householdId, user_id: userId, role: 'member' },
        { onConflict: 'household_id,user_id' },
      );

    if (memberError) throw memberError;
    return householdId;
  }

  async mergeUsersIntoHousehold(
    primaryUserId: string,
    joiningUserId: string,
  ): Promise<string> {
    let targetHouseholdId = await this.findHouseholdIdByUser(primaryUserId);
    if (!targetHouseholdId) {
      targetHouseholdId = await this.createPersonalHousehold(primaryUserId);
    }

    const joiningHouseholdIds =
      await this.findHouseholdIdsByUser(joiningUserId);
    const oldHouseholdIds = joiningHouseholdIds.filter(
      (id) => id !== targetHouseholdId,
    );

    if (oldHouseholdIds.length > 0) {
      const { error: removeOldError } = await this.supabase
        .from('household_members')
        .delete()
        .eq('user_id', joiningUserId)
        .in('household_id', oldHouseholdIds);

      if (removeOldError) throw removeOldError;
    }

    const { error: upsertError } = await this.supabase
      .from('household_members')
      .upsert(
        [
          {
            household_id: targetHouseholdId,
            user_id: primaryUserId,
            role: 'member',
          },
          {
            household_id: targetHouseholdId,
            user_id: joiningUserId,
            role: 'member',
          },
        ],
        { onConflict: 'household_id,user_id' },
      );

    if (upsertError) throw upsertError;

    // Clean up orphaned empty households left behind by the joining user
    for (const oldId of oldHouseholdIds) {
      const remaining = await this.findHouseholdMembers(oldId);
      if (remaining.length === 0) {
        await this.supabase.from('households').delete().eq('id', oldId);
      }
    }

    return targetHouseholdId;
  }

  async separateUsersIntoOwnHouseholds(
    userId: string,
    partnerId: string,
  ): Promise<string> {
    const userHouseholdIds = await this.findHouseholdIdsByUser(userId);
    let keptHouseholdId = userHouseholdIds[0] || null;

    if (!keptHouseholdId) {
      keptHouseholdId = await this.createPersonalHousehold(userId);
    }

    // Remove partner from every household shared with userId
    if (userHouseholdIds.length > 0) {
      const { error: detachError } = await this.supabase
        .from('household_members')
        .delete()
        .eq('user_id', partnerId)
        .in('household_id', userHouseholdIds);

      if (detachError) throw detachError;
    }

    // Ensure partner always belongs to their own personal household
    const partnerRemainingHouseholds =
      await this.findHouseholdIdsByUser(partnerId);
    if (partnerRemainingHouseholds.length === 0) {
      await this.createPersonalHousehold(partnerId);
    }

    return keptHouseholdId;
  }

  async syncJointAccountsForCouple(
    userAId: string,
    userBId: string,
  ): Promise<void> {
    const { data, error } = await this.supabase
      .from('accounts')
      .select('id, user_id, is_joint')
      .in('user_id', [userAId, userBId])
      .eq('is_joint', true);

    if (error) throw error;
    const jointAccounts = (data as unknown as AccountOwnerRow[]) || [];
    if (jointAccounts.length === 0) return;

    const memberships = jointAccounts.flatMap((account) => [
      {
        account_id: account.id,
        user_id: userAId,
        role: 'joint_owner',
        ownership_percentage: 50,
      },
      {
        account_id: account.id,
        user_id: userBId,
        role: 'joint_owner',
        ownership_percentage: 50,
      },
    ]);

    const { error: upsertError } = await this.supabase
      .from('account_members')
      .upsert(memberships, { onConflict: 'account_id,user_id' });

    if (upsertError) throw upsertError;
  }

  async detachJointAccountsForUnlink(
    userAId: string,
    userBId: string,
  ): Promise<void> {
    const { data, error } = await this.supabase
      .from('accounts')
      .select('id, user_id, is_joint')
      .in('user_id', [userAId, userBId]);

    if (error) throw error;
    const accounts = (data as unknown as AccountOwnerRow[]) || [];
    if (accounts.length === 0) return;

    const userAAccountIds = accounts
      .filter((acc) => acc.user_id === userAId)
      .map((acc) => acc.id);
    const userBAccountIds = accounts
      .filter((acc) => acc.user_id === userBId)
      .map((acc) => acc.id);

    if (userAAccountIds.length > 0) {
      const { error: removeBError } = await this.supabase
        .from('account_members')
        .delete()
        .eq('user_id', userBId)
        .in('account_id', userAAccountIds);
      if (removeBError) throw removeBError;
    }

    if (userBAccountIds.length > 0) {
      const { error: removeAError } = await this.supabase
        .from('account_members')
        .delete()
        .eq('user_id', userAId)
        .in('account_id', userBAccountIds);
      if (removeAError) throw removeAError;
    }

    // Restore 100% owner membership on each user's joint accounts after unlink
    const jointOwnerResets = accounts
      .filter((acc) => acc.is_joint)
      .map((acc) => ({
        account_id: acc.id,
        user_id: acc.user_id,
        role: 'owner',
        ownership_percentage: 100,
      }));

    if (jointOwnerResets.length > 0) {
      const { error: resetError } = await this.supabase
        .from('account_members')
        .upsert(jointOwnerResets, { onConflict: 'account_id,user_id' });
      if (resetError) throw resetError;
    }
  }

  async findHouseholdJointAccounts(
    memberIds: string[],
  ): Promise<JointAccountRecord[]> {
    if (memberIds.length === 0) return [];

    const { data, error } = await this.supabase
      .from('accounts')
      .select(
        'id, user_id, name, type, account_purpose, balance_minor, included_in_safe_to_spend, is_joint',
      )
      .in('user_id', memberIds)
      .eq('is_joint', true);

    if (error) throw error;
    return data || [];
  }

  async findActiveRecurringForAccounts(
    accountIds: string[],
    memberIds: string[],
  ): Promise<JointRecurringRecord[]> {
    if (accountIds.length === 0 || memberIds.length === 0) return [];

    const { data, error } = await this.supabase
      .from('recurring_transactions')
      .select(
        'id, user_id, account_id, amount, type, frequency, next_run_date, note',
      )
      .in('account_id', accountIds)
      .in('user_id', memberIds)
      .eq('is_active', true)
      .eq('type', 'expense');

    if (error) throw error;
    return data || [];
  }

  async findVisibleJointTransactionsInRange(
    accountIds: string[],
    startDate: string,
    endDate: string,
  ): Promise<JointTransactionRecord[]> {
    if (accountIds.length === 0) return [];

    const { data, error } = await this.supabase
      .from('transactions')
      .select('id, account_id, amount_minor, type, status')
      .in('account_id', accountIds)
      .eq('is_hidden', false)
      .neq('scope', 'private')
      .in('type', ['expense', 'refund'])
      .gte('date', startDate)
      .lt('date', endDate);

    if (error) throw error;
    return data || [];
  }
}
