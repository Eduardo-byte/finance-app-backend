import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AiChatService } from 'src/services/ai-chat.service';

interface ChatBody {
  message: string;
  history: { role: string; content: string }[];
  provider?: string;
  model?: string;
}

@UseGuards(AuthGuard)
@Controller('ai/chat')
export class AiChatController {
  constructor(private readonly aiChatService: AiChatService) {
    // Initialized
  }

  @Post()
  async processChat(@Body() body: ChatBody) {
    const { message, history, provider, model } = body;
    return this.aiChatService.processChat(message, history, provider, model);
  }
}
