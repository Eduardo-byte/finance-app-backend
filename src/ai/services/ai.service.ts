import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  AI_MODEL_CATALOG,
  AI_MODELS,
  AI_PROVIDER_ORDER_PRESETS,
  AiCloudOrLocalProvider,
  AiProviderTier,
  AiTierModelPreferences,
  extractServerExecutableProviders,
  normalizeProviderOrder,
  resolveProviderForModel,
} from '../core/models';
import {
  OllamaHostDiscoveryResult,
  OllamaProviderService,
} from '../providers/ollama-provider.service';
import { GeminiProviderService } from '../providers/gemini-provider.service';
import { OpenAiProviderService } from '../providers/openai-provider.service';

export interface AiCompletionResult {
  responseText: string;
  providerUsed: AiCloudOrLocalProvider;
  modelUsed: string;
}

export interface AiModelsDiscoveryData {
  defaultProviderOrder: AiProviderTier[];
  presets: typeof AI_PROVIDER_ORDER_PRESETS;
  catalog: typeof AI_MODEL_CATALOG;
  providers: {
    openai: { configured: boolean; defaultModel: string };
    gemini: { configured: boolean; defaultModel: string };
    ollama: OllamaHostDiscoveryResult & { defaultModel: string };
  };
}

export interface AiRoutingExecutionOptions {
  localOnly?: boolean;
  tierModels?: AiTierModelPreferences;
  strictProviderOrder?: boolean;
}

@Injectable()
export class AiService {
  constructor(
    private readonly ollamaProvider: OllamaProviderService,
    private readonly geminiProvider: GeminiProviderService,
    private readonly openaiProvider: OpenAiProviderService,
  ) {}

  private resolveDefaultModelForProvider(
    provider: AiCloudOrLocalProvider,
  ): string {
    if (provider === 'openai') {
      return process.env.OPENAI_MODEL?.trim() || AI_MODELS.openai.defaultModel;
    }
    if (provider === 'gemini') {
      return process.env.GEMINI_MODEL?.trim() || AI_MODELS.gemini.defaultModel;
    }
    return process.env.OLLAMA_MODEL?.trim() || AI_MODELS.ollama.defaultModel;
  }

  private resolveDirectProvider(
    preferredProvider?: string,
    model?: string,
  ): AiCloudOrLocalProvider | null {
    const modelProvider = resolveProviderForModel(model);
    if (modelProvider) {
      return modelProvider;
    }

    const normalized = preferredProvider?.trim().toLowerCase();
    if (normalized === 'openai') return 'openai';
    if (normalized === 'gemini') return 'gemini';
    if (normalized === 'ollama' || normalized === 'local-chat') return 'ollama';
    return null;
  }

  private async invokeSingleCompletion(
    provider: AiCloudOrLocalProvider,
    systemPrompt: string,
    userPrompt: string,
    model?: string,
  ): Promise<AiCompletionResult> {
    const targetModel =
      model && model !== 'default'
        ? model
        : this.resolveDefaultModelForProvider(provider);

    if (provider === 'openai') {
      const responseText = await this.openaiProvider.getCompletion(
        systemPrompt,
        userPrompt,
        model,
      );
      return { responseText, providerUsed: 'openai', modelUsed: targetModel };
    }

    if (provider === 'gemini') {
      const responseText = await this.geminiProvider.getCompletion(
        systemPrompt,
        userPrompt,
        model,
      );
      return { responseText, providerUsed: 'gemini', modelUsed: targetModel };
    }

    if (typeof this.ollamaProvider.getCompletionWithMeta === 'function') {
      const res = await this.ollamaProvider.getCompletionWithMeta(
        systemPrompt,
        userPrompt,
        model,
      );
      return {
        responseText: res.text,
        providerUsed: 'ollama',
        modelUsed: res.modelUsed,
      };
    }

    const responseText = await this.ollamaProvider.getCompletion(
      systemPrompt,
      userPrompt,
      model,
    );
    return { responseText, providerUsed: 'ollama', modelUsed: targetModel };
  }

  private async invokeSingleChatCompletion(
    provider: AiCloudOrLocalProvider,
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    model?: string,
  ): Promise<AiCompletionResult> {
    const targetModel =
      model && model !== 'default'
        ? model
        : this.resolveDefaultModelForProvider(provider);

    if (provider === 'openai') {
      const responseText = await this.openaiProvider.getChatCompletion(
        systemPrompt,
        history,
        message,
        model,
      );
      return { responseText, providerUsed: 'openai', modelUsed: targetModel };
    }

    if (provider === 'gemini') {
      const responseText = await this.geminiProvider.getChatCompletion(
        systemPrompt,
        history,
        message,
        model,
      );
      return { responseText, providerUsed: 'gemini', modelUsed: targetModel };
    }

    if (typeof this.ollamaProvider.getChatCompletionWithMeta === 'function') {
      const res = await this.ollamaProvider.getChatCompletionWithMeta(
        systemPrompt,
        history,
        message,
        model,
      );
      return {
        responseText: res.text,
        providerUsed: 'ollama',
        modelUsed: res.modelUsed,
      };
    }

    const responseText = await this.ollamaProvider.getChatCompletion(
      systemPrompt,
      history,
      message,
      model,
    );
    return { responseText, providerUsed: 'ollama', modelUsed: targetModel };
  }

  private async invokeSingleVisionCompletion(
    provider: AiCloudOrLocalProvider,
    systemPrompt: string,
    userPrompt: string,
    imageBase64: string,
    mimeType: string,
    model?: string,
  ): Promise<AiCompletionResult> {
    const targetModel =
      model && model !== 'default'
        ? model
        : this.resolveDefaultModelForProvider(provider);

    if (provider === 'openai') {
      const responseText = await this.openaiProvider.getVisionCompletion(
        systemPrompt,
        userPrompt,
        imageBase64,
        mimeType,
        model,
      );
      return { responseText, providerUsed: 'openai', modelUsed: targetModel };
    }

    if (provider === 'gemini') {
      const responseText = await this.geminiProvider.getVisionCompletion(
        systemPrompt,
        userPrompt,
        imageBase64,
        mimeType,
        model,
      );
      return { responseText, providerUsed: 'gemini', modelUsed: targetModel };
    }

    const res = await this.ollamaProvider.getVisionCompletionWithMeta(
      systemPrompt,
      userPrompt,
      imageBase64,
      model,
    );
    return {
      responseText: res.text,
      providerUsed: 'ollama',
      modelUsed: res.modelUsed,
    };
  }

  /**
   * Core Orchestration:
   * - Routes straight to the chosen provider if a specific model or provider is targeted.
   * - Otherwise walks the configurable providerOrder (default: OpenAI -> Gemini -> Ollama),
   *   which can be switched in Settings (e.g. Local First or Gemini First) or via AI_PROVIDER_ORDER.
   */
  async getAiCompletion(
    systemPrompt: string,
    userPrompt: string,
    preferredProvider = 'auto',
    model?: string,
    providerOrder?: readonly string[],
    options?: AiRoutingExecutionOptions,
  ): Promise<AiCompletionResult> {
    const localOnly = Boolean(options?.localOnly);
    const directProvider = this.resolveDirectProvider(preferredProvider, model);
    if (directProvider) {
      if (localOnly && directProvider !== 'ollama') {
        throw new ServiceUnavailableException(
          'Local Only mode is enabled. Paid cloud providers are blocked in your Settings.',
        );
      }
      return this.invokeSingleCompletion(
        directProvider,
        systemPrompt,
        userPrompt,
        model || options?.tierModels?.[directProvider],
      );
    }

    const normalizedPreferred =
      preferredProvider?.trim().toLowerCase() || 'auto';
    if (
      normalizedPreferred === 'auto' ||
      normalizedPreferred === 'local' ||
      normalizedPreferred === 'on_device'
    ) {
      const chain = extractServerExecutableProviders(
        providerOrder,
        process.env.AI_PROVIDER_ORDER,
        localOnly,
        Boolean(options?.strictProviderOrder),
      );

      for (const provider of chain) {
        try {
          return await this.invokeSingleCompletion(
            provider,
            systemPrompt,
            userPrompt,
            options?.tierModels?.[provider],
          );
        } catch (err) {
          console.warn(
            `[AiService] Provider "${provider}" failed in fallback chain (${chain.join(' -> ')}):`,
            err instanceof Error ? err.message : err,
          );
        }
      }

      if (localOnly) {
        throw new ServiceUnavailableException(
          'Local Only mode is enabled and your Mac Ollama host could not be reached. Paid cloud providers were skipped.',
        );
      }
    }

    throw new ServiceUnavailableException(
      'All AI providers are currently unavailable, unconfigured, or mismatching model settings.',
    );
  }

  /**
   * Chat Orchestration supporting multi-turn conversation histories and
   * user-configurable provider fallback priority.
   */
  async getAiChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    preferredProvider = 'auto',
    model?: string,
    providerOrder?: readonly string[],
    options?: AiRoutingExecutionOptions,
  ): Promise<AiCompletionResult> {
    const localOnly = Boolean(options?.localOnly);
    const directProvider = this.resolveDirectProvider(preferredProvider, model);
    if (directProvider) {
      if (localOnly && directProvider !== 'ollama') {
        throw new ServiceUnavailableException(
          'Local Only mode is enabled. Paid cloud providers are blocked in your Settings.',
        );
      }
      return this.invokeSingleChatCompletion(
        directProvider,
        systemPrompt,
        history,
        message,
        model || options?.tierModels?.[directProvider],
      );
    }

    const normalizedPreferred =
      preferredProvider?.trim().toLowerCase() || 'auto';
    if (
      normalizedPreferred === 'auto' ||
      normalizedPreferred === 'local' ||
      normalizedPreferred === 'on_device'
    ) {
      const chain = extractServerExecutableProviders(
        providerOrder,
        process.env.AI_PROVIDER_ORDER,
        localOnly,
        Boolean(options?.strictProviderOrder),
      );

      for (const provider of chain) {
        try {
          return await this.invokeSingleChatCompletion(
            provider,
            systemPrompt,
            history,
            message,
            options?.tierModels?.[provider],
          );
        } catch (err) {
          console.warn(
            `[AiService] Chat provider "${provider}" failed in fallback chain (${chain.join(' -> ')}):`,
            err instanceof Error ? err.message : err,
          );
        }
      }

      if (localOnly) {
        throw new ServiceUnavailableException(
          'Local Only mode is enabled and your Mac Ollama host could not be reached. Paid cloud providers were skipped.',
        );
      }
    }

    throw new ServiceUnavailableException(
      'All AI providers are currently unavailable, unconfigured, or mismatching model settings.',
    );
  }

  /**
   * Multimodal Vision Orchestration (e.g. UK Receipt Photo Scanner) supporting
   * Mac Ollama Gemma 4 vision, Gemini 3.8 Flash vision, and OpenAI vision while
   * strictly enforcing user provider priority, strict segments, and Local Only mode.
   */
  async getAiVisionCompletion(
    systemPrompt: string,
    userPrompt: string,
    imageBase64: string,
    mimeType = 'image/jpeg',
    preferredProvider = 'auto',
    model?: string,
    providerOrder?: readonly string[],
    options?: AiRoutingExecutionOptions,
  ): Promise<AiCompletionResult> {
    const localOnly = Boolean(options?.localOnly);
    const directProvider = this.resolveDirectProvider(preferredProvider, model);
    if (directProvider) {
      if (localOnly && directProvider !== 'ollama') {
        throw new ServiceUnavailableException(
          'Local Only mode is enabled. Paid cloud providers are blocked in your Settings.',
        );
      }
      return this.invokeSingleVisionCompletion(
        directProvider,
        systemPrompt,
        userPrompt,
        imageBase64,
        mimeType,
        model || options?.tierModels?.[directProvider],
      );
    }

    const normalizedPreferred =
      preferredProvider?.trim().toLowerCase() || 'auto';
    if (
      normalizedPreferred === 'auto' ||
      normalizedPreferred === 'local' ||
      normalizedPreferred === 'on_device'
    ) {
      const chain = extractServerExecutableProviders(
        providerOrder,
        process.env.AI_PROVIDER_ORDER,
        localOnly,
        Boolean(options?.strictProviderOrder),
      );

      for (const provider of chain) {
        try {
          return await this.invokeSingleVisionCompletion(
            provider,
            systemPrompt,
            userPrompt,
            imageBase64,
            mimeType,
            options?.tierModels?.[provider],
          );
        } catch (err) {
          console.warn(
            `[AiService] Vision provider "${provider}" failed in fallback chain (${chain.join(' -> ')}):`,
            err instanceof Error ? err.message : err,
          );
        }
      }

      if (localOnly) {
        throw new ServiceUnavailableException(
          'Local Only mode is enabled and your Mac Ollama host could not scan this receipt right now. Paid cloud providers were skipped.',
        );
      }
    }

    throw new ServiceUnavailableException(
      'No vision AI provider could read this receipt right now. Please try again or check Settings.',
    );
  }

  async discoverAvailableModels(): Promise<AiModelsDiscoveryData> {
    const defaultProviderOrder = normalizeProviderOrder(
      undefined,
      process.env.AI_PROVIDER_ORDER,
    );

    const ollamaStatus: OllamaHostDiscoveryResult =
      typeof this.ollamaProvider.discoverStatus === 'function'
        ? await this.ollamaProvider.discoverStatus()
        : {
            reachable: false,
            activeHost: null,
            hostsChecked: 0,
            installedModels: [],
          };

    return {
      defaultProviderOrder,
      presets: AI_PROVIDER_ORDER_PRESETS,
      catalog: AI_MODEL_CATALOG,
      providers: {
        openai: {
          configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
          defaultModel: this.resolveDefaultModelForProvider('openai'),
        },
        gemini: {
          configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          defaultModel: this.resolveDefaultModelForProvider('gemini'),
        },
        ollama: {
          ...ollamaStatus,
          defaultModel: this.resolveDefaultModelForProvider('ollama'),
        },
      },
    };
  }
}
