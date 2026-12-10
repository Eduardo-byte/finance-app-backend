export type AiCloudOrLocalProvider = 'openai' | 'gemini' | 'ollama';

export type AiProviderTier = 'on_device' | AiCloudOrLocalProvider;

export type AiTierModelPreferences = Partial<Record<AiProviderTier, string>>;

export type AiSelectableProvider = AiProviderTier | 'auto' | 'local';

export const VALID_AI_FALLBACK_PROVIDERS: readonly AiCloudOrLocalProvider[] = [
  'openai',
  'gemini',
  'ollama',
] as const;

export const VALID_AI_PROVIDER_TIERS: readonly AiProviderTier[] = [
  'on_device',
  'ollama',
  'openai',
  'gemini',
] as const;

export const DEFAULT_AI_PROVIDER_ORDER: readonly AiProviderTier[] = [
  'openai',
  'gemini',
  'ollama',
  'on_device',
] as const;

export interface AiProviderOrderPreset {
  id: 'phone_first' | 'mac_first' | 'openai_first' | 'gemini_first';
  label: string;
  description: string;
  order: AiProviderTier[];
}

export const AI_PROVIDER_ORDER_PRESETS: readonly AiProviderOrderPreset[] = [
  {
    id: 'phone_first',
    label: 'Phone First',
    description: 'Phone -> Mac -> OpenAI -> Gemini',
    order: ['on_device', 'ollama', 'openai', 'gemini'],
  },
  {
    id: 'mac_first',
    label: 'Mac First',
    description: 'Mac -> Phone -> OpenAI -> Gemini',
    order: ['ollama', 'on_device', 'openai', 'gemini'],
  },
  {
    id: 'openai_first',
    label: 'OpenAI First',
    description: 'OpenAI -> Gemini -> Mac -> Phone',
    order: ['openai', 'gemini', 'ollama', 'on_device'],
  },
  {
    id: 'gemini_first',
    label: 'Gemini First',
    description: 'Gemini -> OpenAI -> Mac -> Phone',
    order: ['gemini', 'openai', 'ollama', 'on_device'],
  },
] as const;

export const AI_MODELS = {
  openai: {
    defaultModel: 'gpt-5.4-mini',
    defaultSnapshot: 'gpt-5.4-mini-2026-03-17',
  },
  gemini: {
    defaultModel: 'gemini-3.8-flash',
  },
  ollama: {
    defaultModel: 'gemma4:latest',
    fallbackPair: [
      'gemma4:latest',
      'gemma4:12b',
      'gemma4:e4b',
      'gemma4:e2b',
    ] as const,
  },
} as const;

export interface AiCatalogModelEntry {
  id: string;
  name: string;
  provider: 'auto' | AiCloudOrLocalProvider;
  model: string;
  group: 'smart_default' | 'openai' | 'gemini' | 'ollama';
  tier: string;
  bestFor: string;
  isDefault?: boolean;
  discoveredDynamically?: boolean;
}

export const AI_MODEL_CATALOG: readonly AiCatalogModelEntry[] = [
  {
    id: 'auto',
    name: 'Auto (My Order)',
    provider: 'auto',
    model: 'default',
    group: 'smart_default',
    tier: 'Smart Default',
    bestFor:
      'Follows your Settings provider priority order with automatic fallback',
    isDefault: true,
  },
  // OpenAI Cloud (4 Active GA Models)
  {
    id: 'gpt-5.4-nano',
    name: 'GPT-5.4 Nano',
    provider: 'openai',
    model: 'gpt-5.4-nano',
    group: 'openai',
    tier: 'Cheapest',
    bestFor: 'Fast, lowest-cost OpenAI classification and quick tasks',
  },
  {
    id: 'gpt-5.4-mini',
    name: 'GPT-5.4 Mini',
    provider: 'openai',
    model: 'gpt-5.4-mini',
    group: 'openai',
    tier: 'Lower-Middle (Default)',
    bestFor: 'Balanced everyday financial assistant and tool routing',
    isDefault: true,
  },
  {
    id: 'gpt-5.4',
    name: 'GPT-5.4',
    provider: 'openai',
    model: 'gpt-5.4',
    group: 'openai',
    tier: 'Upper-Middle',
    bestFor: 'Flagship non-Pro model for multi-step financial planning',
  },
  {
    id: 'gpt-5.4-pro',
    name: 'GPT-5.4 Pro',
    provider: 'openai',
    model: 'gpt-5.4-pro',
    group: 'openai',
    tier: 'Best',
    bestFor: 'Maximum reasoning for complex scenarios and cash-flow strategy',
  },
  // Google Gemini Cloud (4 Active GA Models)
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    group: 'gemini',
    tier: 'Cheapest',
    bestFor: 'Cheapest active GA Gemini model for lightweight replies',
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    group: 'gemini',
    tier: 'Lower-Middle (Default)',
    bestFor: 'Fast agentic Gemini default for financial chat and tools',
    isDefault: true,
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
    group: 'gemini',
    tier: 'Upper-Middle',
    bestFor: 'Next-generation Flash-class planning and structured outputs',
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    provider: 'gemini',
    model: 'gemini-4-neon',
    group: 'gemini',
    tier: 'Best',
    bestFor: 'Deep reasoning for multi-year forecasts and debt strategy',
  },
  // Mac Local Ollama (Gemma 4 Latest default + Desktop & Edge options)
  {
    id: 'ollama-gemma4-latest',
    name: 'Ollama Gemma 4',
    provider: 'ollama',
    model: 'gemma4:latest',
    group: 'ollama',
    tier: 'Local Default',
    bestFor: 'Private local Gemma 4 default on Mac mini / MBP',
    isDefault: true,
  },
  {
    id: 'ollama-gemma4-12b',
    name: 'Ollama Gemma 4 12B',
    provider: 'ollama',
    model: 'gemma4:12b',
    group: 'ollama',
    tier: 'Local Desktop',
    bestFor: 'Desktop-grade local Gemma 4 reasoning on Mac mini / MBP',
  },
  {
    id: 'ollama-gemma4-e4b',
    name: 'Ollama Gemma 4 E4B',
    provider: 'ollama',
    model: 'gemma4:e4b',
    group: 'ollama',
    tier: 'Local Edge 4B',
    bestFor: 'Private local Effective 4B on Mac mini / MBP (E4B <-> E2B)',
  },
  {
    id: 'ollama-gemma4-e2b',
    name: 'Ollama Gemma 4 E2B',
    provider: 'ollama',
    model: 'gemma4:e2b',
    group: 'ollama',
    tier: 'Local Fast',
    bestFor: 'Fast private local Effective 2B on Mac mini / MBP (E2B <-> E4B)',
  },
  {
    id: 'ollama-llama3.2-3b',
    name: 'Ollama Llama 3.2 3B',
    provider: 'ollama',
    model: 'llama3.2:3b',
    group: 'ollama',
    tier: 'Local Compact',
    bestFor: 'Compact local Meta Llama model for quick private queries',
  },
] as const;

export const DEPRECATED_AI_MODEL_PATTERNS: readonly string[] = [
  'gemini-2.5-',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gpt-4o-mini',
  'gpt-4.1',
  'gpt-5-nano',
] as const;

function isFallbackProvider(value: string): value is AiCloudOrLocalProvider {
  return value === 'openai' || value === 'gemini' || value === 'ollama';
}

export function isAiProviderTier(value: string): value is AiProviderTier {
  return value === 'on_device' || isFallbackProvider(value);
}

/**
 * Normalizes a requested or env-configured provider priority order into a
 * deduplicated 4-provider fallback chain, always appending omitted providers
 * in DEFAULT_AI_PROVIDER_ORDER ('openai' -> 'gemini' -> 'ollama' -> 'on_device').
 */
export function normalizeProviderOrder(
  requestedOrder?: readonly string[] | string | null,
  envOrderRaw?: string,
): AiProviderTier[] {
  const parseSource = (
    src?: readonly string[] | string | null,
  ): AiProviderTier[] => {
    if (!src) return [];
    const tokens = Array.isArray(src)
      ? src
      : typeof src === 'string'
        ? src.split(',')
        : [];
    const normalized: AiProviderTier[] = [];
    for (const raw of tokens) {
      if (typeof raw !== 'string') continue;
      const cleaned = raw.trim().toLowerCase();
      const mapped =
        cleaned === 'local'
          ? 'ollama'
          : cleaned === 'phone'
            ? 'on_device'
            : cleaned;
      if (isAiProviderTier(mapped) && !normalized.includes(mapped)) {
        normalized.push(mapped);
      }
    }
    return normalized;
  };

  const primary = parseSource(requestedOrder);
  const fromEnv = primary.length > 0 ? primary : parseSource(envOrderRaw);
  const result = [...fromEnv];

  for (const fallback of DEFAULT_AI_PROVIDER_ORDER) {
    if (!result.includes(fallback)) {
      result.push(fallback);
    }
  }

  return result;
}

/**
 * Filters a 4-tier priority list down to providers the NestJS server can execute
 * directly (skipping phone-only 'on_device', and skipping paid cloud providers
 * when the user has enabled "Local Only — Never Call Paid Cloud").
 *
 * When `strictProviderOrder` is true, only server providers explicitly present
 * in `requestedOrder` are returned (omitted providers are NOT auto-appended),
 * enabling true multi-segment hybrid routing (e.g. Mac First: Mac -> Phone -> Cloud).
 */
export function extractServerExecutableProviders(
  requestedOrder?: readonly string[] | string | null,
  envOrderRaw?: string,
  localOnly = false,
  strictProviderOrder = false,
): AiCloudOrLocalProvider[] {
  if (strictProviderOrder && requestedOrder) {
    const tokens = Array.isArray(requestedOrder)
      ? requestedOrder
      : typeof requestedOrder === 'string'
        ? requestedOrder.split(',')
        : [];
    const strictProviders: AiCloudOrLocalProvider[] = [];
    for (const raw of tokens) {
      if (typeof raw !== 'string') continue;
      const cleaned = raw.trim().toLowerCase();
      const mapped = cleaned === 'local' ? 'ollama' : cleaned;
      if (isFallbackProvider(mapped) && !strictProviders.includes(mapped)) {
        strictProviders.push(mapped);
      }
    }
    return localOnly
      ? strictProviders.filter((provider) => provider === 'ollama')
      : strictProviders;
  }

  const fullOrder = normalizeProviderOrder(requestedOrder, envOrderRaw);
  const serverProviders = fullOrder.filter(isFallbackProvider);
  if (localOnly) {
    return serverProviders.filter((provider) => provider === 'ollama');
  }
  return serverProviders;
}

export function sanitizeAiTierModels(raw: unknown): AiTierModelPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const sanitized: AiTierModelPreferences = {};
  for (const [rawKey, rawValue] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    const key = rawKey.trim().toLowerCase();
    if (!isAiProviderTier(key)) {
      continue;
    }
    if (typeof rawValue !== 'string') {
      continue;
    }
    const trimmed = rawValue.trim();
    if (trimmed.length > 0 && trimmed.length <= 120) {
      sanitized[key] = trimmed;
    }
  }

  return sanitized;
}

/**
 * Resolves local Ollama model fallback order:
 * - Default `gemma4:latest` / `gemma4` falls through installed Gemma 4 variants
 * - Explicit `gemma4:e4b` <-> `gemma4:e2b` keeps mutual edge-pair fallback
 */
export function resolveOllamaFallbackModels(
  requestedModel?: string,
  defaultModel: string = AI_MODELS.ollama.defaultModel,
): string[] {
  const raw =
    requestedModel && requestedModel.trim() && requestedModel !== 'default'
      ? requestedModel.trim()
      : defaultModel.trim() || AI_MODELS.ollama.defaultModel;

  const lower = raw.toLowerCase();
  if (lower === 'gemma4:latest' || lower === 'gemma4') {
    return ['gemma4:latest', 'gemma4:12b', 'gemma4:e4b', 'gemma4:e2b'];
  }
  if (lower === 'gemma4:e4b') {
    return ['gemma4:e4b', 'gemma4:e2b'];
  }
  if (lower === 'gemma4:e2b') {
    return ['gemma4:e2b', 'gemma4:e4b'];
  }

  return [raw];
}

export function resolveProviderForModel(
  model?: string,
): AiCloudOrLocalProvider | null {
  if (!model || model === 'default') return null;

  const lowerModel = model.trim().toLowerCase();
  if (
    lowerModel.startsWith('gpt-') ||
    lowerModel.startsWith('gpt5') ||
    lowerModel.includes('openai')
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
    lowerModel.includes('phi') ||
    lowerModel.includes('deepseek')
  ) {
    return 'ollama';
  }

  return null;
}
