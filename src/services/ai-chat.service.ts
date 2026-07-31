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
  AgentAction,
  getStringParam,
  getFloatParam,
} from './ai/types';
import { buildSystemPrompt, SystemContext } from './ai/prompts';
import { AiToolRegistry } from './ai/tool-registry.service';
import { AiActionRouter } from './ai/action-router.service';
import { AccountsRepository } from 'src/repositories/accounts.repository';

interface FetchedState {
  accounts: { loaded: boolean; data: Account[] | null };
  categories: { loaded: boolean; data: Category[] | null };
  recentTransactions: { loaded: boolean; data: Transaction[] | null };
  budgets: { loaded: boolean; data: Budget[] | null };
  recurringBills: { loaded: boolean; data: RecurringBill[] | null };
  savingGoals: { loaded: boolean; data: SavingGoal[] | null };
}

function formatSystemContext(
  fetchedState: FetchedState,
  householdMembers?: { id: string; display_name: string }[],
): SystemContext {
  const context: SystemContext = {};

  if (householdMembers && householdMembers.length > 0) {
    context.householdMembers = householdMembers.map((m) => ({
      id: m.id,
      displayName: m.display_name,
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
        ?.map((acc) => `- ${acc.name} (${acc.type}): ${acc.balance.toFixed(2)}`)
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

@Injectable()
export class AiChatService {
  constructor(
    private readonly aiService: AiService,
    private readonly aiChatRepository: AiChatRepository,
    private readonly accountsRepository: AccountsRepository,
    private readonly aiToolRegistry: AiToolRegistry,
    private readonly aiActionRouter: AiActionRouter,
  ) {
    // Initialized
  }

  async processChat(
    message: string,
    history: { role: string; content: string }[],
    provider = 'local',
    model?: string,
  ): Promise<Record<string, unknown>> {
    const fetchedState: FetchedState = {
      accounts: { loaded: false, data: null },
      categories: { loaded: false, data: null },
      recentTransactions: { loaded: false, data: null },
      budgets: { loaded: false, data: null },
      recurringBills: { loaded: false, data: null },
      savingGoals: { loaded: false, data: null },
    };

    let reply = '';
    const lastActionResult: Record<string, unknown> | null = null;
    const actionsExecutedResults: Record<string, unknown>[] = [];
    let currentHistory = [...history];
    let lastAgentData: AgentData | null = null;

    // Proactively preload accounts, categories, and household members to eliminate hallucinations
    let householdMembers: { id: string; display_name: string }[] = [];
    try {
      householdMembers = await this.aiChatRepository.fetchHouseholdMembers();
    } catch (err) {
      console.warn('Error pre-loading household members:', err);
    }

    try {
      const accountsRes = await this.aiChatRepository.fetchAccounts();
      fetchedState.accounts = { loaded: true, data: accountsRes };
    } catch (err) {
      console.warn('Error pre-loading accounts:', err);
    }

    try {
      const categoriesRes = await this.aiChatRepository.fetchCategories();
      fetchedState.categories = { loaded: true, data: categoriesRes };
    } catch (err) {
      console.warn('Error pre-loading categories:', err);
    }

    const MAX_TURNS = 5;
    for (let turn = 1; turn <= MAX_TURNS; turn++) {
      const systemContext = formatSystemContext(fetchedState, householdMembers);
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
      lastAgentData = agentData;
      console.log(
        `[Turn ${turn}] Parsed AgentData:`,
        JSON.stringify(agentData, null, 2),
      );

      let actions: AgentAction[] = [];
      const unknownData = agentData as unknown;
      if (
        unknownData &&
        typeof unknownData === 'object' &&
        'type' in unknownData &&
        'parameters' in unknownData
      ) {
        const singleAction = unknownData as unknown as AgentAction;
        actions = [
          {
            type: singleAction.type,
            parameters: singleAction.parameters,
          },
        ];
      } else {
        actions =
          agentData.actions || (agentData.action ? [agentData.action] : []);
      }

      if (actions.length === 0) {
        reply = agentData.reply;
        break;
      }

      let hasFetchActions = false;

      // Check if there is any mutation action
      const hasMutation = actions.some(
        (act) => this.aiActionRouter.routeAction(act) === 'mutation',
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

      let returnedDraftResult: any = null;

      for (const action of actions) {
        const { type, parameters = {} } = action;
        const routeType = this.aiActionRouter.routeAction(action);

        if (routeType === 'fetch') {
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
          }
        } else if (routeType === 'mutation') {
          // Mutation action - INSTEAD of executing directly, we convert it into a DRAFT returned to the client!
          const draft = this.mapActionToDraft(action, fetchedState);
          if (draft) {
            returnedDraftResult = {
              reply:
                typeof agentData.reply === 'string' &&
                  agentData.reply.length > 0
                  ? agentData.reply
                  : responseText,
              actionExecuted: null,
              actionsExecuted: [],
              draft,
              choices: agentData.choices || null,
            };
            break;
          } else {
            // For non-transaction mutations (like create_account, create_category, create_budget, etc.)
            // we execute them directly on behalf of the AI!
            const user = await this.aiChatRepository.getUser();
            const accounts = fetchedState.accounts.data || [];
            const categories = fetchedState.categories.data || [];

            const result = await this.aiChatRepository.executeAction(
              action,
              user,
              categories,
              accounts,
            );
            if (result) {
              actionsExecutedResults.push(result);
            }
          }
        }
      }

      if (returnedDraftResult) {
        return returnedDraftResult as Record<string, unknown>;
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
      choices: lastAgentData?.choices || null,
    };
  }

  async confirmAction(
    draft: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const user = await this.aiChatRepository.getUser();
    if (draft && draft.type === 'create_account') {
      return this.aiChatRepository.confirmAccountDraft(
        draft as unknown as {
          name: string;
          account_type?: string;
          balance?: number;
        },
        user,
      );
    }
    return this.aiChatRepository.confirmTransactionDraft(
      draft as unknown as { amount: number; type: string },
      user,
    );
  }

  private mapActionToDraft(
    action: { type: string; parameters?: Record<string, unknown> },
    fetchedState: FetchedState,
  ): Record<string, any> | null {
    const type = action.type;
    const parameters = action.parameters || {};

    if (type === 'create_transaction') {
      const amountVal = getFloatParam(parameters, ['amount', 'value'], 0);
      const txType = getStringParam(parameters, [
        'type',
        'transaction_type',
      ]) as
        | 'income'
        | 'expense'
        | 'transfer'
        | 'saving'
        | 'debt_payment'
        | 'refund';
      const categoryName = getStringParam(parameters, [
        'category_name',
        'category',
        'categoryName',
      ]).trim();
      const description = getStringParam(
        parameters,
        ['note', 'description', 'memo'],
        categoryName || 'Logged via AI Copilot',
      );

      // Resolve Category ID if possible
      let categoryId: string | undefined;
      if (
        categoryName &&
        fetchedState.categories.loaded &&
        fetchedState.categories.data
      ) {
        const matched = fetchedState.categories.data.find(
          (c) => c.name.toLowerCase() === categoryName.toLowerCase(),
        );
        if (matched) {
          categoryId = matched.id;
        }
      }

      // Resolve Account ID
      let accountId: string | undefined;
      const accountNameParam = getStringParam(parameters, [
        'account_name',
        'account',
      ]);

      if (
        accountNameParam &&
        fetchedState.accounts.loaded &&
        fetchedState.accounts.data
      ) {
        const matched = fetchedState.accounts.data.find((a) =>
          a.name.toLowerCase().includes(accountNameParam.toLowerCase()),
        );
        if (matched) {
          accountId = matched.id;
        }
      }

      // Fallback: If only one account exists, use it. If multiple, don't guess (the prompt rule will handle this)
      if (
        !accountId &&
        fetchedState.accounts.loaded &&
        fetchedState.accounts.data
      ) {
        if (fetchedState.accounts.data.length === 1) {
          accountId = fetchedState.accounts.data[0].id;
        }
      }

      const scopeParam = getStringParam(parameters, [
        'scope',
        'transaction_scope',
      ]);
      const scope =
        scopeParam === 'private' ||
          scopeParam === 'shared' ||
          scopeParam === 'household'
          ? scopeParam
          : 'household'; // default scope as per PRD/rules

      // Resolve Saving Goal ID if type is saving
      let savingGoalId: string | undefined;
      const savingGoalNameParam = getStringParam(parameters, [
        'saving_goal_name',
        'saving_goal',
        'goal',
      ]);
      if (
        txType === 'saving' &&
        savingGoalNameParam &&
        fetchedState.savingGoals.loaded &&
        fetchedState.savingGoals.data
      ) {
        const matched = fetchedState.savingGoals.data.find((s) =>
          s.name.toLowerCase().includes(savingGoalNameParam.toLowerCase()),
        );
        if (matched) {
          savingGoalId = matched.id;
        }
      }

      const payerId = getStringParam(parameters, ['payer_id', 'payerId']);
      const allocatedUserId = getStringParam(parameters, [
        'allocated_user_id',
        'allocatedUserId',
      ]);
      const allocationMode = getStringParam(parameters, [
        'allocation_mode',
        'allocationMode',
      ]);

      return {
        amount: amountVal,
        description,
        categoryName: categoryName || 'Uncategorized',
        categoryId,
        accountId,
        savingGoalId,
        type: txType,
        scope,
        confidence: 0.95,
        needsConfirmation: true,
        payerId,
        allocatedUserId,
        allocationMode,
      };
    }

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
      const balanceVal = getFloatParam(
        parameters,
        ['balance', 'initial_balance', 'value'],
        0,
      );

      return {
        type: 'create_account',
        name,
        account_type: accType,
        balance: balanceVal,
        confidence: 0.95,
        needsConfirmation: true,
      };
    }

    return null;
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
