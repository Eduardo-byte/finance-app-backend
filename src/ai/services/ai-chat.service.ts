import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { AiService } from 'src/ai/services/ai.service';
import { AiCredentialsService } from 'src/ai/services/ai-credentials.service';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import {
  AgentAction,
  AgentData,
  AiActionDraft,
  AiConfirmedActionReceipt,
} from '../core/types';
import { stripGhostConfirmText } from '../core/draft-builder';
import { normalizeProviderOrder, sanitizeAiTierModels } from '../core/models';
import {
  buildReceiptExtractionPrompt,
  buildSystemPrompt,
} from '../core/prompts';
import {
  AiChatMapper,
  AiFetchedState,
  createEmptyAiFetchedState,
} from '../mappers/ai-chat.mapper';
import {
  AiModelsDiscoveryResponseDto,
  LocalAiContextRequestDto,
  LocalAiContextResponseDto,
  LocalAiInterpretRequestDto,
  LocalAiInterpretResponseDto,
  LocalAiToolCallDto,
  ScanReceiptRequestDto,
  ScanReceiptResponseDto,
} from '../models/ai-chat.dto';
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
    @Optional()
    private readonly aiCredentialsService?: AiCredentialsService,
  ) {
    // Initialized
  }

  async getAvailableModels(
    caller?: AiCallerContext,
  ): Promise<AiModelsDiscoveryResponseDto> {
    const policy =
      this.aiCredentialsService && caller?.id
        ? await this.aiCredentialsService.resolveExecutionPolicy(caller.id)
        : undefined;
    const discovery = policy
      ? await this.aiService.discoverAvailableModels(policy)
      : await this.aiService.discoverAvailableModels();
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
    strictProviderOrder = false,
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

    const profileRecord = fetchedState.household?.data?.profile;
    const rawProfileOrder = profileRecord?.ai_provider_order;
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
    const localOnly = profileRecord?.ai_local_only === true;
    const tierModels = sanitizeAiTierModels(profileRecord?.ai_tier_models);
    const executionPolicy = this.aiCredentialsService
      ? await this.aiCredentialsService.resolveExecutionPolicy(activeUser.id)
      : undefined;

    const MAX_TURNS = 5;
    for (let turn = 1; turn <= MAX_TURNS; turn++) {
      const systemContext = this.aiChatMapper.toSystemContext(
        fetchedState,
        householdMembers,
      );
      const systemPrompt = buildSystemPrompt(systemContext);

      const hasRoutingOptions =
        localOnly ||
        Object.keys(tierModels).length > 0 ||
        strictProviderOrder ||
        Boolean(executionPolicy);
      const completion = hasRoutingOptions
        ? await this.aiService.getAiChatCompletion(
            systemPrompt,
            currentHistory,
            message,
            provider,
            model,
            effectiveProviderOrder,
            {
              localOnly,
              tierModels,
              ...(strictProviderOrder ? { strictProviderOrder: true } : {}),
              ...(executionPolicy ? { policy: executionPolicy } : {}),
            },
          )
        : await this.aiService.getAiChatCompletion(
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
      const agentData = this.parseAndNormalizeAgentResponse(responseText);
      lastAgentData = agentData;

      const actions = this.normalizeAgentActions(
        agentData as unknown as Record<string, unknown>,
      );

      if (actions.length === 0) {
        reply = this.resolveNonEmptyReply(agentData.reply, responseText);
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
    const safeReply = stripGhostConfirmText(
      this.resolveNonEmptyReply(reply, ''),
      false,
    );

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

  /**
   * Builds privacy-safe, RLS-enforced financial context and system instructions
   * for on-device Tier-1 LLM inference (LiteRT-LM / Pixel 11 AICore TPU).
   * Strictly executes read-only NestJS domain Services (zero cloud LLM spend,
   * zero mutations).
   */
  async buildLocalContext(
    request: LocalAiContextRequestDto = {},
    caller?: AiCallerContext,
  ): Promise<LocalAiContextResponseDto> {
    const fetchedState: FetchedState = createEmptyAiFetchedState();
    const activeUser = await this.resolveCaller(caller);
    const loadedTools: string[] = [];

    let householdMembers: AiHouseholdMemberRef[] = [];
    if (this.aiToolExecutor) {
      try {
        householdMembers = await this.aiToolExecutor.preloadCoreContext(
          fetchedState,
          activeUser,
        );
      } catch (err) {
        console.warn('Error pre-loading local AI core context:', err);
      }

      if (request.includeDashboardSummary !== false) {
        const executed = await this.aiToolExecutor.executeReadTool(
          { type: 'get_dashboard_summary', parameters: { view: 'personal' } },
          fetchedState,
          activeUser,
        );
        if (executed) {
          loadedTools.push('get_dashboard_summary');
        }
      }

      if (Array.isArray(request.requestedTools)) {
        for (const tool of request.requestedTools) {
          const candidate: AgentAction = {
            type: tool.type.trim(),
            parameters: tool.parameters ?? {},
          };
          if (this.aiActionRouter.routeAction(candidate) !== 'fetch') {
            continue;
          }
          const executed = await this.aiToolExecutor.executeReadTool(
            candidate,
            fetchedState,
            activeUser,
          );
          if (executed && !loadedTools.includes(candidate.type)) {
            loadedTools.push(candidate.type);
          }
        }
      }
    }

    const profileRecord = fetchedState.household?.data?.profile;
    const rawProfileOrder = profileRecord?.ai_provider_order;
    const savedProfileOrder: string[] | undefined = Array.isArray(
      rawProfileOrder,
    )
      ? rawProfileOrder.filter(
          (item): item is string => typeof item === 'string',
        )
      : undefined;

    const systemContext = this.aiChatMapper.toSystemContext(
      fetchedState,
      householdMembers,
    );
    const systemPrompt = buildSystemPrompt(systemContext);

    return {
      systemPrompt,
      loadedTools,
      localOnly: profileRecord?.ai_local_only === true,
      aiProviderOrder: normalizeProviderOrder(
        savedProfileOrder,
        process.env.AI_PROVIDER_ORDER,
      ),
      aiTierModels: sanitizeAiTierModels(profileRecord?.ai_tier_models),
    };
  }

  /**
   * Interprets raw text emitted by an on-device phone model using the exact
   * same tolerant JSON parser, deterministic read/simulation tools, and
   * 100% Human-in-the-Loop mutation draft interception (Rule F17) as cloud/Mac chat.
   */
  async interpretLocalResponse(
    request: LocalAiInterpretRequestDto,
    caller?: AiCallerContext,
  ): Promise<LocalAiInterpretResponseDto> {
    const fetchedState: FetchedState = createEmptyAiFetchedState();
    const activeUser = await this.resolveCaller(caller);
    const providerUsed = request.providerUsed?.trim() || 'on_device';
    const modelUsed = request.modelUsed?.trim() || 'Phone (On-Device)';

    let householdMembers: AiHouseholdMemberRef[] = [];
    if (this.aiToolExecutor) {
      try {
        householdMembers = await this.aiToolExecutor.preloadCoreContext(
          fetchedState,
          activeUser,
        );
      } catch (err) {
        console.warn('Error pre-loading local AI interpret context:', err);
      }

      if (Array.isArray(request.executedTools)) {
        for (const prevTool of request.executedTools) {
          const candidate: AgentAction = {
            type: prevTool.type.trim(),
            parameters: prevTool.parameters ?? {},
          };
          if (this.aiActionRouter.routeAction(candidate) === 'fetch') {
            await this.aiToolExecutor.executeReadTool(
              candidate,
              fetchedState,
              activeUser,
            );
          }
        }
      }
    }

    const agentData = this.parseAndNormalizeAgentResponse(request.rawResponse);
    const actions = this.normalizeAgentActions(
      agentData as unknown as Record<string, unknown>,
    );

    if (actions.length === 0) {
      const safeReply = stripGhostConfirmText(
        this.resolveNonEmptyReply(agentData.reply, request.rawResponse),
        false,
      );
      return {
        status: 'final',
        executedTools: [],
        response: this.aiChatMapper.toChatResponse({
          reply: safeReply,
          actionExecuted: null,
          actionsExecuted: [],
          choices: agentData.choices || null,
          nextSteps: agentData.nextSteps || null,
          providerUsed,
          modelUsed,
        }),
      };
    }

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

    const newlyExecuted: LocalAiToolCallDto[] = [];

    for (const action of actions) {
      const routeType = this.aiActionRouter.routeAction(action);

      if (routeType === 'fetch' && this.aiToolExecutor) {
        const executed = await this.aiToolExecutor.executeReadTool(
          action,
          fetchedState,
          activeUser,
        );
        if (executed) {
          newlyExecuted.push({
            type: action.type,
            parameters: action.parameters,
          });
        }
      } else if (routeType === 'mutation') {
        const draft = this.mapActionToDraft(action, fetchedState);
        const draftReply =
          typeof agentData.reply === 'string' &&
          agentData.reply.trim().length > 0
            ? agentData.reply.trim()
            : `${draft.summary} Review the details below and tap Confirm to proceed.`;

        return {
          status: 'final',
          executedTools: newlyExecuted,
          response: this.aiChatMapper.toChatResponse({
            reply: draftReply,
            actionExecuted: null,
            actionsExecuted: [],
            choices: agentData.choices || null,
            nextSteps: null,
            draft,
            providerUsed,
            modelUsed,
          }),
        };
      }
    }

    if (newlyExecuted.length > 0) {
      const refreshedContext = this.aiChatMapper.toSystemContext(
        fetchedState,
        householdMembers,
      );
      return {
        status: 'needs_tool_followup',
        executedTools: newlyExecuted,
        systemPrompt: buildSystemPrompt(refreshedContext),
        toolSummaryMessage:
          'Requested service-backed read/simulation tools executed successfully. The updated confirmed facts and deterministic projections are now loaded into your system context with exact UUIDs. Answer clearly in GBP (£), separate facts from projections, do NOT say "tap Confirm below" unless you emit a write mutation action, and include helpful nextSteps.',
      };
    }

    const safeReply = stripGhostConfirmText(
      this.resolveNonEmptyReply(agentData.reply, request.rawResponse),
      false,
    );
    return {
      status: 'final',
      executedTools: [],
      response: this.aiChatMapper.toChatResponse({
        reply: safeReply,
        actionExecuted: null,
        actionsExecuted: [],
        choices: agentData.choices || null,
        nextSteps: agentData.nextSteps || null,
        providerUsed,
        modelUsed,
      }),
    };
  }

  /**
   * Scans a UK receipt photo (via server multimodal vision OR zero-upload
   * on-device `rawExtractionJson`) and builds a 100% Human-in-the-Loop
   * `TransactionDraft` via `AiChatMapper.toActionDraft` with zero silent DB writes.
   */
  async scanReceipt(
    request: ScanReceiptRequestDto,
    caller?: AiCallerContext,
  ): Promise<ScanReceiptResponseDto> {
    const rawImage = request.imageBase64?.trim() ?? '';
    const rawLocalJson = request.rawExtractionJson?.trim() ?? '';
    if (!rawImage && !rawLocalJson) {
      throw new BadRequestException(
        'Provide either a receipt photo (imageBase64) or on-device rawExtractionJson.',
      );
    }

    const fetchedState: FetchedState = createEmptyAiFetchedState();
    const activeUser = await this.resolveCaller(caller);

    let householdMembers: AiHouseholdMemberRef[] = [];
    if (this.aiToolExecutor) {
      try {
        householdMembers = await this.aiToolExecutor.preloadCoreContext(
          fetchedState,
          activeUser,
        );
      } catch (err) {
        console.warn('Error pre-loading receipt scan context:', err);
      }
    }

    let rawResponseText = rawLocalJson;
    let providerUsed = request.providerUsed?.trim() || 'on_device';
    let modelUsed = request.modelUsed?.trim() || 'Phone Vision';

    if (!rawLocalJson) {
      const profileRecord = fetchedState.household?.data?.profile;
      const rawProfileOrder = profileRecord?.ai_provider_order;
      const savedProfileOrder: string[] | undefined = Array.isArray(
        rawProfileOrder,
      )
        ? rawProfileOrder.filter(
            (item): item is string => typeof item === 'string',
          )
        : undefined;
      const effectiveProviderOrder: readonly string[] | undefined =
        request.providerOrder && request.providerOrder.length > 0
          ? request.providerOrder
          : savedProfileOrder;
      const localOnly = profileRecord?.ai_local_only === true;
      const tierModels = sanitizeAiTierModels(profileRecord?.ai_tier_models);
      const executionPolicy = this.aiCredentialsService
        ? await this.aiCredentialsService.resolveExecutionPolicy(activeUser.id)
        : undefined;

      const receiptPrompt = buildReceiptExtractionPrompt({
        accounts: fetchedState.accounts?.data ?? [],
        categories: fetchedState.categories?.data ?? [],
        householdMembers: householdMembers.map((m) => ({
          id: m.id,
          displayName: m.display_name,
        })),
        userNote: request.note?.trim() || undefined,
      });

      const userPrompt = request.note?.trim()
        ? `Extract this UK receipt into the required JSON schema. Additional user note: ${request.note.trim()}`
        : 'Extract this UK receipt into the required JSON schema.';

      const completion = await this.aiService.getAiVisionCompletion(
        receiptPrompt,
        userPrompt,
        rawImage,
        request.mimeType || 'image/jpeg',
        request.provider || 'auto',
        request.model,
        effectiveProviderOrder,
        {
          localOnly,
          tierModels,
          ...(request.strictProviderOrder ? { strictProviderOrder: true } : {}),
          ...(executionPolicy ? { policy: executionPolicy } : {}),
        },
      );

      rawResponseText = completion.responseText;
      providerUsed = completion.providerUsed;
      modelUsed = completion.modelUsed;
    }

    const parsed = this.parseReceiptExtractionJson(
      rawResponseText,
      request.note,
    );
    const description = parsed.lineItemsSummary
      ? `${parsed.merchant} (${parsed.lineItemsSummary})`
      : parsed.merchant;

    const draft = this.mapActionToDraft(
      {
        type: 'create_transaction',
        parameters: {
          amount: parsed.amount,
          type: 'expense',
          account_name: parsed.accountName || undefined,
          category_name: parsed.categoryName,
          note: description,
          date: parsed.date,
          scope: parsed.scope,
          responsibility_type: parsed.responsibilityType,
          allocation_mode: parsed.allocationMode,
          status: 'posted',
        },
      },
      fetchedState,
    );

    const draftWithConfidence: Record<string, unknown> = {
      ...(draft as unknown as Record<string, unknown>),
      confidence: parsed.confidence,
    };

    const amountStr =
      parsed.amount > 0 ? `£${parsed.amount.toFixed(2)}` : '£0.00';
    const reply =
      parsed.amount > 0
        ? `I scanned your receipt from ${parsed.merchant} for ${amountStr} (${parsed.categoryName}). Review or edit the details below, then tap Confirm to save.`
        : `I read the receipt from ${parsed.merchant}, but could not confirm the total cleanly. Tap Edit below to enter the £ amount and review before confirming.`;

    return {
      reply,
      draft: draftWithConfidence,
      extraction: {
        merchant: parsed.merchant,
        amount: parsed.amount,
        date: parsed.date,
        categoryName: parsed.categoryName,
        lineItemsSummary: parsed.lineItemsSummary,
        confidence: parsed.confidence,
      },
      providerUsed,
      modelUsed,
    };
  }

  private parseReceiptAmount(raw: unknown): number {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      return Math.round(raw * 100) / 100;
    }
    if (typeof raw === 'string') {
      const cleaned = raw.replace(/[£$,\s]/g, '');
      const parsed = Number.parseFloat(cleaned);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return Math.round(parsed * 100) / 100;
      }
    }
    return 0;
  }

  private normalizeReceiptDate(raw: unknown): string {
    const today = new Date().toISOString().split('T')[0];
    if (typeof raw !== 'string') return today;
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const ukMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (ukMatch) {
      const day = ukMatch[1].padStart(2, '0');
      const month = ukMatch[2].padStart(2, '0');
      const year = ukMatch[3].length === 2 ? `20${ukMatch[3]}` : ukMatch[3];
      return `${year}-${month}-${day}`;
    }
    return today;
  }

  private parseReceiptExtractionJson(
    rawText: string,
    userNote?: string,
  ): {
    merchant: string;
    amount: number;
    date: string;
    categoryName: string;
    accountName: string;
    scope: 'household' | 'shared' | 'private';
    responsibilityType:
      | 'personal'
      | 'agreed_responsibility'
      | 'reimbursable_split';
    allocationMode: 'mine' | 'equal_split' | 'partner';
    lineItemsSummary: string;
    confidence: number;
  } {
    let record: Record<string, unknown> = {};
    try {
      record = this.cleanAndParseJson(rawText);
    } catch {
      record = {};
    }

    const pickStr = (...keys: string[]): string => {
      for (const key of keys) {
        const val = record[key];
        if (typeof val === 'string' && val.trim().length > 0) {
          return val.trim();
        }
      }
      return '';
    };

    const merchant =
      pickStr('merchant', 'store', 'vendor', 'shop', 'description') ||
      'Receipt Purchase';
    const amount = this.parseReceiptAmount(
      record.amount ??
        record.total ??
        record.total_amount ??
        record.totalAmount,
    );
    const date = this.normalizeReceiptDate(record.date ?? record.receiptDate);
    const categoryName =
      pickStr('categoryName', 'category_name', 'category') || 'Groceries';
    const accountName = pickStr('accountName', 'account_name', 'account');
    const lineItemsSummary = pickStr(
      'lineItemsSummary',
      'line_items_summary',
      'items',
    ).slice(0, 120);

    const rawScope = pickStr('scope').toLowerCase();
    const scope: 'household' | 'shared' | 'private' =
      rawScope === 'private' || rawScope === 'shared' ? rawScope : 'household';

    const noteIndicatesSplit =
      typeof userNote === 'string' &&
      /\b(50\/50|split|half|shared with|share with)\b/i.test(userNote);

    const rawAlloc = pickStr('allocationMode', 'allocation_mode').toLowerCase();
    const allocationMode: 'mine' | 'equal_split' | 'partner' =
      noteIndicatesSplit || rawAlloc === 'equal_split'
        ? 'equal_split'
        : rawAlloc === 'partner'
          ? 'partner'
          : 'mine';

    const rawResp = pickStr(
      'responsibilityType',
      'responsibility_type',
    ).toLowerCase();
    const responsibilityType:
      | 'personal'
      | 'agreed_responsibility'
      | 'reimbursable_split' =
      allocationMode === 'equal_split' || rawResp === 'reimbursable_split'
        ? 'reimbursable_split'
        : rawResp === 'agreed_responsibility'
          ? 'agreed_responsibility'
          : 'personal';

    const rawConf = Number(record.confidence);
    const confidence =
      Number.isFinite(rawConf) && rawConf > 0 && rawConf <= 1
        ? Math.round(rawConf * 100) / 100
        : amount > 0
          ? 0.85
          : 0.4;

    return {
      merchant,
      amount,
      date,
      categoryName,
      accountName,
      scope,
      responsibilityType,
      allocationMode,
      lineItemsSummary,
      confidence,
    };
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

  private normalizeSingleAction(raw: unknown): AgentAction | null {
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return { type: raw.trim(), parameters: {} };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    const obj = raw as Record<string, unknown>;
    const fnObj =
      obj.function && typeof obj.function === 'object'
        ? (obj.function as Record<string, unknown>)
        : null;
    const rawType =
      obj.type ?? obj.name ?? obj.tool ?? obj.action ?? fnObj?.name;
    if (typeof rawType !== 'string' || rawType.trim().length === 0) {
      return null;
    }
    const rawParams =
      obj.parameters ??
      obj.arguments ??
      obj.args ??
      obj.params ??
      fnObj?.arguments;
    let parameters: Record<string, unknown> = {};
    if (
      rawParams &&
      typeof rawParams === 'object' &&
      !Array.isArray(rawParams)
    ) {
      parameters = rawParams as Record<string, unknown>;
    } else if (
      typeof rawParams === 'string' &&
      rawParams.trim().startsWith('{')
    ) {
      try {
        const parsedParams = JSON.parse(rawParams) as unknown;
        if (
          parsedParams &&
          typeof parsedParams === 'object' &&
          !Array.isArray(parsedParams)
        ) {
          parameters = parsedParams as Record<string, unknown>;
        }
      } catch {
        // Ignore malformed argument string; keep empty parameters
      }
    }
    return { type: rawType.trim(), parameters };
  }

  private normalizeAgentActions(
    record: Record<string, unknown>,
  ): AgentAction[] {
    if (!record || typeof record !== 'object') {
      return [];
    }
    if ('type' in record && 'parameters' in record) {
      const single = this.normalizeSingleAction(record);
      return single ? [single] : [];
    }
    const rawList = Array.isArray(record.actions)
      ? record.actions
      : Array.isArray(record.tool_calls)
        ? record.tool_calls
        : record.action
          ? [record.action]
          : [];
    return rawList
      .map((item) => this.normalizeSingleAction(item))
      .filter((item): item is AgentAction => item !== null);
  }

  private extractReplyString(
    record: Record<string, unknown>,
  ): string | undefined {
    const candidateKeys = [
      'reply',
      'response',
      'message',
      'answer',
      'text',
      'content',
    ] as const;

    for (const key of candidateKeys) {
      const val = record[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        return val.trim();
      }
    }

    // Handle nested wrappers occasionally returned by local models (e.g. { data: { reply: "..." } })
    const nested = record.data ?? record.result ?? record.output;
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      return this.extractReplyString(nested as Record<string, unknown>);
    }

    return undefined;
  }

  private resolveNonEmptyReply(
    candidate: unknown,
    rawFallback: string,
  ): string {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
    const trimmedRaw = rawFallback.trim();
    if (
      trimmedRaw.length > 0 &&
      !trimmedRaw.startsWith('{') &&
      !trimmedRaw.startsWith('[')
    ) {
      return trimmedRaw;
    }
    return 'I processed your request, but the selected AI model returned an empty reply. Please try asking again or switch models above.';
  }

  /**
   * Parses structured agent JSON while tolerating key drift (e.g. local Ollama
   * models emitting {"response": "..."} or {"message": "..."} instead of
   * {"reply": "..."}) as well as plain prose responses without crashing.
   */
  private parseAndNormalizeAgentResponse(rawText: string): AgentData {
    const trimmed = (rawText ?? '').trim();
    if (!trimmed) {
      return {
        reply:
          "I didn't receive a response from that AI model. Please try again or switch models above.",
        actions: [],
        choices: null,
        nextSteps: null,
      };
    }

    try {
      const parsed = this.cleanAndParseJson(trimmed);
      const normalizedReply = this.extractReplyString(parsed) ?? '';
      return {
        ...(parsed as unknown as AgentData),
        reply: normalizedReply,
      };
    } catch {
      // Local models occasionally answer in plain text despite format='json'; treat as a direct reply
      return {
        reply: trimmed,
        actions: [],
        choices: null,
        nextSteps: null,
      };
    }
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
