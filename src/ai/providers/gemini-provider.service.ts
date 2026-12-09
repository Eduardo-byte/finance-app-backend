import { Injectable } from '@nestjs/common';
import { AI_MODELS } from '../core/models';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

interface GeminiContent {
  role: string;
  parts: Array<{ text: string }>;
}

@Injectable()
export class GeminiProviderService {
  private resolveApiKey(
    apiKeyOverride?: string | null,
    allowServerDefault = true,
  ): string | undefined {
    const custom = apiKeyOverride?.trim();
    if (custom) return custom;
    if (!allowServerDefault) return undefined;
    return process.env.GEMINI_API_KEY?.trim();
  }

  private getGeminiConfig(
    apiKeyOverride?: string | null,
    allowServerDefault = true,
  ) {
    return {
      apiKey: this.resolveApiKey(apiKeyOverride, allowServerDefault),
      model: process.env.GEMINI_MODEL || AI_MODELS.gemini.defaultModel,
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
    const gemini = this.getGeminiConfig(
      options?.apiKeyOverride,
      options?.allowServerDefault ?? true,
    );
    const activeModel = model && model !== 'default' ? model : gemini.model;

    if (!gemini.apiKey) {
      throw new Error(
        options?.allowServerDefault === false
          ? 'Add your own Google Gemini API key in Settings -> AI Keys & Access to use Gemini.'
          : 'Google Gemini API key is missing',
      );
    }

    console.log(
      `[GeminiProvider] Attempting completion with model "${activeModel}"...`,
    );
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent`;

    const response = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-goog-api-key': gemini.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        }),
      },
      10000,
    );

    if (!response.ok) {
      throw new Error(
        `Gemini API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as GeminiResponse;
    const text = resJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) {
      return text;
    }

    throw new Error('Gemini API returned empty generateContent response');
  }

  async getChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    model?: string,
    options?: { apiKeyOverride?: string | null; allowServerDefault?: boolean },
  ): Promise<string> {
    const gemini = this.getGeminiConfig(
      options?.apiKeyOverride,
      options?.allowServerDefault ?? true,
    );
    const activeModel = model && model !== 'default' ? model : gemini.model;

    if (!gemini.apiKey) {
      throw new Error(
        options?.allowServerDefault === false
          ? 'Add your own Google Gemini API key in Settings -> AI Keys & Access to use Gemini.'
          : 'Google Gemini API key is missing',
      );
    }

    console.log(
      `[GeminiProvider] Attempting chat with model "${activeModel}"...`,
    );
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent`;

    // Map history to Gemini user/model contents alternating format
    const contents: GeminiContent[] = [];
    let lastRole: string | null = null;

    for (const msg of history) {
      const role = msg.role === 'user' ? 'user' : 'model';
      if (role === lastRole) {
        if (contents.length > 0 && contents[contents.length - 1]) {
          contents[contents.length - 1].parts[0].text += `\n\n${msg.content}`;
        }
      } else {
        contents.push({
          role: role,
          parts: [{ text: msg.content }],
        });
        lastRole = role;
      }
    }

    if (lastRole === 'user' && contents[contents.length - 1]) {
      contents[contents.length - 1].parts[0].text += `\n\nUser: ${message}`;
    } else {
      contents.push({
        role: 'user',
        parts: [{ text: message }],
      });
    }

    const response = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-goog-api-key': gemini.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: contents,
          generationConfig: {
            responseMimeType: 'application/json',
          },
        }),
      },
      10000,
    );

    if (!response.ok) {
      throw new Error(
        `Gemini API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as GeminiResponse;
    const text = resJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) {
      return text;
    }

    throw new Error('Gemini API returned empty generateContent chat response');
  }

  async getVisionCompletion(
    systemPrompt: string,
    userPrompt: string,
    imageBase64: string,
    mimeType = 'image/jpeg',
    model?: string,
    options?: { apiKeyOverride?: string | null; allowServerDefault?: boolean },
  ): Promise<string> {
    const gemini = this.getGeminiConfig(
      options?.apiKeyOverride,
      options?.allowServerDefault ?? true,
    );
    const activeModel = model && model !== 'default' ? model : gemini.model;

    if (!gemini.apiKey) {
      throw new Error(
        options?.allowServerDefault === false
          ? 'Add your own Google Gemini API key in Settings -> AI Keys & Access to use Gemini.'
          : 'Google Gemini API key is missing',
      );
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    console.log(
      `[GeminiProvider] Attempting receipt vision with model "${activeModel}"...`,
    );
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent`;

    const response = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-goog-api-key': gemini.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: cleanBase64,
                  },
                },
                { text: userPrompt },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        }),
      },
      25000,
    );

    if (!response.ok) {
      throw new Error(
        `Gemini API returned status ${response.status}: ${await response.text()}`,
      );
    }

    const resJson = (await response.json()) as GeminiResponse;
    const text = resJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) {
      return text;
    }

    throw new Error('Gemini API returned empty vision response');
  }
}
