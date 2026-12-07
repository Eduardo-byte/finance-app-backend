import { Module } from '@nestjs/common';
import { SupabaseModule } from '../../module/supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiService } from '../services/ai.service';
import { OllamaProviderService } from '../providers/ollama-provider.service';
import { GeminiProviderService } from '../providers/gemini-provider.service';
import { OpenAiProviderService } from '../providers/openai-provider.service';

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
