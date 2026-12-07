import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import {
  VALID_AI_FALLBACK_PROVIDERS,
  type AiCloudOrLocalProvider,
  type AiProviderOrderPreset,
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
  @IsIn(Array.from(VALID_AI_FALLBACK_PROVIDERS), {
    each: true,
    message:
      'providerOrder entries must each be one of: openai, gemini, ollama.',
  })
  providerOrder?: AiCloudOrLocalProvider[];
}

export class ConfirmActionDraftDto {
  @IsOptional()
  @IsString()
  type?: string;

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

  // Draft UI metadata (accepted safely from TransactionDraftCard / AccountDraftCard)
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
  defaultProviderOrder: AiCloudOrLocalProvider[];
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
