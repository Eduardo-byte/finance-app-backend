import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiModule } from './ai.module';
import { AiChatController } from 'src/controllers/ai-chat.controller';
import { AiChatService } from 'src/services/ai-chat.service';
import { AiChatRepository } from 'src/repositories/ai-chat.repository';
import { AiToolRegistry } from 'src/services/ai/tool-registry.service';
import { AiActionRouter } from 'src/services/ai/action-router.service';

import { AccountsModule } from './accounts.module';

@Module({
  imports: [SupabaseModule, AuthModule, AiModule, AccountsModule],
  controllers: [AiChatController],
  providers: [AiChatService, AiChatRepository, AiToolRegistry, AiActionRouter],
})
export class AiChatModule {}
