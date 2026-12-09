import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AI_MODELS, resolveOllamaFallbackModels } from '../core/models';
import { assertPublicHttpsOllamaSafe } from '../core/ollama-url-guard';

export interface OllamaHostOverrideOptions {
  baseUrl?: string | null;
  allowServerDefault?: boolean;
}

interface OllamaResponse {
  response?: string;
  message?: {
    role?: string;
    content?: string;
  };
}

interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: string[];
}

interface OllamaTagsResponse {
  models?: Array<{
    name?: string;
    model?: string;
    details?: {
      runner?: string;
    };
  }>;
}

export interface OllamaHostDiscoveryResult {
  reachable: boolean;
  activeHost: string | null;
  hostsChecked: number;
  installedModels: string[];
  mlxModels?: string[];
}

export interface OllamaGenerationResult {
  text: string;
  modelUsed: string;
  hostUsed: string;
}

const DEFAULT_PROBE_TIMEOUT_MS = 1500;
const DEFAULT_REQUEST_TIMEOUT_MS = 120000;
const DEFAULT_NUM_CTX = 8192;
const DEFAULT_NUM_PREDICT = 1024;

@Injectable()
export class OllamaProviderService {
  normalizeBaseUrl(rawUrl: string): string {
    return rawUrl
      .trim()
      .replace(/\/api\/(generate|chat|tags)\/?$/i, '')
      .replace(/\/+$/, '');
  }

  getCandidateHosts(): string[] {
    const rawCandidates = [
      process.env.OLLAMA_MAC_MINI_URL,
      process.env.OLLAMA_MBP_URL,
      process.env.OLLAMA_URL,
    ].filter(
      (candidate): candidate is string =>
        typeof candidate === 'string' && candidate.trim().length > 0,
    );

    const unique: string[] = [];
    for (const candidate of rawCandidates) {
      const normalized = this.normalizeBaseUrl(candidate);
      if (normalized && !unique.includes(normalized)) {
        unique.push(normalized);
      }
    }

    if (unique.length === 0) {
      unique.push('http://127.0.0.1:11434');
    }

    return unique;
  }

  private getDefaultModel(): string {
    const envModel = process.env.OLLAMA_MODEL?.trim();
    return envModel && envModel !== 'default'
      ? envModel
      : AI_MODELS.ollama.defaultModel;
  }

  private getProbeTimeoutMs(): number {
    const parsed = Number(process.env.OLLAMA_PROBE_TIMEOUT_MS);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_PROBE_TIMEOUT_MS;
  }

  private getRequestTimeoutMs(): number {
    const parsed = Number(process.env.OLLAMA_REQUEST_TIMEOUT_MS);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_REQUEST_TIMEOUT_MS;
  }

  private getNumCtx(): number {
    const parsed = Number(process.env.OLLAMA_NUM_CTX);
    return Number.isFinite(parsed) && parsed >= 4096 ? parsed : DEFAULT_NUM_CTX;
  }

  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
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

  /**
   * Probes configured Mac Ollama hosts in priority order
   * (OLLAMA_MAC_MINI_URL -> OLLAMA_MBP_URL -> OLLAMA_URL) using a fast 1.5s cap.
   */
  async discoverStatus(
    hostOverride?: OllamaHostOverrideOptions,
  ): Promise<OllamaHostDiscoveryResult> {
    let hosts: string[] = [];
    if (hostOverride?.baseUrl?.trim()) {
      try {
        const safe = await assertPublicHttpsOllamaSafe(hostOverride.baseUrl);
        hosts = [safe.normalizedUrl];
      } catch {
        hosts = [];
      }
    } else if (hostOverride?.allowServerDefault === false) {
      return {
        reachable: false,
        activeHost: null,
        hostsChecked: 0,
        installedModels: [],
      };
    } else {
      hosts = this.getCandidateHosts();
    }

    const probeTimeoutMs = this.getProbeTimeoutMs();

    for (let idx = 0; idx < hosts.length; idx++) {
      const baseUrl = hosts[idx];
      try {
        const response = await this.fetchWithTimeout(
          `${baseUrl}/api/tags`,
          { method: 'GET' },
          probeTimeoutMs,
        );

        if (!response.ok) {
          continue;
        }

        const payload = (await response.json()) as OllamaTagsResponse;
        const rawEntries = Array.isArray(payload.models) ? payload.models : [];
        const installedModels = rawEntries
          .map((entry) => (entry.name || entry.model || '').trim())
          .filter((name) => name.length > 0);
        const mlxModels = rawEntries
          .filter(
            (entry) => entry.details?.runner?.trim().toLowerCase() === 'mlx',
          )
          .map((entry) => (entry.name || entry.model || '').trim())
          .filter((name) => name.length > 0);

        return {
          reachable: true,
          activeHost: baseUrl,
          hostsChecked: idx + 1,
          installedModels,
          mlxModels,
        };
      } catch {
        // Host offline or timed out within 1.5s; try next configured host.
      }
    }

    return {
      reachable: false,
      activeHost: null,
      hostsChecked: hosts.length,
      installedModels: [],
    };
  }

  private orderCandidateModels(
    requestedModel: string | undefined,
    installedModels: string[],
  ): {
    candidates: string[];
    explicitRequestMissing: boolean;
    requestedTag: string | null;
  } {
    const trimmedRequest = requestedModel?.trim();
    const isExplicitRequest = Boolean(
      trimmedRequest && trimmedRequest.toLowerCase() !== 'default',
    );
    const baseCandidates = resolveOllamaFallbackModels(
      requestedModel,
      this.getDefaultModel(),
    );

    if (installedModels.length === 0) {
      return {
        candidates: baseCandidates,
        explicitRequestMissing: false,
        requestedTag: isExplicitRequest ? (trimmedRequest ?? null) : null,
      };
    }

    const installedByLower = new Map<string, string>();
    for (const tag of installedModels) {
      installedByLower.set(tag.toLowerCase(), tag);
    }

    const installedBase = baseCandidates
      .map((candidate) => installedByLower.get(candidate.toLowerCase()))
      .filter((tag): tag is string => Boolean(tag));

    // When the user EXPLICITLY picked a local Ollama model (e.g. gemma4:e4b)
    // and neither it nor its E4B<->E2B peer is installed on the host, report
    // honestly with a clean 503 instead of silently running a different model.
    if (isExplicitRequest) {
      if (installedBase.length === 0) {
        return {
          candidates: [],
          explicitRequestMissing: true,
          requestedTag: trimmedRequest ?? null,
        };
      }
      return {
        candidates: installedBase,
        explicitRequestMissing: false,
        requestedTag: trimmedRequest ?? null,
      };
    }

    // In Auto / default mode, prefer E4B <-> E2B if installed, then gracefully
    // fall back to installed same-family gemma4 tags and finally any installed tag.
    const ordered: string[] = [...installedBase];
    const seen = new Set(ordered.map((tag) => tag.toLowerCase()));

    const gemma4Installed = installedModels.filter((tag) =>
      tag.toLowerCase().startsWith('gemma4'),
    );
    const preferredAutoTags = [
      ...gemma4Installed.sort((a, b) => {
        if (a.toLowerCase() === 'gemma4:latest') return -1;
        if (b.toLowerCase() === 'gemma4:latest') return 1;
        return a.localeCompare(b);
      }),
      ...installedModels,
    ];

    for (const tag of preferredAutoTags) {
      const lower = tag.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        ordered.push(tag);
      }
    }

    return {
      candidates: ordered.length > 0 ? ordered : baseCandidates,
      explicitRequestMissing: false,
      requestedTag: null,
    };
  }

  private async postOllamaPayload(
    endpointUrl: string,
    payload: Record<string, unknown>,
    requestTimeoutMs: number,
  ): Promise<Response> {
    const response = await this.fetchWithTimeout(
      endpointUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      requestTimeoutMs,
    );

    // Older Ollama daemons may return 400 if "think" is unknown — retry once cleanly without it.
    if (response.status === 400 && 'think' in payload) {
      const errText = await response.text();
      if (/think|unknown field/i.test(errText)) {
        const rest = { ...payload };
        delete rest.think;
        return this.fetchWithTimeout(
          endpointUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(rest),
          },
          requestTimeoutMs,
        );
      }
      throw new Error(`Ollama API returned status 400: ${errText}`);
    }

    return response;
  }

  private async runOllamaWithFallback(
    mode: 'generate' | 'chat',
    input: { prompt?: string; messages?: OllamaChatMessage[] },
    requestedModel?: string,
    hostOverride?: OllamaHostOverrideOptions,
  ): Promise<OllamaGenerationResult> {
    const discovery = await this.discoverStatus(hostOverride);
    if (!discovery.reachable || !discovery.activeHost) {
      throw new ServiceUnavailableException(
        hostOverride?.allowServerDefault === false
          ? 'No reachable Personal Ollama HTTPS URL is configured. Add one in Settings -> AI Keys & Access, use your phone LAN URL over Wi-Fi, or use free On-Device Phone AI.'
          : `Your local Ollama host could not be reached after checking ${discovery.hostsChecked} configured address(es). Make sure Ollama is running on your Mac or switch to Auto / Cloud models above.`,
      );
    }

    const { candidates, explicitRequestMissing, requestedTag } =
      this.orderCandidateModels(requestedModel, discovery.installedModels);

    if (explicitRequestMissing && requestedTag) {
      const installedPreview = discovery.installedModels.join(', ');
      throw new ServiceUnavailableException(
        `Model "${requestedTag}" is not installed on your local Ollama host. Installed models: ${installedPreview}. Run "ollama pull ${requestedTag}" or select one of your installed models above.`,
      );
    }

    const requestTimeoutMs = this.getRequestTimeoutMs();
    const numCtx = this.getNumCtx();
    const mlxModelSet = new Set(
      (discovery.mlxModels ?? []).map((tag) => tag.toLowerCase()),
    );
    const endpointUrl =
      mode === 'chat'
        ? `${discovery.activeHost}/api/chat`
        : `${discovery.activeHost}/api/generate`;
    let lastError: unknown = null;

    for (const candidateModel of candidates) {
      try {
        const isMlxRunner = mlxModelSet.has(candidateModel.toLowerCase());
        console.log(
          `[OllamaProvider] Attempting ${mode} with model "${candidateModel}"${isMlxRunner ? ' (mlx)' : ''} at ${discovery.activeHost}...`,
        );

        // Ollama's Apple MLX runner can deadlock under grammar-constrained format:'json'
        // on large prompts; omit format:'json' for MLX models and let AiChatService parse
        // the JSON/codeblock safely. Always pass num_ctx >= 16384 so financial facts are
        // never truncated at Ollama's default 4096-token window.
        const requestBody: Record<string, unknown> =
          mode === 'chat'
            ? {
                model: candidateModel,
                messages: input.messages ?? [],
                ...(isMlxRunner ? {} : { format: 'json' }),
                stream: false,
                think: false,
                options: {
                  num_ctx: numCtx,
                  num_predict: DEFAULT_NUM_PREDICT,
                },
              }
            : {
                model: candidateModel,
                prompt: input.prompt ?? '',
                ...(isMlxRunner ? {} : { format: 'json' }),
                stream: false,
                think: false,
                options: {
                  num_ctx: numCtx,
                  num_predict: DEFAULT_NUM_PREDICT,
                },
              };

        const response = await this.postOllamaPayload(
          endpointUrl,
          requestBody,
          requestTimeoutMs,
        );

        if (!response.ok) {
          throw new Error(
            `Ollama API returned status ${response.status}: ${await response.text()}`,
          );
        }

        const resJson = (await response.json()) as OllamaResponse;
        const text =
          (typeof resJson.message?.content === 'string'
            ? resJson.message.content
            : resJson.response) ?? '';

        if (text.trim()) {
          return {
            text: text.trim(),
            modelUsed: candidateModel,
            hostUsed: discovery.activeHost,
          };
        }

        throw new Error('Ollama API returned an empty response');
      } catch (err: unknown) {
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || /aborted/i.test(err.message));
        const normalizedErr: unknown = isAbort
          ? new Error(
              `Model "${candidateModel}" took longer than ${Math.round(requestTimeoutMs / 1000)}s to respond (local models can take extra time on cold load).`,
            )
          : err;
        lastError = normalizedErr;
        console.warn(
          `[OllamaProvider] Model "${candidateModel}" failed on ${discovery.activeHost}:`,
          normalizedErr instanceof Error
            ? normalizedErr.message
            : String(normalizedErr),
        );
      }
    }

    if (lastError instanceof ServiceUnavailableException) {
      throw lastError;
    }

    const detail =
      lastError instanceof Error ? lastError.message : 'Unknown local AI error';
    throw new ServiceUnavailableException(
      `Local Ollama could not complete this request (${detail}). Please try again or switch models above.`,
    );
  }

  async getCompletionWithMeta(
    systemPrompt: string,
    userPrompt: string,
    model?: string,
    hostOverride?: OllamaHostOverrideOptions,
  ): Promise<OllamaGenerationResult> {
    return this.runOllamaWithFallback(
      'generate',
      { prompt: `${systemPrompt}\n\n${userPrompt}` },
      model,
      hostOverride,
    );
  }

  async getChatCompletionWithMeta(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    model?: string,
    hostOverride?: OllamaHostOverrideOptions,
  ): Promise<OllamaGenerationResult> {
    const messages: OllamaChatMessage[] = [
      {
        role: 'system',
        content: `${systemPrompt}\n\nIMPORTANT: Always return a valid JSON object matching the Response Schema ("reply", "choices", "nextSteps", "actions"). When answering directly, put your plain-English UK GBP (£) answer in "reply". If the user asks for live figures not yet in CONFIRMED FINANCIAL FACTS (such as Safe to Spend Today), immediately emit the matching read tool in "actions" (e.g. {"reply":"","actions":[{"type":"get_dashboard_summary","parameters":{"view":"personal"}}]}) instead of asking for clarification.`,
      },
      ...history
        .filter((msg) => typeof msg.content === 'string' && msg.content.trim())
        .map((msg) => ({
          role:
            msg.role === 'assistant'
              ? ('assistant' as const)
              : msg.role === 'system'
                ? ('system' as const)
                : ('user' as const),
          content: msg.content,
        })),
      { role: 'user', content: message },
    ];
    return this.runOllamaWithFallback(
      'chat',
      { messages },
      model,
      hostOverride,
    );
  }

  async getVisionCompletionWithMeta(
    systemPrompt: string,
    userPrompt: string,
    imageBase64: string,
    model?: string,
    hostOverride?: OllamaHostOverrideOptions,
  ): Promise<OllamaGenerationResult> {
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    const messages: OllamaChatMessage[] = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: userPrompt,
        images: [cleanBase64],
      },
    ];
    return this.runOllamaWithFallback(
      'chat',
      { messages },
      model,
      hostOverride,
    );
  }

  async getCompletion(
    systemPrompt: string,
    userPrompt: string,
    model?: string,
  ): Promise<string> {
    const result = await this.getCompletionWithMeta(
      systemPrompt,
      userPrompt,
      model,
    );
    return result.text;
  }

  async getChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    model?: string,
  ): Promise<string> {
    const result = await this.getChatCompletionWithMeta(
      systemPrompt,
      history,
      message,
      model,
    );
    return result.text;
  }
}
