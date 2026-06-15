import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiService } from 'src/services/ai.service';
import { OllamaProviderService } from 'src/services/ai/providers/ollama-provider.service';
import { GeminiProviderService } from 'src/services/ai/providers/gemini-provider.service';
import { OpenAiProviderService } from 'src/services/ai/providers/openai-provider.service';

@Module({
  imports: [SupabaseModule, AuthModule],
  providers: [
    AiService,
    OllamaProviderService,
    GeminiProviderService,
    OpenAiProviderService,
  ],
  exports: [AiService],
})
export class AiModule {}
