import { Injectable } from '@nestjs/common';
import { AI_MODELS } from '../core/models';

interface OpenAiResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

@Injectable()
export class OpenAiProviderService {
  private resolveApiKey(
    apiKeyOverride?: string | null,
    allowServerDefault = true,
  ): string | undefined {
    const custom = apiKeyOverride?.trim();
    if (custom) return custom;
    if (!allowServerDefault) return undefined;
    return process.env.OPENAI_API_KEY?.trim();
  }

  private getOpenAIConfig(
    apiKeyOverride?: string | null,
    allowServerDefault = true,
  ) {
    return {
      apiKey: this.resolveApiKey(apiKeyOverride, allowServerDefault),
      model: process.env.OPENAI_MODEL || AI_MODELS.openai.defaultModel,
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
    options?: { apiKeyOverride?: string | null; allowServerDefault?: boolean },
  ): Promise<string> {
    const openai = this.getOpenAIConfig(
      options?.apiKeyOverride,
      options?.allowServerDefault ?? true,
    );
    const activeModel = model && model !== 'default' ? model : openai.model;

    if (!openai.apiKey) {
      throw new Error(
        options?.allowServerDefault === false
          ? 'Add your own OpenAI API key in Settings -> AI Keys & Access to use OpenAI.'
          : 'OpenAI API key is missing',
      );
    }

    console.log(
      `[OpenAIProvider] Attempting completion with model "${activeModel}"...`,
    );
    const url = 'https://api.openai.com/v1/chat/completions';

    const response = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openai.apiKey}`,
        },
        body: JSON.stringify({
          model: activeModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
        }),
      },
      10000,
    );

    if (!response.ok) {
      throw new Error(
        `OpenAI API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as OpenAiResponse;
    const text = resJson.choices?.[0]?.message?.content?.trim();
    if (text) {
      return text;
    }

    throw new Error('OpenAI API returned empty response');
  }

  async getChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    model?: string,
    options?: { apiKeyOverride?: string | null; allowServerDefault?: boolean },
  ): Promise<string> {
    const openai = this.getOpenAIConfig(
      options?.apiKeyOverride,
      options?.allowServerDefault ?? true,
    );
    const activeModel = model && model !== 'default' ? model : openai.model;

    if (!openai.apiKey) {
      throw new Error(
        options?.allowServerDefault === false
          ? 'Add your own OpenAI API key in Settings -> AI Keys & Access to use OpenAI.'
          : 'OpenAI API key is missing',
      );
    }

    console.log(
      `[OpenAIProvider] Attempting chat with model "${activeModel}"...`,
    );
    const url = 'https://api.openai.com/v1/chat/completions';

    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.map((msg) => ({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: msg.content,
      })),
      { role: 'user', content: message },
    ];

    const response = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openai.apiKey}`,
        },
        body: JSON.stringify({
          model: activeModel,
          messages: messages,
          response_format: { type: 'json_object' },
        }),
      },
      10000,
    );

    if (!response.ok) {
      throw new Error(
        `OpenAI API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as OpenAiResponse;
    const text = resJson.choices?.[0]?.message?.content?.trim();
    if (text) {
      return text;
    }

    throw new Error('OpenAI API returned empty chat response');
  }

  async getVisionCompletion(
    systemPrompt: string,
    userPrompt: string,
    imageBase64: string,
    mimeType = 'image/jpeg',
    model?: string,
    options?: { apiKeyOverride?: string | null; allowServerDefault?: boolean },
  ): Promise<string> {
    const openai = this.getOpenAIConfig(
      options?.apiKeyOverride,
      options?.allowServerDefault ?? true,
    );
    const activeModel = model && model !== 'default' ? model : openai.model;

    if (!openai.apiKey) {
      throw new Error(
        options?.allowServerDefault === false
          ? 'Add your own OpenAI API key in Settings -> AI Keys & Access to use OpenAI.'
          : 'OpenAI API key is missing',
      );
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    const dataUrl = `data:${mimeType};base64,${cleanBase64}`;
    console.log(
      `[OpenAIProvider] Attempting receipt vision with model "${activeModel}"...`,
    );
    const url = 'https://api.openai.com/v1/chat/completions';

    const response = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openai.apiKey}`,
        },
        body: JSON.stringify({
          model: activeModel,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: userPrompt },
                { type: 'image_url', image_url: { url: dataUrl } },
              ],
            },
          ],
          response_format: { type: 'json_object' },
        }),
      },
      25000,
    );

    if (!response.ok) {
      throw new Error(
        `OpenAI API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as OpenAiResponse;
    const text = resJson.choices?.[0]?.message?.content?.trim();
    if (text) {
      return text;
    }

    throw new Error('OpenAI API returned empty vision response');
  }
}
