import { Injectable } from '@nestjs/common';
import { OllamaProviderService } from './ai/providers/ollama-provider.service';
import { GeminiProviderService } from './ai/providers/gemini-provider.service';
import { OpenAiProviderService } from './ai/providers/openai-provider.service';

@Injectable()
export class AiService {
  constructor(
    private readonly ollamaProvider: OllamaProviderService,
    private readonly geminiProvider: GeminiProviderService,
    private readonly openaiProvider: OpenAiProviderService,
  ) {}

  /**
   * Helper to detect if a specific model belongs to a provider
   */
  private getProviderForModel(
    model?: string,
  ): 'openai' | 'gemini' | 'ollama' | null {
    if (!model || model === 'default') return null;

    const lowerModel = model.toLowerCase();
    if (
      lowerModel.startsWith('gpt-') ||
      lowerModel.includes('openai') ||
      lowerModel.includes('text-davinci') ||
      lowerModel.includes('gpt-5')
    ) {
      return 'openai';
    }

    if (lowerModel.startsWith('gemini-') || lowerModel.includes('google')) {
      return 'gemini';
    }

    if (
      lowerModel.includes('gemma') ||
      lowerModel.includes('llama') ||
      lowerModel.includes('mistral') ||
      lowerModel.includes('ollama') ||
      lowerModel.includes('qwen') ||
      lowerModel.includes('phi3')
    ) {
      return 'ollama';
    }

    return null;
  }

  /**
   * Core Orchestration: Routes straight to chosen provider if a specific model or provider
   * is targeted, or falls back to Ollama -> Gemini -> OpenAI if 'local' is preferred.
   */
  async getAiCompletion(
    systemPrompt: string,
    userPrompt: string,
    preferredProvider = 'local',
    model?: string,
  ): Promise<{ responseText: string; providerUsed: string }> {
    // 1. Detect if a specific model is targeted
    const modelProvider = this.getProviderForModel(model);
    const targetProvider = modelProvider || preferredProvider;

    // Direct Routing for OpenAI
    if (targetProvider === 'openai') {
      const response = await this.openaiProvider.getCompletion(
        systemPrompt,
        userPrompt,
        model,
      );
      return { responseText: response, providerUsed: 'openai' };
    }

    // Direct Routing for Gemini
    if (targetProvider === 'gemini') {
      const response = await this.geminiProvider.getCompletion(
        systemPrompt,
        userPrompt,
        model,
      );
      return { responseText: response, providerUsed: 'gemini' };
    }

    // Direct Routing for Ollama
    if (targetProvider === 'ollama') {
      const response = await this.ollamaProvider.getCompletion(
        systemPrompt,
        userPrompt,
        model,
      );
      return { responseText: response, providerUsed: 'ollama' };
    }

    // 2. Fallback Chain: 'local' (Ollama -> Gemini -> OpenAI)
    if (preferredProvider === 'local') {
      // 2a. Try Local Ollama
      try {
        const response = await this.ollamaProvider.getCompletion(
          systemPrompt,
          userPrompt,
          model,
        );
        return { responseText: response, providerUsed: 'local' };
      } catch (err) {
        console.warn(
          'Ollama completion failed or offline. Checking cloud fallbacks...',
          err instanceof Error ? err.message : err,
        );
      }

      // 2b. Try Google Gemini
      try {
        const response = await this.geminiProvider.getCompletion(
          systemPrompt,
          userPrompt,
          model,
        );
        return { responseText: response, providerUsed: 'gemini' };
      } catch (err) {
        console.warn(
          'Gemini completion failed. Checking OpenAI...',
          err instanceof Error ? err.message : err,
        );
      }

      // 2c. Try OpenAI
      try {
        const response = await this.openaiProvider.getCompletion(
          systemPrompt,
          userPrompt,
          model,
        );
        return { responseText: response, providerUsed: 'openai' };
      } catch (err) {
        console.error(
          'OpenAI completion failed inside fallback chain:',
          err instanceof Error ? err.message : err,
        );
      }
    }

    throw new Error(
      'All AI providers are currently unavailable, unconfigured, or mismatching model settings.',
    );
  }

  /**
   * Specifically for Chat, supporting detailed conversation histories
   */
  async getAiChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    preferredProvider = 'local',
    model?: string,
  ): Promise<{ responseText: string; providerUsed: string }> {
    // 1. Detect if a specific model is targeted
    const modelProvider = this.getProviderForModel(model);
    const targetProvider = modelProvider || preferredProvider;

    // Direct Routing for OpenAI
    if (targetProvider === 'openai') {
      const response = await this.openaiProvider.getChatCompletion(
        systemPrompt,
        history,
        message,
        model,
      );
      return { responseText: response, providerUsed: 'openai' };
    }

    // Direct Routing for Gemini
    if (targetProvider === 'gemini') {
      const response = await this.geminiProvider.getChatCompletion(
        systemPrompt,
        history,
        message,
        model,
      );
      return { responseText: response, providerUsed: 'gemini' };
    }

    // Direct Routing for Ollama / Local
    if (targetProvider === 'ollama' || targetProvider === 'local-chat') {
      const response = await this.ollamaProvider.getChatCompletion(
        systemPrompt,
        history,
        message,
        model,
      );
      return { responseText: response, providerUsed: 'ollama' };
    }

    // 2. Fallback Chain: 'local' (Ollama -> Gemini -> OpenAI)
    if (preferredProvider === 'local') {
      // 2a. Try Local Ollama
      try {
        const response = await this.ollamaProvider.getChatCompletion(
          systemPrompt,
          history,
          message,
          model,
        );
        return { responseText: response, providerUsed: 'ollama' };
      } catch (err) {
        console.warn(
          'Ollama chat failed or offline. Checking cloud fallbacks...',
          err instanceof Error ? err.message : err,
        );
      }

      // 2b. Try Google Gemini
      try {
        const response = await this.geminiProvider.getChatCompletion(
          systemPrompt,
          history,
          message,
          model,
        );
        return { responseText: response, providerUsed: 'gemini' };
      } catch (err) {
        console.warn(
          'Gemini chat failed. Checking OpenAI...',
          err instanceof Error ? err.message : err,
        );
      }

      // 2c. Try OpenAI
      try {
        const response = await this.openaiProvider.getChatCompletion(
          systemPrompt,
          history,
          message,
          model,
        );
        return { responseText: response, providerUsed: 'openai' };
      } catch (err) {
        console.error(
          'OpenAI chat failed inside fallback chain:',
          err instanceof Error ? err.message : err,
        );
      }
    }

    throw new Error(
      'All AI providers are currently unavailable, unconfigured, or mismatching model settings.',
    );
  }
}
