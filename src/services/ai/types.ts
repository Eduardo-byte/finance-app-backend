export interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
}

export interface Category {
  id: string;
  name: string;
  type: string;
}

export interface Transaction {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  categories: { name: string } | { name: string }[] | null;
  note?: string;
}

export interface Budget {
  id: string;
  amount: number;
  month: number;
  year: number;
  categories: { name: string } | { name: string }[] | null;
}

export interface RecurringBill {
  id: string;
  amount: number;
  frequency: string;
  next_run_date?: string;
  note?: string;
}

export interface SavingGoal {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date?: string;
}

export interface AgentAction {
  type: string;
  parameters?: Record<string, unknown>;
}

export interface AgentData {
  action?: AgentAction;
  actions?: AgentAction[];
  reply: string;
  choices?: { text: string; value: string }[] | null;
}

export function getStringParam(
  obj: Record<string, unknown>,
  keys: string[],
  defaultValue = '',
): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      return val;
    }
    if (typeof val === 'number') {
      return String(val);
    }
  }
  return defaultValue;
}

export function getFloatParam(
  obj: Record<string, unknown>,
  keys: string[],
  defaultValue = 0,
): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number') {
      return val;
    }
    if (typeof val === 'string') {
      const parsed = parseFloat(val);
      if (!isNaN(parsed)) {
        return parsed;
      }
    }
  }
  return defaultValue;
}

export function getIntParam(
  obj: Record<string, unknown>,
  keys: string[],
  defaultValue = 0,
): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number') {
      return Math.round(val);
    }
    if (typeof val === 'string') {
      const parsed = parseInt(val, 10);
      if (!isNaN(parsed)) {
        return parsed;
      }
    }
  }
  return defaultValue;
}
