import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  VALID_AI_PROVIDER_TIERS,
  type AiCloudOrLocalProvider,
  type AiProviderOrderPreset,
  type AiProviderTier,
} from '../core/models';

export class ChatMessageDto {
  @IsString()
  @IsNotEmpty()
  role!: string;

  @IsString()
  content!: string;
}

export class AiChatRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'message is required.' })
  message!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChatMessageDto)
  history?: ChatMessageDto[];

  @IsOptional()
  @IsString()
  provider?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsArray()
  @IsIn(Array.from(VALID_AI_PROVIDER_TIERS), {
    each: true,
    message:
      'providerOrder entries must each be one of: on_device, ollama, openai, gemini.',
  })
  providerOrder?: AiProviderTier[];

  @IsOptional()
  @IsBoolean()
  strictProviderOrder?: boolean;
}

export class LocalAiToolCallDto {
  @IsString()
  @IsNotEmpty({ message: 'tool type is required.' })
  type!: string;

  @IsOptional()
  @IsObject()
  parameters?: Record<string, unknown>;
}

export class LocalAiContextRequestDto {
  @IsOptional()
  @IsBoolean()
  includeDashboardSummary?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LocalAiToolCallDto)
  requestedTools?: LocalAiToolCallDto[];
}

export class LocalAiInterpretRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'rawResponse is required.' })
  rawResponse!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LocalAiToolCallDto)
  executedTools?: LocalAiToolCallDto[];

  @IsOptional()
  @IsString()
  providerUsed?: string;

  @IsOptional()
  @IsString()
  modelUsed?: string;
}

export class ConfirmActionDraftDto {
  // Universal draft envelope fields (Milestone 9B.3+)
  @IsOptional()
  @IsString()
  actionType?: string;

  @IsOptional()
  @IsString()
  domain?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  summary?: string;

  @IsOptional()
  @IsIn(['normal', 'destructive'])
  riskLevel?: 'normal' | 'destructive';

  @IsOptional()
  @IsArray()
  editableFields?: Record<string, unknown>[];

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  // Legacy flat fields (backwards-compatible with live TransactionDraftCard & AccountDraftCard)
  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsString()
  id?: string;

  // Account draft fields
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  account_type?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  balance?: number;

  @IsOptional()
  @IsBoolean()
  is_joint?: boolean;

  @IsOptional()
  @IsBoolean()
  included_in_safe_to_spend?: boolean;

  @IsOptional()
  @IsString()
  account_purpose?: string;

  // Transaction draft fields
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsString()
  categoryName?: string;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsString()
  savingGoalId?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  scope?: string;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  payerId?: string;

  @IsOptional()
  @IsString()
  allocatedUserId?: string;

  @IsOptional()
  @IsString()
  allocationMode?: string;

  @IsOptional()
  @IsString()
  responsibility_type?: string;

  @IsOptional()
  @IsString()
  transfer_to_account_id?: string;

  @IsOptional()
  @IsString()
  status?: string;

  // Draft UI metadata
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  confidence?: number;

  @IsOptional()
  @IsBoolean()
  needsConfirmation?: boolean;
}

export interface AiModelOptionDto {
  id: string;
  name: string;
  provider: 'auto' | AiCloudOrLocalProvider;
  model: string;
  group: 'smart_default' | 'openai' | 'gemini' | 'ollama';
  tier: string;
  bestFor: string;
  isDefault: boolean;
  available: boolean;
  discoveredDynamically: boolean;
}

export interface AiModelsDiscoveryResponseDto {
  defaultProviderOrder: AiProviderTier[];
  providerOrderPresets: AiProviderOrderPreset[];
  providers: {
    openai: { configured: boolean; defaultModel: string };
    gemini: { configured: boolean; defaultModel: string };
    ollama: {
      reachable: boolean;
      activeHost: string | null;
      hostsChecked: number;
      installedModels: string[];
      defaultModel: string;
    };
  };
  models: AiModelOptionDto[];
}

export interface LocalAiContextResponseDto {
  systemPrompt: string;
  loadedTools: string[];
  localOnly: boolean;
  aiProviderOrder: AiProviderTier[];
  aiTierModels: Partial<Record<AiProviderTier, string>>;
}

export interface LocalAiInterpretResponseDto {
  status: 'final' | 'needs_tool_followup';
  executedTools: LocalAiToolCallDto[];
  systemPrompt?: string;
  toolSummaryMessage?: string;
  response?: Record<string, unknown>;
}

export const SUPPORTED_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export class ScanReceiptRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(10_500_000, {
    message: 'Receipt image is too large. Please capture a smaller photo.',
  })
  imageBase64?: string;

  @IsOptional()
  @IsIn(Array.from(SUPPORTED_RECEIPT_MIME_TYPES), {
    message: 'mimeType must be one of: image/jpeg, image/png, image/webp.',
  })
  mimeType?: (typeof SUPPORTED_RECEIPT_MIME_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(50_000)
  rawExtractionJson?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  @IsOptional()
  @IsString()
  provider?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsArray()
  @IsIn(Array.from(VALID_AI_PROVIDER_TIERS), {
    each: true,
    message:
      'providerOrder entries must each be one of: on_device, ollama, openai, gemini.',
  })
  providerOrder?: AiProviderTier[];

  @IsOptional()
  @IsBoolean()
  strictProviderOrder?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  providerUsed?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  modelUsed?: string;
}

export interface ReceiptExtractionSummaryDto {
  merchant: string;
  amount: number;
  date: string;
  categoryName: string;
  lineItemsSummary: string;
  confidence: number;
}

export interface ScanReceiptResponseDto {
  reply: string;
  draft: Record<string, unknown>;
  extraction: ReceiptExtractionSummaryDto;
  providerUsed: string;
  modelUsed: string;
}
