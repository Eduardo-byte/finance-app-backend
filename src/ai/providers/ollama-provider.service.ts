import { Injectable } from '@nestjs/common';
import { AI_MODELS } from '../core/models';

interface OllamaResponse {
  response?: string;
}

@Injectable()
export class OllamaProviderService {
  private getOllamaConfig() {
    return {
      url:
        process.env.OLLAMA_URL ||
        'http://host.docker.internal:11434/api/generate',
      model: process.env.OLLAMA_MODEL || AI_MODELS.ollama.defaultModel,
    };
  }

  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeoutMs = 10000,
  ) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    }
  }

  async getCompletion(
    systemPrompt: string,
    userPrompt: string,
    model?: string,
  ): Promise<string> {
    const ollama = this.getOllamaConfig();
    const activeModel = model && model !== 'default' ? model : ollama.model;

    console.log(
      `[OllamaProvider] Attempting completion with model "${activeModel}" at ${ollama.url}...`,
    );

    const response = await this.fetchWithTimeout(
      ollama.url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: activeModel,
          prompt: `${systemPrompt}\n\n${userPrompt}`,
          format: 'json',
          stream: false,
        }),
      },
      10000,
    );

    if (!response.ok) {
      throw new Error(
        `Ollama API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as OllamaResponse;
    if (resJson.response?.trim()) {
      return resJson.response.trim();
    }

    throw new Error('Ollama API returned an empty response');
  }

  async getChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    model?: string,
  ): Promise<string> {
    const ollama = this.getOllamaConfig();
    const activeModel = model && model !== 'default' ? model : ollama.model;

    console.log(
      `[OllamaProvider] Attempting chat with model "${activeModel}"...`,
    );
    const formattedHistory = history
      .map(
        (msg) =>
          `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`,
      )
      .join('\n');
    const fullPrompt = `${systemPrompt}\n\nChat History:\n${formattedHistory}\nUser: ${message}\n\nAssistant Response (JSON format only):`;

    const response = await this.fetchWithTimeout(
      ollama.url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: activeModel,
          prompt: fullPrompt,
          format: 'json',
          stream: false,
        }),
      },
      10000,
    );

    if (!response.ok) {
      throw new Error(
        `Ollama API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as OllamaResponse;
    if (resJson.response?.trim()) {
      return resJson.response.trim();
    }

    throw new Error('Ollama API returned an empty chat response');
  }
}
