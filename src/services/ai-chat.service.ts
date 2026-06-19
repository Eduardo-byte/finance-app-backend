import { Injectable } from '@nestjs/common';
import { AiService } from 'src/services/ai.service';
import { AiChatRepository } from 'src/repositories/ai-chat.repository';
import {
  Account,
  Category,
  Transaction,
  Budget,
  RecurringBill,
  SavingGoal,
  AgentData,
} from './ai/types';
import { buildSystemPrompt, SystemContext } from './ai/prompts';

interface FetchedState {
  accounts: { loaded: boolean; data: Account[] | null };
  categories: { loaded: boolean; data: Category[] | null };
  recentTransactions: { loaded: boolean; data: Transaction[] | null };
  budgets: { loaded: boolean; data: Budget[] | null };
  recurringBills: { loaded: boolean; data: RecurringBill[] | null };
  savingGoals: { loaded: boolean; data: SavingGoal[] | null };
}

function formatSystemContext(fetchedState: FetchedState): SystemContext {
  const context: SystemContext = {};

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
          (acc) => `- ${acc.name} (${acc.type}): $${acc.balance.toFixed(2)}`,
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
          return `- ${tx.type === 'income' ? 'Income' : 'Expense'}: $${tx.amount} on ${tx.date} under "${catName}" (Note: "${tx.note || ''}")`;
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
          return `- Budget for "${catName}": Limit of $${b.amount.toFixed(2)} (Month: ${b.month}/${b.year})`;
        })
        .join('\n') || 'No category limits or budgets set';
  }

  if (fetchedState.recurringBills.loaded) {
    context.formattedBills =
      fetchedState.recurringBills.data
        ?.map(
          (b) =>
            `- Recurring Subscription/Bill: $${b.amount.toFixed(2)} (${b.frequency}), Next billing date: ${b.next_run_date || 'N/A'} (Note: "${b.note || ''}")`,
        )
        .join('\n') || 'No active recurring subscriptions or bills';
  }

  if (fetchedState.savingGoals.loaded) {
    context.formattedSavingGoals =
      fetchedState.savingGoals.data
        ?.map(
          (s) =>
            `- Saving Goal: "${s.name}" - Target: $${s.target_amount.toFixed(2)}, Current Saved: $${s.current_amount.toFixed(2)} (Target Date: ${s.target_date || 'N/A'})`,
        )
        .join('\n') || 'No savings goals set';
  }

  return context;
}

@Injectable()
export class AiChatService {
  constructor(
    private readonly aiService: AiService,
    private readonly aiChatRepository: AiChatRepository,
  ) {
    // Initialized
  }

  async processChat(
    message: string,
    history: { role: string; content: string }[],
    provider = 'local',
    model?: string,
  ) {
    // Get actual user from auth through the repository
    const user = await this.aiChatRepository.getUser();

    const fetchedState: FetchedState = {
      accounts: { loaded: false, data: null },
      categories: { loaded: false, data: null },
      recentTransactions: { loaded: false, data: null },
      budgets: { loaded: false, data: null },
      recurringBills: { loaded: false, data: null },
      savingGoals: { loaded: false, data: null },
    };

    let reply = '';
    let lastActionResult: Record<string, unknown> | null = null;
    const actionsExecutedResults: Record<string, unknown>[] = [];
    let currentHistory = [...history];

    const MAX_TURNS = 3;
    for (let turn = 1; turn <= MAX_TURNS; turn++) {
      const systemContext = formatSystemContext(fetchedState);
      const systemPrompt = buildSystemPrompt(systemContext);

      const { responseText } = await this.aiService.getAiChatCompletion(
        systemPrompt,
        currentHistory,
        message,
        provider,
        model,
      );

      console.log(`[Turn ${turn}] AI Copilot Agent Response:`, responseText);
      const agentData = this.cleanAndParseJson(
        responseText,
      ) as unknown as AgentData;

      const actions =
        agentData.actions || (agentData.action ? [agentData.action] : []);

      if (actions.length === 0) {
        reply = agentData.reply;
        break;
      }

      let hasFetchActions = false;

      // Auto-fetch accounts and categories for mutations if they aren't loaded yet
      const hasMutation = actions.some(
        (act) =>
          ![
            'fetch_accounts',
            'fetch_categories',
            'fetch_transactions',
            'fetch_budgets',
            'fetch_saving_goals',
            'fetch_recurring_transactions',
            'fetch_recurring_bills',
          ].includes(act.type),
      );

      if (hasMutation) {
        if (!fetchedState.categories.loaded) {
          const res = await this.aiChatRepository.fetchCategories();
          fetchedState.categories = {
            loaded: true,
            data: res,
          };
        }
        if (!fetchedState.accounts.loaded) {
          const res = await this.aiChatRepository.fetchAccounts();
          fetchedState.accounts = { loaded: true, data: res };
        }
      }

      for (const action of actions) {
        const { type, parameters = {} } = action;

        if (type === 'fetch_accounts') {
          const res = await this.aiChatRepository.fetchAccounts();
          fetchedState.accounts = { loaded: true, data: res };
          hasFetchActions = true;
          console.log('AI Agent dynamically executed: fetch_accounts');
        } else if (type === 'fetch_categories') {
          const res = await this.aiChatRepository.fetchCategories();
          fetchedState.categories = {
            loaded: true,
            data: res,
          };
          hasFetchActions = true;
          console.log('AI Agent dynamically executed: fetch_categories');
        } else if (type === 'fetch_transactions') {
          const limit =
            typeof parameters.limit === 'number' ? parameters.limit : 15;
          const res = await this.aiChatRepository.fetchTransactions(limit);
          fetchedState.recentTransactions = {
            loaded: true,
            data: res,
          };
          hasFetchActions = true;
          console.log(
            `AI Agent dynamically executed: fetch_transactions (limit: ${limit})`,
          );
        } else if (type === 'fetch_budgets') {
          const res = await this.aiChatRepository.fetchBudgets();
          fetchedState.budgets = { loaded: true, data: res };
          hasFetchActions = true;
          console.log('AI Agent dynamically executed: fetch_budgets');
        } else if (type === 'fetch_saving_goals') {
          const res = await this.aiChatRepository.fetchSavingGoals();
          fetchedState.savingGoals = {
            loaded: true,
            data: res,
          };
          hasFetchActions = true;
          console.log('AI Agent dynamically executed: fetch_saving_goals');
        } else if (
          type === 'fetch_recurring_transactions' ||
          type === 'fetch_recurring_bills'
        ) {
          const res = await this.aiChatRepository.fetchRecurringBills();
          fetchedState.recurringBills = {
            loaded: true,
            data: res,
          };
          hasFetchActions = true;
          console.log(
            'AI Agent dynamically executed: fetch_recurring_transactions',
          );
        } else {
          // Mutation action
          try {
            const result = await this.aiChatRepository.executeAction(
              action,
              user,
              fetchedState.categories.data || [],
              fetchedState.accounts.data || [],
            );
            if (result) {
              actionsExecutedResults.push(result);
              lastActionResult = result;

              // Dynamically update categories cache if category is created
              if (result.type === 'create_category' && result.data) {
                const catData = result.data as Record<string, unknown>;
                const catId = typeof catData.id === 'string' ? catData.id : '';
                const catName =
                  typeof catData.name === 'string' ? catData.name : '';
                const catType =
                  typeof catData.type === 'string' ? catData.type : 'expense';

                if (catId && catName) {
                  if (!fetchedState.categories.data)
                    fetchedState.categories.data = [];
                  fetchedState.categories.data.push({
                    id: catId,
                    name: catName,
                    type: catType,
                  });
                }
              }
            }
          } catch (actionErr) {
            console.warn(
              `AI Copilot failed to execute sequential action "${action.type}":`,
              actionErr instanceof Error ? actionErr.message : actionErr,
            );
          }
        }
      }

      if (hasFetchActions) {
        currentHistory = [
          ...currentHistory,
          { role: 'assistant', content: responseText },
          {
            role: 'system',
            content:
              'Requested fetch actions executed successfully. The requested data has been loaded into your system context. Please proceed to answer the user’s query.',
          },
        ];
        reply = agentData.reply;
      } else {
        reply = agentData.reply;
        break;
      }
    }

    return {
      reply,
      actionExecuted: lastActionResult,
      actionsExecuted: actionsExecutedResults,
    };
  }

  /**
   * Robust helper to clean up LLM Markdown codeblocks (e.g. ```json ... ```)
   * and parse raw JSON safely.
   */
  private cleanAndParseJson(text: string): Record<string, unknown> {
    let cleaned = text.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/, '')
        .trim();
    }
    try {
      return JSON.parse(cleaned) as Record<string, unknown>;
    } catch (err) {
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        try {
          const extracted = cleaned.substring(firstBrace, lastBrace + 1);
          return JSON.parse(extracted) as Record<string, unknown>;
        } catch {
          // Ignore and throw original
        }
      }
      throw err;
    }
  }
}
