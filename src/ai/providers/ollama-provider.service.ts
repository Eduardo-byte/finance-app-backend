import { Injectable } from '@nestjs/common';
import { AI_MODELS, resolveOllamaFallbackModels } from '../core/models';

interface OllamaResponse {
  response?: string;
}

interface OllamaTagsResponse {
  models?: Array<{
    name?: string;
    model?: string;
  }>;
}

export interface OllamaHostDiscoveryResult {
  reachable: boolean;
  activeHost: string | null;
  hostsChecked: number;
  installedModels: string[];
}

export interface OllamaGenerationResult {
  text: string;
  modelUsed: string;
  hostUsed: string;
}

const DEFAULT_PROBE_TIMEOUT_MS = 1500;
const DEFAULT_REQUEST_TIMEOUT_MS = 25000;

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
  async discoverStatus(): Promise<OllamaHostDiscoveryResult> {
    const hosts = this.getCandidateHosts();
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
        const installedModels = Array.isArray(payload.models)
          ? payload.models
              .map((entry) => (entry.name || entry.model || '').trim())
              .filter((name) => name.length > 0)
          : [];

        return {
          reachable: true,
          activeHost: baseUrl,
          hostsChecked: idx + 1,
          installedModels,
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
  ): string[] {
    const baseCandidates = resolveOllamaFallbackModels(
      requestedModel,
      this.getDefaultModel(),
    );

    if (installedModels.length === 0) {
      return baseCandidates;
    }

    const installedLower = new Set(installedModels.map((m) => m.toLowerCase()));
    const availableFirst = baseCandidates.filter((candidate) =>
      installedLower.has(candidate.toLowerCase()),
    );
    const remaining = baseCandidates.filter(
      (candidate) => !installedLower.has(candidate.toLowerCase()),
    );

    return [...availableFirst, ...remaining];
  }

  private async runGenerateWithFallback(
    prompt: string,
    requestedModel?: string,
  ): Promise<OllamaGenerationResult> {
    const discovery = await this.discoverStatus();
    if (!discovery.reachable || !discovery.activeHost) {
      throw new Error(
        `No reachable Ollama host found after checking ${discovery.hostsChecked} host(s).`,
      );
    }

    const candidateModels = this.orderCandidateModels(
      requestedModel,
      discovery.installedModels,
    );
    const requestTimeoutMs = this.getRequestTimeoutMs();
    const generateUrl = `${discovery.activeHost}/api/generate`;
    let lastError: unknown = null;

    for (const candidateModel of candidateModels) {
      try {
        console.log(
          `[OllamaProvider] Attempting generation with model "${candidateModel}" at ${discovery.activeHost}...`,
        );

        const response = await this.fetchWithTimeout(
          generateUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: candidateModel,
              prompt,
              format: 'json',
              stream: false,
            }),
          },
          requestTimeoutMs,
        );

        if (!response.ok) {
          throw new Error(
            `Ollama API returned status ${response.status}: ${await response.text()}`,
          );
        }

        const resJson = (await response.json()) as OllamaResponse;
        if (resJson.response?.trim()) {
          return {
            text: resJson.response.trim(),
            modelUsed: candidateModel,
            hostUsed: discovery.activeHost,
          };
        }

        throw new Error('Ollama API returned an empty response');
      } catch (err) {
        lastError = err;
        console.warn(
          `[OllamaProvider] Model "${candidateModel}" failed on ${discovery.activeHost}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('All candidate Ollama models failed.');
  }

  async getCompletionWithMeta(
    systemPrompt: string,
    userPrompt: string,
    model?: string,
  ): Promise<OllamaGenerationResult> {
    return this.runGenerateWithFallback(
      `${systemPrompt}\n\n${userPrompt}`,
      model,
    );
  }

  async getChatCompletionWithMeta(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    model?: string,
  ): Promise<OllamaGenerationResult> {
    const formattedHistory = history
      .map(
        (msg) =>
          `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`,
      )
      .join('\n');
    const fullPrompt = `${systemPrompt}\n\nChat History:\n${formattedHistory}\nUser: ${message}\n\nAssistant Response (JSON format only):`;
    return this.runGenerateWithFallback(fullPrompt, model);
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
