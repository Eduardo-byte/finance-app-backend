import { Controller, Get, Post, Body, Req, UseGuards } from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import { AiConfirmedActionReceipt } from 'src/ai/core/types';
import {
  AiChatRequestDto,
  AiModelsDiscoveryResponseDto,
  ConfirmActionDraftDto,
} from 'src/ai/models/ai-chat.dto';
import { AiChatService } from 'src/ai/services/ai-chat.service';

export interface AuthenticatedAiRequest extends Request {
  user?: User;
}

@UseGuards(AuthGuard)
@Controller('ai')
export class AiChatController {
  constructor(private readonly aiChatService: AiChatService) {
    // Initialized
  }

  @Get('models')
  async getModels(): Promise<AiModelsDiscoveryResponseDto> {
    return this.aiChatService.getAvailableModels();
  }

  @Post('chat')
  async processChat(
    @Body() body: AiChatRequestDto,
    @Req() req?: AuthenticatedAiRequest,
  ): Promise<Record<string, unknown>> {
    const { message, history = [], provider, model, providerOrder } = body;
    const caller = req?.user?.id
      ? { id: req.user.id, email: req.user.email }
      : undefined;
    return this.aiChatService.processChat(
      message,
      history,
      provider,
      model,
      providerOrder,
      caller,
    );
  }

  @Post('confirm-action')
  async confirmAction(
    @Body() body: ConfirmActionDraftDto,
    @Req() req?: AuthenticatedAiRequest,
  ): Promise<AiConfirmedActionReceipt> {
    const caller = req?.user?.id
      ? { id: req.user.id, email: req.user.email }
      : undefined;
    return this.aiChatService.confirmAction(
      body as unknown as Record<string, unknown>,
      caller,
    );
  }
}
