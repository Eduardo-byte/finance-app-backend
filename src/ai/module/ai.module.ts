import { Module } from '@nestjs/common';
import { SupabaseModule } from '../../module/supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiCredentialsController } from '../controllers/ai-credentials.controller';
import { AiCredentialsRepository } from '../repositories/ai-credentials.repository';
import { AiCredentialsService } from '../services/ai-credentials.service';
import { AiService } from '../services/ai.service';
import { OllamaProviderService } from '../providers/ollama-provider.service';
import { GeminiProviderService } from '../providers/gemini-provider.service';
import { OpenAiProviderService } from '../providers/openai-provider.service';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [AiCredentialsController],
  providers: [
    AiService,
    AiCredentialsRepository,
    AiCredentialsService,
    OllamaProviderService,
    GeminiProviderService,
    OpenAiProviderService,
  ],
  exports: [AiService, AiCredentialsService],
})
export class AiModule {}
