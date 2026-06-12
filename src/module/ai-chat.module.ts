import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiModule } from './ai.module';
import { AiChatController } from 'src/controllers/ai-chat.controller';
import { AiChatService } from 'src/services/ai-chat.service';

@Module({
  imports: [SupabaseModule, AuthModule, AiModule],
  controllers: [AiChatController],
  providers: [AiChatService],
})
export class AiChatModule {}
