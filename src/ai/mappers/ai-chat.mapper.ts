import { Injectable } from '@nestjs/common';
import { SystemContext } from '../core/prompts';
import {
  Account,
  Budget,
  Category,
  RecurringBill,
  SavingGoal,
  Transaction,
} from '../core/types';

export interface AiFetchedState {
  accounts: { loaded: boolean; data: Account[] | null };
  categories: { loaded: boolean; data: Category[] | null };
  recentTransactions: { loaded: boolean; data: Transaction[] | null };
  budgets: { loaded: boolean; data: Budget[] | null };
  recurringBills: { loaded: boolean; data: RecurringBill[] | null };
  savingGoals: { loaded: boolean; data: SavingGoal[] | null };
}

@Injectable()
export class AiChatMapper {
  toSystemContext(
    fetchedState: AiFetchedState,
    householdMembers?: { id: string; display_name: string }[],
  ): SystemContext {
    const context: SystemContext = {};

    if (householdMembers && householdMembers.length > 0) {
      context.householdMembers = householdMembers.map((member) => ({
        id: member.id,
        displayName: member.display_name,
      }));
    }

    if (fetchedState.accounts.loaded) {
      context.totalBalance = fetchedState.accounts.data
        ? fetchedState.accounts.data.reduce(
            (acc, curr) => acc + (curr.balance || 0),
            0,
          )
        : 0;
      context.formattedAccounts =
        fetchedState.accounts.data
          ?.map(
            (acc) => `- ${acc.name} (${acc.type}): ${acc.balance.toFixed(2)}`,
          )
          .join('\n') || 'No accounts linked';
    }

    if (fetchedState.categories.loaded) {
      context.formattedCategories =
        fetchedState.categories.data
          ?.map((cat) => `- ${cat.name} (${cat.type})`)
          .join('\n') || 'No categories custom created';
    }

    if (fetchedState.recentTransactions.loaded) {
      context.formattedTransactions =
        fetchedState.recentTransactions.data
          ?.map((tx) => {
            const catRaw = tx.categories;
            const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
            const catName = cat?.name || 'Uncategorized';
            return `- ${tx.type === 'income' ? 'Income' : 'Expense'}: ${tx.amount} on ${tx.date} under "${catName}" (Note: "${tx.note || ''}")`;
          })
          .join('\n') || 'No recent transactions';
    }

    if (fetchedState.budgets.loaded) {
      context.formattedBudgets =
        fetchedState.budgets.data
          ?.map((b) => {
            const catRaw = b.categories;
            const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
            const catName = cat?.name || 'Category';
            return `- Budget for "${catName}": Limit of ${b.amount.toFixed(2)} (Month: ${b.month}/${b.year})`;
          })
          .join('\n') || 'No category limits or budgets set';
    }

    if (fetchedState.recurringBills.loaded) {
      context.formattedBills =
        fetchedState.recurringBills.data
          ?.map(
            (b) =>
              `- Recurring Subscription/Bill: ${b.amount.toFixed(2)} (${b.frequency}), Next billing date: ${b.next_run_date || 'N/A'} (Note: "${b.note || ''}")`,
          )
          .join('\n') || 'No active recurring subscriptions or bills';
    }

    if (fetchedState.savingGoals.loaded) {
      context.formattedSavingGoals =
        fetchedState.savingGoals.data
          ?.map(
            (s) =>
              `- Saving Goal: "${s.name}" - Target: ${s.target_amount.toFixed(2)}, Current Saved: ${s.current_amount.toFixed(2)} (Target Date: ${s.target_date || 'N/A'})`,
          )
          .join('\n') || 'No savings goals set';
    }

    return context;
  }

  toChatResponse(params: {
    reply: string;
    actionExecuted: unknown;
    actionsExecuted: unknown[];
    choices: unknown;
  }): Record<string, unknown> {
    return {
      reply: params.reply,
      actionExecuted: params.actionExecuted,
      actionsExecuted: params.actionsExecuted,
      choices: params.choices,
    };
  }
}
