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
] as const;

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

  validateAction(action: AgentAction): boolean {
    if (!action || typeof action.type !== 'string') {
      return false;
    }
    return this.isFetchAction(action) || this.isMutationAction(action);
  }
}
