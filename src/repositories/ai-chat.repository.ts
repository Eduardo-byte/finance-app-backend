import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { User } from '@supabase/supabase-js';
import {
  Account,
  Category,
  Transaction,
  Budget,
  RecurringBill,
  SavingGoal,
  AgentAction,
  getStringParam,
  getFloatParam,
  getIntParam,
} from 'src/services/ai/types';

@Injectable()
export class AiChatRepository {
  constructor(private readonly supabaseService: SupabaseService) { }

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getUser(): Promise<User> {
    const { data, error } = await this.getClient().auth.getUser();
    if (error || !data.user) {
      throw new Error('User not found or unauthenticated');
    }
    return data.user;
  }

  // --- Dynamic AI Fetch Actions ---

  async fetchHouseholdMembers(): Promise<
    { id: string; display_name: string }[]
  > {
    const { data: memberRecs } = await this.getClient()
      .from('household_members')
      .select('household_id');

    interface HouseholdMemberRecord {
      household_id: string;
      user_id: string;
    }

    interface HouseholdMemberQueryResult {
      user_id: string;
      profiles: {
        first_name: string | null;
        email: string | null;
      } | null;
    }

    const householdId = (
      memberRecs as unknown as HouseholdMemberRecord[] | null
    )?.[0]?.household_id;
    if (!householdId) return [];

    const { data: members } = await this.getClient()
      .from('household_members')
      .select('user_id, profiles(first_name, email)')
      .eq('household_id', householdId);

    return (
      (members as unknown as HouseholdMemberQueryResult[] | null)?.map((m) => {
        const p = m.profiles;
        const name = p?.first_name || p?.email?.split('@')[0] || 'Member';
        return {
          id: m.user_id,
          display_name: name.charAt(0).toUpperCase() + name.slice(1),
        };
      }) || []
    );
  }

  async fetchAccounts(): Promise<Account[]> {
    const res = await this.getClient().from('accounts').select('*');
    if (res.error) throw res.error;
    return (res.data as Account[]) || [];
  }

  async fetchCategories(): Promise<Category[]> {
    const res = await this.getClient().from('categories').select('*');
    if (res.error) throw res.error;
    return (res.data as Category[]) || [];
  }

  async fetchTransactions(limit: number): Promise<Transaction[]> {
    const res = await this.getClient()
      .from('transactions')
      .select('*, categories(name)')
      .order('date', { ascending: false })
      .limit(limit);
    if (res.error) throw res.error;
    return (res.data as Transaction[]) || [];
  }

  async fetchBudgets(): Promise<Budget[]> {
    const res = await this.getClient()
      .from('budgets')
      .select('*, categories(name)');
    if (res.error) throw res.error;
    return (res.data as Budget[]) || [];
  }

  async fetchSavingGoals(): Promise<SavingGoal[]> {
    const res = await this.getClient().from('saving_goals').select('*');
    if (res.error) throw res.error;
    return (res.data as SavingGoal[]) || [];
  }

  async fetchRecurringBills(): Promise<RecurringBill[]> {
    const res = await this.getClient()
      .from('recurring_transactions')
      .select('*')
      .eq('is_active', true);
    if (res.error) throw res.error;
    return (res.data as RecurringBill[]) || [];
  }

  // --- AI Mutation Actions ---

  async executeAction(
    action: AgentAction,
    user: User,
    categories: Category[],
    accounts: Account[],
  ): Promise<Record<string, unknown> | null> {
    const { type, parameters = {} } = action;
    let actionExecutedResult: Record<string, unknown> | null = null;
    const supabase = this.getClient();

    if (type === 'create_account') {
      const name = getStringParam(parameters, [
        'name',
        'account_name',
        'accountName',
      ]).trim();
      const accType = getStringParam(
        parameters,
        ['type', 'account_type', 'accountType'],
        'bank',
      );
      const balanceVal = getFloatParam(parameters, [
        'balance',
        'initial_balance',
        'value',
      ]);

      if (!name) {
        throw new Error('Account name is missing from parameters');
      }

      const accRes = await supabase
        .from('accounts')
        .insert({
          name,
          type: accType,
          balance: balanceVal || 0,
          user_id: user.id,
        })
        .select()
        .single();

      if (accRes.error) throw accRes.error;
      accounts.push(accRes.data as Account);
      actionExecutedResult = {
        type: 'create_account',
        data: accRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully created Account: ${name}`);
    } else if (type === 'create_category') {
      const name = getStringParam(parameters, [
        'name',
        'category_name',
        'categoryName',
      ]).trim();
      const catType = getStringParam(
        parameters,
        ['type', 'category_type', 'categoryType'],
        'expense',
      );

      if (!name) {
        throw new Error('Category name is missing from parameters');
      }

      // Check if category already exists (case-insensitive) to prevent duplicates
      const selectRes = await supabase
        .from('categories')
        .select('*')
        .eq('user_id', user.id)
        .eq('type', catType)
        .ilike('name', name)
        .maybeSingle();

      if (selectRes.error) throw selectRes.error;
      const existingCat: Category | null = selectRes.data as Category | null;

      if (existingCat) {
        actionExecutedResult = {
          type: 'create_category',
          data: existingCat as unknown as Record<string, unknown>,
        };
        console.log(
          `AI Agent matched existing Category "${name}" instead of duplicating`,
        );
      } else {
        const catRes = await supabase
          .from('categories')
          .insert({ name, type: catType, user_id: user.id })
          .select()
          .single();

        if (catRes.error) throw catRes.error;
        categories.push(catRes.data as Category);
        actionExecutedResult = {
          type: 'create_category',
          data: catRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully created Category: ${name}`);
      }
    } else if (type === 'create_transaction') {
      const amountVal = getFloatParam(parameters, ['amount', 'value']);
      const txType = getStringParam(
        parameters,
        ['type', 'transaction_type'],
        'expense',
      );
      const category_name = getStringParam(parameters, [
        'category_name',
        'category',
        'categoryName',
      ]).trim();
      const note = getStringParam(
        parameters,
        ['note', 'description', 'memo'],
        category_name || 'Logged via AI Copilot',
      );
      const date = getStringParam(
        parameters,
        ['date'],
        new Date().toISOString().split('T')[0],
      );

      if (isNaN(amountVal) || amountVal <= 0) {
        throw new Error('Invalid transaction amount');
      }

      // Resolve Category ID
      let categoryId: string | null = null;
      if (category_name) {
        const matchedCat = categories?.find(
          (c) => c.name.toLowerCase() === category_name.toLowerCase(),
        );
        if (matchedCat) {
          categoryId = matchedCat.id;
        } else {
          // Auto-check or auto-create category
          const checkRes = await supabase
            .from('categories')
            .select('*')
            .eq('user_id', user.id)
            .eq('type', txType)
            .ilike('name', category_name)
            .maybeSingle();

          if (checkRes.error) throw checkRes.error;
          const existingCat: Category | null = checkRes.data as Category | null;

          if (existingCat) {
            categoryId = existingCat.id;
          } else {
            const createRes = await supabase
              .from('categories')
              .insert({ name: category_name, type: txType, user_id: user.id })
              .select()
              .single();

            if (createRes.error) throw createRes.error;
            categories.push(createRes.data as Category);
            categoryId = (createRes.data as Category).id;
            console.log(
              `AI Agent auto-created missing Category: ${category_name}`,
            );
          }
        }
      }

      // Resolve Account ID (defaults to first account)
      let accountId: string | null = null;
      if (accounts && accounts.length > 0) {
        accountId = accounts[0].id;
      } else {
        throw new Error(
          'No financial accounts available to log this transaction.',
        );
      }

      // Log transaction
      const txRes = await supabase
        .from('transactions')
        .insert({
          user_id: user.id,
          account_id: accountId,
          category_id: categoryId,
          amount: amountVal,
          type: txType,
          date: date,
          note: note,
          created_by_id: user.id,
          paid_by_id:
            getStringParam(parameters, ['payer_id', 'payerId']) || user.id,
        })
        .select()
        .single();

      if (txRes.error) throw txRes.error;
      actionExecutedResult = {
        type: 'create_transaction',
        data: txRes.data as Record<string, unknown>,
      };
      console.log(
        `AI Agent successfully logged Transaction: $${amountVal} - ${note}`,
      );
    } else if (type === 'update_transaction') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Transaction update ID is missing');
      const updates: Record<string, unknown> = {};
      if (parameters.amount)
        updates.amount = getFloatParam(parameters, ['amount']);
      if (parameters.type) updates.type = getStringParam(parameters, ['type']);
      if (parameters.note) updates.note = getStringParam(parameters, ['note']);
      if (parameters.date) updates.date = getStringParam(parameters, ['date']);

      const catNameParam = getStringParam(parameters, ['category_name']);
      if (catNameParam) {
        const matchedCat = categories?.find(
          (c) => c.name.toLowerCase() === catNameParam.toLowerCase(),
        );
        if (matchedCat) {
          updates.category_id = matchedCat.id;
        }
      }

      const updateRes = await supabase
        .from('transactions')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (updateRes.error) throw updateRes.error;
      actionExecutedResult = {
        type: 'update_transaction',
        data: updateRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully updated Transaction: ${id}`);
    } else if (type === 'delete_transaction') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Transaction delete ID is missing');

      const deleteRes = await supabase
        .from('transactions')
        .delete()
        .eq('id', id)
        .select()
        .single();

      if (deleteRes.error) throw deleteRes.error;
      actionExecutedResult = {
        type: 'delete_transaction',
        data: deleteRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully deleted Transaction: ${id}`);
    } else if (type === 'create_budget') {
      const category_name = getStringParam(parameters, ['category_name']);
      const amountVal = getFloatParam(parameters, ['amount']);
      const month = getIntParam(
        parameters,
        ['month'],
        new Date().getMonth() + 1,
      );
      const year = getIntParam(parameters, ['year'], new Date().getFullYear());

      if (!category_name)
        throw new Error('Category name is missing for budget');

      if (isNaN(amountVal) || amountVal <= 0)
        throw new Error('Invalid budget amount');

      let categoryId: string | null = null;
      const matchedCat = categories?.find(
        (c) => c.name.toLowerCase() === category_name.toLowerCase(),
      );
      if (matchedCat) {
        categoryId = matchedCat.id;
      } else {
        const catRes = await supabase
          .from('categories')
          .insert({ name: category_name, type: 'expense', user_id: user.id })
          .select()
          .single();
        if (catRes.error) throw catRes.error;
        categories.push(catRes.data as Category);
        categoryId = (catRes.data as Category).id;
      }

      const budgetRes = await supabase
        .from('budgets')
        .insert({
          user_id: user.id,
          category_id: categoryId,
          amount: amountVal,
          month,
          year,
        })
        .select()
        .single();

      if (budgetRes.error) throw budgetRes.error;
      actionExecutedResult = {
        type: 'create_budget',
        data: budgetRes.data as Record<string, unknown>,
      };
      console.log(
        `AI Agent successfully created Budget: $${amountVal} for ${category_name}`,
      );
    } else if (type === 'update_budget') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Budget update ID is missing');
      const updates: Record<string, unknown> = {};
      if (parameters.amount)
        updates.amount = getFloatParam(parameters, ['amount']);

      const updateRes = await supabase
        .from('budgets')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (updateRes.error) throw updateRes.error;
      actionExecutedResult = {
        type: 'update_budget',
        data: updateRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully updated Budget: ${id}`);
    } else if (type === 'delete_budget') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Budget delete ID is missing');

      const deleteRes = await supabase
        .from('budgets')
        .delete()
        .eq('id', id)
        .select()
        .single();

      if (deleteRes.error) throw deleteRes.error;
      actionExecutedResult = {
        type: 'delete_budget',
        data: deleteRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully deleted Budget: ${id}`);
    } else if (type === 'create_saving_goal') {
      const name = getStringParam(parameters, ['name']);
      const targetVal = getFloatParam(parameters, ['target_amount']);
      const currentVal = getFloatParam(parameters, ['current_amount']);
      const targetDate = getStringParam(parameters, ['target_date']);

      if (!name) throw new Error('Saving goal name is missing');
      if (isNaN(targetVal) || targetVal <= 0)
        throw new Error('Invalid saving goal target');

      const goalRes = await supabase
        .from('saving_goals')
        .insert({
          user_id: user.id,
          name,
          target_amount: targetVal,
          current_amount: currentVal,
          target_date: targetDate || null,
        })
        .select()
        .single();

      if (goalRes.error) throw goalRes.error;
      actionExecutedResult = {
        type: 'create_saving_goal',
        data: goalRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully created Saving Goal: ${name}`);
    } else if (type === 'update_saving_goal') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Saving goal ID is missing for update');
      const updates: Record<string, unknown> = {};
      if (parameters.name) updates.name = getStringParam(parameters, ['name']);
      if (parameters.target_amount)
        updates.target_amount = getFloatParam(parameters, ['target_amount']);
      if (parameters.current_amount !== undefined)
        updates.current_amount = getFloatParam(parameters, ['current_amount']);
      if (parameters.target_date)
        updates.target_date = getStringParam(parameters, ['target_date']);

      const updateRes = await supabase
        .from('saving_goals')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (updateRes.error) throw updateRes.error;
      actionExecutedResult = {
        type: 'update_saving_goal',
        data: updateRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully updated Saving Goal: ${id}`);
    } else if (type === 'delete_saving_goal') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Saving goal ID is missing for delete');

      const deleteRes = await supabase
        .from('saving_goals')
        .delete()
        .eq('id', id)
        .select()
        .single();

      if (deleteRes.error) throw deleteRes.error;
      actionExecutedResult = {
        type: 'delete_saving_goal',
        data: deleteRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully deleted Saving Goal: ${id}`);
    } else if (type === 'create_recurring_transaction') {
      const amountVal = getFloatParam(parameters, ['amount']);
      const frequency = getStringParam(parameters, ['frequency'], 'monthly');
      const note = getStringParam(parameters, ['note'], 'Subscription');
      const nextDate = getStringParam(
        parameters,
        ['next_run_date'],
        new Date().toISOString().split('T')[0],
      );

      if (isNaN(amountVal) || amountVal <= 0)
        throw new Error('Invalid subscription amount');

      const subRes = await supabase
        .from('recurring_transactions')
        .insert({
          user_id: user.id,
          amount: amountVal,
          frequency,
          note,
          next_run_date: nextDate,
          is_active: true,
        })
        .select()
        .single();

      if (subRes.error) throw subRes.error;
      actionExecutedResult = {
        type: 'create_recurring_transaction',
        data: subRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully created Subscription: ${note}`);
    } else if (type === 'update_recurring_transaction') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Subscription ID is missing for update');
      const updates: Record<string, unknown> = {};
      if (parameters.amount)
        updates.amount = getFloatParam(parameters, ['amount']);
      if (parameters.frequency)
        updates.frequency = getStringParam(parameters, ['frequency']);
      if (parameters.note) updates.note = getStringParam(parameters, ['note']);
      if (parameters.next_run_date)
        updates.next_run_date = getStringParam(parameters, ['next_run_date']);

      const updateRes = await supabase
        .from('recurring_transactions')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (updateRes.error) throw updateRes.error;
      actionExecutedResult = {
        type: 'update_recurring_transaction',
        data: updateRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully updated Subscription: ${id}`);
    } else if (type === 'delete_recurring_transaction') {
      const id = getStringParam(parameters, ['id']);
      if (!id) throw new Error('Subscription ID is missing for delete');

      const deleteRes = await supabase
        .from('recurring_transactions')
        .delete()
        .eq('id', id)
        .select()
        .single();

      if (deleteRes.error) throw deleteRes.error;
      actionExecutedResult = {
        type: 'delete_recurring_transaction',
        data: deleteRes.data as Record<string, unknown>,
      };
      console.log(`AI Agent successfully deleted Subscription: ${id}`);
    }

    return actionExecutedResult;
  }

  async confirmTransactionDraft(
    draft: {
      amount: number;
      type: string;
      categoryName?: string;
      categoryId?: string;
      accountId?: string;
      description?: string;
      scope?: string;
      date?: string;
      payerId?: string;
    },
    user: User,
  ): Promise<Record<string, unknown>> {
    const supabase = this.getClient();

    // 1. Resolve Category ID
    let categoryId = draft.categoryId;
    const categoryName = draft.categoryName;
    if (!categoryId && categoryName) {
      const categories = await this.fetchCategories();
      const matched = categories.find(
        (c) => c.name.toLowerCase() === categoryName.toLowerCase(),
      );
      if (matched) {
        categoryId = matched.id;
      } else {
        const catRes = await supabase
          .from('categories')
          .insert({
            name: categoryName,
            type: draft.type || 'expense',
            user_id: user.id,
          })
          .select()
          .single();
        if (catRes.error) throw catRes.error;
        const data = catRes.data as { id: string };
        categoryId = data.id;
      }
    }

    // 2. Resolve Account ID
    let accountId = draft.accountId;
    if (!accountId) {
      const accounts = await this.fetchAccounts();
      if (accounts && accounts.length > 0) {
        accountId = accounts[0].id;
      } else {
        throw new Error(
          'No financial accounts available to log this transaction.',
        );
      }
    }

    // 3. Create the transaction
    const date = draft.date || new Date().toISOString().split('T')[0];
    const scope = draft.scope || 'household';
    const isHidden = scope === 'private';

    const txRes = await supabase
      .from('transactions')
      .insert({
        user_id: user.id,
        account_id: accountId,
        category_id: categoryId || null,
        amount: draft.amount,
        type: draft.type || 'expense',
        date,
        note: draft.description || 'Confirmed via AI Assistant',
        scope,
        is_hidden: isHidden,
        created_by_id: user.id,
        paid_by_id: draft.payerId || user.id,
      })
      .select()
      .single();

    if (txRes.error) throw txRes.error;
    return txRes.data as Record<string, unknown>;
  }

  async confirmAccountDraft(
    draft: {
      name: string;
      account_type?: string;
      balance?: number;
    },
    user: User,
  ): Promise<Record<string, unknown>> {
    const supabase = this.getClient();
    const name = draft.name.trim();
    const accType = draft.account_type || 'bank';
    const balance = draft.balance || 0;

    const accRes = await supabase
      .from('accounts')
      .insert({
        name,
        type: accType,
        balance,
        user_id: user.id,
      })
      .select()
      .single();

    if (accRes.error) throw accRes.error;
    return accRes.data as Record<string, unknown>;
  }
}
