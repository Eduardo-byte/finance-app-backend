import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { AiService } from 'src/ai/services/ai.service';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import {
  AgentAction,
  AgentData,
  AiActionDraft,
  AiConfirmedActionReceipt,
} from '../core/types';
import { stripGhostConfirmText } from '../core/draft-builder';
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

    const rawProfileOrder =
      fetchedState.household?.data?.profile?.ai_provider_order;
    const savedProfileOrder: string[] | undefined = Array.isArray(
      rawProfileOrder,
    )
      ? rawProfileOrder.filter(
          (item): item is string => typeof item === 'string',
        )
      : undefined;
    const effectiveProviderOrder: readonly string[] | undefined =
      providerOrder && providerOrder.length > 0
        ? providerOrder
        : savedProfileOrder;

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
        effectiveProviderOrder,
      );
      const { responseText } = completion;
      lastProviderUsed = completion.providerUsed;
      lastModelUsed = completion.modelUsed;

      console.log(`[Turn ${turn}] AI Copilot Agent Response:`, responseText);
      const agentData = this.cleanAndParseJson(
        responseText,
      ) as unknown as AgentData;
      lastAgentData = agentData;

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

      // Ensure accounts & categories are loaded via real Services before building any mutation draft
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
          // Rule F17: 100% of mutation tools MUST be intercepted into a confirmation draft.
          // Zero silent DB mutations or deletes are ever executed in processChat().
          const draft = this.mapActionToDraft(action, fetchedState);
          const draftReply =
            typeof agentData.reply === 'string' &&
            agentData.reply.trim().length > 0
              ? agentData.reply.trim()
              : `${draft.summary} Review the details below and tap Confirm to proceed.`;

          returnedDraftResult = this.aiChatMapper.toChatResponse({
            reply: draftReply,
            actionExecuted: null,
            actionsExecuted: [],
            choices: agentData.choices || null,
            nextSteps: agentData.nextSteps || null,
            draft,
            providerUsed: lastProviderUsed,
            modelUsed: lastModelUsed,
          });
          break;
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
              'Requested service-backed read/simulation tools executed successfully. The updated confirmed facts and deterministic projections are now loaded into your system context with exact UUIDs. Answer clearly in GBP (£), separate facts from projections, do NOT say "tap Confirm below" unless you emit a write mutation action, and include helpful nextSteps.',
          },
        ];
        reply = agentData.reply;
      } else {
        reply = agentData.reply;
        break;
      }
    }

    // Hard anti-ghost-confirm guard: never tell the user to tap Confirm when no draft card is attached
    const safeReply = stripGhostConfirmText(reply, false);

    return this.aiChatMapper.toChatResponse({
      reply: safeReply,
      actionExecuted: null,
      actionsExecuted: [],
      choices: lastAgentData?.choices || null,
      nextSteps: lastAgentData?.nextSteps || null,
      providerUsed: lastProviderUsed,
      modelUsed: lastModelUsed,
    });
  }

  async confirmAction(
    draft: Record<string, unknown>,
    caller?: AiCallerContext,
  ): Promise<AiConfirmedActionReceipt> {
    if (!this.aiToolExecutor) {
      throw new BadRequestException(
        'AI action executor is not initialized for confirmation.',
      );
    }
    const activeUser = await this.resolveCaller(caller);
    return this.aiToolExecutor.executeConfirmedAction(draft, activeUser);
  }

  private mapActionToDraft(
    action: AgentAction,
    fetchedState: FetchedState,
  ): AiActionDraft {
    return this.aiChatMapper.toActionDraft(action, fetchedState);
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
