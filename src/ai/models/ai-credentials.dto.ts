import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { OllamaConnectionMode } from '../core/ollama-url-guard';

export const USER_ROLES = ['super_admin', 'user'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const BYOK_PROVIDERS = ['openai', 'gemini', 'ollama'] as const;
export type ByokProvider = (typeof BYOK_PROVIDERS)[number];

export interface AiCallerExecutionPolicy {
  role: UserRole;
  allowServerManagedProviders: boolean;
  openaiApiKey?: string | null;
  geminiApiKey?: string | null;
  personalOllamaHttpsUrl?: string | null;
  personalOllamaLanUrl?: string | null;
}

export class UpsertAiCredentialDto {
  @IsIn(BYOK_PROVIDERS, {
    message: 'provider must be one of: openai, gemini, ollama.',
  })
  provider!: ByokProvider;

  @IsOptional()
  @IsString()
  @MaxLength(512, { message: 'apiKey is too long.' })
  apiKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512, { message: 'baseUrl is too long.' })
  baseUrl?: string;
}

export class TestAiCredentialDto {
  @IsIn(BYOK_PROVIDERS, {
    message: 'provider must be one of: openai, gemini, ollama.',
  })
  provider!: ByokProvider;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  apiKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  baseUrl?: string;
}

export interface CloudCredentialViewDto {
  configured: boolean;
  maskedPreview: string | null;
  lastTestedAt: string | null;
  lastTestStatus: 'ok' | 'error' | null;
  lastTestMessage: string | null;
}

export interface OllamaCredentialViewDto {
  configured: boolean;
  baseUrl: string | null;
  connectionMode: OllamaConnectionMode | null;
  lastTestedAt: string | null;
  lastTestStatus: 'ok' | 'error' | null;
  lastTestMessage: string | null;
}

export interface AiCredentialsStatusResponseDto {
  role: UserRole;
  canUseOwnerManagedAi: boolean;
  credentials: {
    openai: CloudCredentialViewDto;
    gemini: CloudCredentialViewDto;
    ollama: OllamaCredentialViewDto;
  };
}

export interface TestAiCredentialResponseDto {
  ok: boolean;
  provider: ByokProvider;
  connectionMode?: OllamaConnectionMode;
  message: string;
  latencyMs?: number;
  modelsDetected?: number;
}
