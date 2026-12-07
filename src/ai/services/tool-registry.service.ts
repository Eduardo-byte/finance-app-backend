import { Injectable } from '@nestjs/common';
import { AgentAction } from '../core/types';

export const AI_READ_TOOLS = [
  // Core accounts, types, categories, natures
  'get_accounts',
  'fetch_accounts',
  'get_account_types',
  'get_categories',
  'fetch_categories',
  'get_expense_natures',
  // Dashboard & Safe-to-Spend v2
  'get_dashboard_summary',
  'get_safe_to_spend_breakdown',
  // Transactions & recurring bills
  'get_transactions',
  'fetch_transactions',
  'get_recurring_bills',
  'fetch_recurring_transactions',
  'fetch_recurring_bills',
  // Budgets & temporary/holiday budgets
  'get_budgets',
  'fetch_budgets',
  'get_temporary_budgets',
  'get_holiday_affordability',
  // Income sources & payday cycle
  'get_income_sources',
  // Financial calendar & daily projections
  'get_calendar_events',
  'get_outstanding_bills',
  'get_calendar_projection',
  // Debts & deterministic 0% balance transfer simulator
  'get_debts',
  'get_debt_summary',
  'get_debt_milestones',
  'simulate_balance_transfer',
  // Savings & emergency fund resilience
  'get_saving_goals',
  'fetch_saving_goals',
  'get_savings_resilience',
  // Couple settlements & household/profile
  'get_settlements',
  'get_household',
  // 24-month deterministic forecast & isolated what-if simulator
  'get_forecast',
  'get_forecast_summary',
  'get_scenarios',
  'simulate_what_if',
  // Analytics v2 & factual insights
  'get_analytics',
  'get_spending_drivers',
  // Calm financial alerts & preferences
  'get_alerts',
  'get_alert_preferences',
] as const;

export const AI_MUTATION_TOOLS = [
  // Accounts (3)
  'create_account',
  'update_account',
  'delete_account',
  // Account Types (3)
  'create_account_type',
  'update_account_type',
  'delete_account_type',
  // Categories (3)
  'create_category',
  'update_category',
  'delete_category',
  // Expense Natures (3)
  'create_expense_nature',
  'update_expense_nature',
  'delete_expense_nature',
  // Transactions & Splits (3)
  'create_transaction',
  'update_transaction',
  'delete_transaction',
  // Recurring Bills (4)
  'create_recurring_transaction',
  'update_recurring_transaction',
  'pay_recurring_transaction',
  'delete_recurring_transaction',
  // Budgets (3)
  'create_budget',
  'update_budget',
  'delete_budget',
  // Temporary / Holiday Budgets (3)
  'create_temporary_budget',
  'update_temporary_budget',
  'delete_temporary_budget',
  // Income Sources (3)
  'create_income_source',
  'update_income_source',
  'delete_income_source',
  // Financial Calendar (4)
  'create_calendar_event',
  'update_calendar_event',
  'reconcile_calendar_event',
  'delete_calendar_event',
  // Debts (5)
  'create_debt',
  'update_debt',
  'record_debt_payment',
  'mark_debt_paid',
  'delete_debt',
  // Savings (5)
  'create_saving_goal',
  'update_saving_goal',
  'contribute_saving_goal',
  'withdraw_saving_goal',
  'delete_saving_goal',
  // Settlements (2)
  'create_settlement',
  'delete_settlement',
  // Scenarios (4)
  'create_scenario',
  'update_scenario',
  'convert_scenario',
  'delete_scenario',
  // Alerts (2)
  'dismiss_alert',
  'update_alert_preferences',
  // Profile / Payday Settings (1)
  'update_user_profile',
] as const;

export const AI_DESTRUCTIVE_TOOLS = new Set<string>([
  'delete_account',
  'delete_account_type',
  'delete_category',
  'delete_expense_nature',
  'delete_transaction',
  'delete_recurring_transaction',
  'delete_budget',
  'delete_temporary_budget',
  'delete_income_source',
  'delete_calendar_event',
  'delete_debt',
  'delete_saving_goal',
  'delete_settlement',
  'delete_scenario',
  'convert_scenario',
]);

@Injectable()
export class AiToolRegistry {
  private readonly allowedFetchTools = new Set<string>(AI_READ_TOOLS);
  private readonly allowedMutationTools = new Set<string>(AI_MUTATION_TOOLS);

  isFetchAction(action: AgentAction): boolean {
    return this.allowedFetchTools.has(action.type);
  }

  isMutationAction(action: AgentAction): boolean {
    return this.allowedMutationTools.has(action.type);
  }

  isDestructiveAction(actionType: string): boolean {
    return AI_DESTRUCTIVE_TOOLS.has(actionType);
  }

  validateAction(action: AgentAction): boolean {
    if (!action || typeof action.type !== 'string') {
      return false;
    }
    return this.isFetchAction(action) || this.isMutationAction(action);
  }
}
