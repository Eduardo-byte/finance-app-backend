import { Module } from '@nestjs/common';
import { SupabaseModule } from '../../module/supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiModule } from './ai.module';
import { AiChatController } from 'src/ai/controllers/ai-chat.controller';
import { AiChatMapper } from 'src/ai/mappers/ai-chat.mapper';
import { AiChatService } from 'src/ai/services/ai-chat.service';
import { AiChatRepository } from 'src/ai/repositories/ai-chat.repository';
import { AiToolRegistry } from 'src/ai/services/tool-registry.service';
import { AiActionRouter } from 'src/ai/services/action-router.service';

import { AccountsModule } from '../../module/accounts/accounts.module';

@Module({
  imports: [SupabaseModule, AuthModule, AiModule, AccountsModule],
  controllers: [AiChatController],
  providers: [
    AiChatService,
    AiChatRepository,
    AiChatMapper,
    AiToolRegistry,
    AiActionRouter,
  ],
})
export class AiChatModule {}
