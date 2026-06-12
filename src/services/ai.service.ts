import { Injectable } from '@nestjs/common';

interface OllamaResponse {
  response?: string;
}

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

interface OpenAiResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

@Injectable()
export class AiService {
  /**
   * Returns configuration for the local Ollama instance (Offline / Free).
   * Default local model is 'gemma3:1b'.
   */
  private getOllamaConfig() {
    return {
      url:
        process.env.OLLAMA_URL ||
        'http://host.docker.internal:11434/api/generate',
      model: process.env.OLLAMA_MODEL || 'gemma3:1b',
    };
  }

  /**
   * Returns configuration for the Google Gemini Cloud API.
   * Default fallback is configured to 'gemini-3.1-flash-lite' for instant sub-second replies and lowest cost.
   */
  private getGeminiConfig() {
    return {
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    };
  }

  /**
   * Returns configuration for the OpenAI Cloud API.
   * Default fallback model is 'gpt-4o-mini'.
   */
  private getOpenAIConfig() {
    return {
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    };
  }

  // Helper to make a standard fetch request with timeout
  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeoutMs = 8000,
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

  // Core Orchestration: Tries Ollama -> Gemini -> OpenAI -> throws
  async getAiCompletion(
    systemPrompt: string,
    userPrompt: string,
    preferredProvider = 'local',
  ): Promise<{ responseText: string; providerUsed: string }> {
    const ollama = this.getOllamaConfig();
    const gemini = this.getGeminiConfig();
    const openai = this.getOpenAIConfig();

    // 1. Try Local Ollama if selected or as starting point
    if (preferredProvider === 'local') {
      try {
        console.log(
          `Attempting completion with Local Ollama (${ollama.model}) at ${ollama.url}...`,
        );
        const response = await this.fetchWithTimeout(
          ollama.url,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: ollama.model,
              prompt: `${systemPrompt}\n\n${userPrompt}`,
              format: 'json',
              stream: false,
            }),
          },
          5000,
        ); // 5s timeout for local

        if (response.ok) {
          const resJson = (await response.json()) as OllamaResponse;
          if (resJson.response?.trim()) {
            return {
              responseText: resJson.response.trim(),
              providerUsed: 'local',
            };
          }
        }
      } catch (err) {
        console.warn(
          'Ollama completion failed or is offline. Checking cloud fallbacks...',
          err instanceof Error ? err.message : err,
        );
      }
    }

    // 2. Try Google Gemini (Free / Cheapest)
    if (preferredProvider === 'gemini' || preferredProvider === 'local') {
      if (gemini.apiKey) {
        try {
          console.log(
            `Attempting completion with Google Gemini (${gemini.model})...`,
          );
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${gemini.model}:generateContent`;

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
            8000,
          );

          if (response.ok) {
            const resJson = (await response.json()) as GeminiResponse;
            const text =
              resJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (text) {
              return { responseText: text, providerUsed: 'gemini' };
            }
          } else {
            console.warn(
              `Gemini API returned status ${response.status}: ${await response.text()}`,
            );
          }
        } catch (err) {
          console.warn(
            'Gemini completion failed. Checking OpenAI...',
            err instanceof Error ? err.message : err,
          );
        }
      } else if (preferredProvider === 'gemini') {
        throw new Error('Google Gemini API key is missing');
      }
    }

    // 3. Try OpenAI (GPT-4o-mini)
    if (
      preferredProvider === 'openai' ||
      preferredProvider === 'local' ||
      preferredProvider === 'gemini'
    ) {
      if (openai.apiKey) {
        try {
          console.log(`Attempting completion with OpenAI (${openai.model})...`);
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
                model: openai.model,
                messages: [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: userPrompt },
                ],
                response_format: { type: 'json_object' },
              }),
            },
            8000,
          );

          if (response.ok) {
            const resJson = (await response.json()) as OpenAiResponse;
            const text = resJson.choices?.[0]?.message?.content?.trim();
            if (text) {
              return { responseText: text, providerUsed: 'openai' };
            }
          } else {
            console.warn(
              `OpenAI API returned status ${response.status}: ${await response.text()}`,
            );
          }
        } catch (err) {
          console.error(
            'OpenAI completion failed:',
            err instanceof Error ? err.message : err,
          );
        }
      } else if (preferredProvider === 'openai') {
        throw new Error('OpenAI API key is missing');
      }
    }

    throw new Error(
      'All AI providers are currently unavailable or unconfigured',
    );
  }

  // Specifically for Chat, supporting detailed conversation histories
  async getAiChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    preferredProvider = 'local',
    model?: string,
  ): Promise<{ responseText: string; providerUsed: string }> {
    const ollama = this.getOllamaConfig();
    const gemini = this.getGeminiConfig();
    const openai = this.getOpenAIConfig();

    const ollamaModel = model && model !== 'default' ? model : ollama.model;
    const geminiModel = model && model !== 'default' ? model : gemini.model;
    const openaiModel = model && model !== 'default' ? model : openai.model;

    // 1. Try Local Ollama if selected or as starting point
    if (preferredProvider === 'local' || preferredProvider === 'ollama') {
      try {
        console.log(`Attempting chat with Local Ollama (${ollamaModel})...`);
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
              model: ollamaModel,
              prompt: fullPrompt,
              format: 'json',
              stream: false,
            }),
          },
          5000,
        );

        if (response.ok) {
          const resJson = (await response.json()) as OllamaResponse;
          if (resJson.response?.trim()) {
            return {
              responseText: resJson.response.trim(),
              providerUsed: 'ollama',
            };
          }
        } else if (preferredProvider === 'ollama') {
          throw new Error(
            `Ollama API returned status ${response.status}: ${await response.text()}`,
          );
        }
      } catch (err) {
        console.warn(
          'Ollama chat failed or offline. Checking fallbacks...',
          err instanceof Error ? err.message : err,
        );
        if (preferredProvider === 'ollama') {
          throw err;
        }
      }
    }

    // 2. Try Google Gemini (Free / Cheapest)
    if (preferredProvider === 'gemini' || preferredProvider === 'local') {
      if (gemini.apiKey) {
        try {
          console.log(`Attempting chat with Google Gemini (${geminiModel})...`);
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`;

          // Map history to Gemini user/model contents alternating format
          const contents: GeminiContent[] = [];
          let lastRole: string | null = null;

          for (const msg of history) {
            const role = msg.role === 'user' ? 'user' : 'model';
            if (role === lastRole) {
              if (contents.length > 0 && contents[contents.length - 1]) {
                contents[contents.length - 1].parts[0].text +=
                  `\n\n${msg.content}`;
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
            contents[contents.length - 1].parts[0].text +=
              `\n\nUser: ${message}`;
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
            8000,
          );

          if (response.ok) {
            const resJson = (await response.json()) as GeminiResponse;
            const text =
              resJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (text) {
              return { responseText: text, providerUsed: 'gemini' };
            }
          } else {
            const errText = await response.text();
            console.warn(
              `Gemini API returned status ${response.status}: ${errText}`,
            );
            if (preferredProvider === 'gemini') {
              throw new Error(
                `Gemini API returned status ${response.status}: ${errText}`,
              );
            }
          }
        } catch (err) {
          console.warn(
            'Gemini chat failed. Checking fallbacks...',
            err instanceof Error ? err.message : err,
          );
          if (preferredProvider === 'gemini') {
            throw err;
          }
        }
      } else if (preferredProvider === 'gemini') {
        throw new Error('Google Gemini API key is missing');
      }
    }

    // 3. Try OpenAI
    if (preferredProvider === 'openai' || preferredProvider === 'local') {
      if (openai.apiKey) {
        try {
          console.log(`Attempting chat with OpenAI (${openaiModel})...`);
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
                model: openaiModel,
                messages: messages,
                response_format: { type: 'json_object' },
              }),
            },
            8000,
          );

          if (response.ok) {
            const resJson = (await response.json()) as OpenAiResponse;
            const text = resJson.choices?.[0]?.message?.content?.trim();
            if (text) {
              return { responseText: text, providerUsed: 'openai' };
            }
          } else {
            const errText = await response.text();
            console.warn(
              `OpenAI API returned status ${response.status}: ${errText}`,
            );
            if (preferredProvider === 'openai') {
              throw new Error(
                `OpenAI API returned status ${response.status}: ${errText}`,
              );
            }
          }
        } catch (err) {
          console.error(
            'OpenAI chat failed:',
            err instanceof Error ? err.message : err,
          );
          if (preferredProvider === 'openai') {
            throw err;
          }
        }
      } else if (preferredProvider === 'openai') {
        throw new Error('OpenAI API key is missing');
      }
    }

    throw new Error(
      'All AI providers are currently unavailable or unconfigured',
    );
  }
}
