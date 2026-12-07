import { Injectable } from '@nestjs/common';
import { AgentAction } from '../core/types';

@Injectable()
export class AiToolRegistry {
  private readonly allowedFetchTools = [
    'fetch_accounts',
    'fetch_categories',
    'fetch_transactions',
    'fetch_budgets',
    'fetch_saving_goals',
    'fetch_recurring_transactions',
    'fetch_recurring_bills',
  ];

  private readonly allowedMutationTools = [
    'create_category',
    'create_transaction',
    'update_transaction',
    'delete_transaction',
    'create_budget',
    'update_budget',
    'delete_budget',
    'create_saving_goal',
    'update_saving_goal',
    'delete_saving_goal',
    'create_recurring_transaction',
    'update_recurring_transaction',
    'delete_recurring_transaction',
    'create_account',
  ];

  isFetchAction(action: AgentAction): boolean {
    return this.allowedFetchTools.includes(action.type);
  }

  isMutationAction(action: AgentAction): boolean {
    return this.allowedMutationTools.includes(action.type);
  }

  validateAction(action: AgentAction): boolean {
    if (!action || typeof action.type !== 'string') {
      return false;
    }
    return this.isFetchAction(action) || this.isMutationAction(action);
  }
}
