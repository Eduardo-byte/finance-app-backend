import { Injectable, Optional } from '@nestjs/common';
import { AiService } from 'src/ai/services/ai.service';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import {
  Account,
  AgentData,
  AgentAction,
  Category,
  getStringParam,
  getFloatParam,
} from '../core/types';
import { buildSystemPrompt } from '../core/prompts';
import {
  AiChatMapper,
  AiFetchedState,
  createEmptyAiFetchedState,
} from '../mappers/ai-chat.mapper';
import { AiModelsDiscoveryResponseDto } from '../models/ai-chat.dto';
import { AiToolRegistry } from './tool-registry.service';
import { AiActionRouter } from './action-router.service';
import {
  AiCallerContext,
  AiHouseholdMemberRef,
  AiToolExecutorService,
} from './ai-tool-executor.service';
import { AccountsRepository } from 'src/repositories/accounts/accounts.repository';

type FetchedState = AiFetchedState;

function getRecordString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

@Injectable()
export class AiChatService {
  constructor(
    private readonly aiService: AiService,
    private readonly aiChatRepository: AiChatRepository,
    private readonly accountsRepository: AccountsRepository,
    private readonly aiToolRegistry: AiToolRegistry,
    private readonly aiActionRouter: AiActionRouter,
    @Optional()
    private readonly aiChatMapper: AiChatMapper = new AiChatMapper(),
    @Optional()
    private readonly aiToolExecutor?: AiToolExecutorService,
  ) {
    // Initialized
  }

  async getAvailableModels(): Promise<AiModelsDiscoveryResponseDto> {
    const discovery = await this.aiService.discoverAvailableModels();
    return this.aiChatMapper.toModelsDiscoveryResponse(discovery);
  }

  private async resolveCaller(
    caller?: AiCallerContext,
  ): Promise<AiCallerContext> {
    if (caller?.id) {
      return caller;
    }
    const user = await this.aiChatRepository.getUser();
    return { id: user.id, email: user.email };
  }

  async processChat(
    message: string,
    history: { role: string; content: string }[],
    provider = 'auto',
    model?: string,
    providerOrder?: readonly string[],
    caller?: AiCallerContext,
  ): Promise<Record<string, unknown>> {
    const fetchedState: FetchedState = createEmptyAiFetchedState();
    const activeUser = await this.resolveCaller(caller);

    let reply = '';
    let lastProviderUsed: string | undefined;
    let lastModelUsed: string | undefined;
    const lastActionResult: Record<string, unknown> | null = null;
    const actionsExecutedResults: Record<string, unknown>[] = [];
    let currentHistory = [...history];
    let lastAgentData: AgentData | null = null;

    // Proactively preload accounts, categories, profile, and household members via real Services
    let householdMembers: AiHouseholdMemberRef[] = [];
    if (this.aiToolExecutor) {
      try {
        householdMembers = await this.aiToolExecutor.preloadCoreContext(
          fetchedState,
          activeUser,
        );
      } catch (err) {
        console.warn('Error pre-loading core AI context:', err);
      }
    }

    const MAX_TURNS = 5;
    for (let turn = 1; turn <= MAX_TURNS; turn++) {
      const systemContext = this.aiChatMapper.toSystemContext(
        fetchedState,
        householdMembers,
      );
      const systemPrompt = buildSystemPrompt(systemContext);

      const completion = await this.aiService.getAiChatCompletion(
        systemPrompt,
        currentHistory,
        message,
        provider,
        model,
        providerOrder,
      );
      const { responseText } = completion;
      lastProviderUsed = completion.providerUsed;
      lastModelUsed = completion.modelUsed;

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

      // Ensure accounts & categories are loaded via real Services before mapping any mutation
      const hasMutation = actions.some(
        (act) => this.aiActionRouter.routeAction(act) === 'mutation',
      );

      if (hasMutation && this.aiToolExecutor) {
        if (!fetchedState.categories.loaded) {
          await this.aiToolExecutor.executeReadTool(
            { type: 'get_categories', parameters: {} },
            fetchedState,
            activeUser,
          );
        }
        if (!fetchedState.accounts.loaded) {
          await this.aiToolExecutor.executeReadTool(
            { type: 'get_accounts', parameters: {} },
            fetchedState,
            activeUser,
          );
        }
      }

      let returnedDraftResult: Record<string, unknown> | null = null;

      for (const action of actions) {
        const routeType = this.aiActionRouter.routeAction(action);

        if (routeType === 'fetch') {
          if (this.aiToolExecutor) {
            const executed = await this.aiToolExecutor.executeReadTool(
              action,
              fetchedState,
              activeUser,
            );
            if (executed) {
              hasFetchActions = true;
              console.log(
                `AI Agent dynamically executed service-backed read tool: ${action.type}`,
              );
            }
          }
        } else if (routeType === 'mutation') {
          // Mutation action - INSTEAD of executing directly, convert into a DRAFT returned to client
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
              ...(lastProviderUsed ? { providerUsed: lastProviderUsed } : {}),
              ...(lastModelUsed ? { modelUsed: lastModelUsed } : {}),
            };
            break;
          } else {
            // Temporary legacy path — replaced by 100% universal service-backed drafts in Milestone 9B.3
            const user = await this.aiChatRepository.getUser();
            const accounts = (fetchedState.accounts.data ||
              []) as unknown as Account[];
            const categories = (fetchedState.categories.data ||
              []) as unknown as Category[];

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
        return returnedDraftResult;
      }

      if (hasFetchActions) {
        currentHistory = [
          ...currentHistory,
          { role: 'assistant', content: responseText },
          {
            role: 'system',
            content:
              'Requested service-backed read/simulation tools executed successfully. The updated confirmed facts and projections are now loaded into your system context with exact UUIDs. Proceed to answer the user clearly in GBP (£).',
          },
        ];
        reply = agentData.reply;
      } else {
        reply = agentData.reply;
        break;
      }
    }

    return this.aiChatMapper.toChatResponse({
      reply,
      actionExecuted: lastActionResult,
      actionsExecuted: actionsExecutedResults,
      choices: lastAgentData?.choices || null,
      providerUsed: lastProviderUsed,
      modelUsed: lastModelUsed,
    });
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
  ): Record<string, unknown> | null {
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
          (c) =>
            getRecordString(c, 'name').toLowerCase() ===
            categoryName.toLowerCase(),
        );
        if (matched) {
          categoryId = getRecordString(matched, 'id') || undefined;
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
          getRecordString(a, 'name')
            .toLowerCase()
            .includes(accountNameParam.toLowerCase()),
        );
        if (matched) {
          accountId = getRecordString(matched, 'id') || undefined;
        }
      }

      if (
        !accountId &&
        fetchedState.accounts.loaded &&
        fetchedState.accounts.data &&
        fetchedState.accounts.data.length === 1
      ) {
        accountId =
          getRecordString(fetchedState.accounts.data[0], 'id') || undefined;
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
          : 'household';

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
          getRecordString(s, 'name')
            .toLowerCase()
            .includes(savingGoalNameParam.toLowerCase()),
        );
        if (matched) {
          savingGoalId = getRecordString(matched, 'id') || undefined;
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
