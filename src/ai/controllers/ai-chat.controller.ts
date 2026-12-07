import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import {
  AiChatRequestDto,
  ConfirmActionDraftDto,
} from 'src/ai/models/ai-chat.dto';
import { AiChatService } from 'src/ai/services/ai-chat.service';

@UseGuards(AuthGuard)
@Controller('ai')
export class AiChatController {
  constructor(private readonly aiChatService: AiChatService) {
    // Initialized
  }

  @Post('chat')
  async processChat(
    @Body() body: AiChatRequestDto,
  ): Promise<Record<string, unknown>> {
    const { message, history = [], provider, model } = body;
    return this.aiChatService.processChat(message, history, provider, model);
  }

  @Post('confirm-action')
  async confirmAction(@Body() body: ConfirmActionDraftDto) {
    return this.aiChatService.confirmAction(
      body as unknown as Record<string, unknown>,
    );
  }
}
