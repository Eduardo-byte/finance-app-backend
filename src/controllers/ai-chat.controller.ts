import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AiChatService } from 'src/services/ai-chat.service';

@UseGuards(AuthGuard)
@Controller('ai/chat')
export class AiChatController {
  constructor(private readonly aiChatService: AiChatService) { }

  @Post()
  async processChat(@Body() body: any) {
    const { message, history, provider, model } = body;
    return this.aiChatService.processChat(message, history, provider, model);
  }
}
