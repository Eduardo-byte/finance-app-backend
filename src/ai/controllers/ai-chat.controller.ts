import { Controller, Get, Post, Body, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import { AiConfirmedActionReceipt } from 'src/ai/core/types';
import {
  AiChatRequestDto,
  AiModelsDiscoveryResponseDto,
  ConfirmActionDraftDto,
  LocalAiContextRequestDto,
  LocalAiContextResponseDto,
  LocalAiInterpretRequestDto,
  LocalAiInterpretResponseDto,
  ScanReceiptRequestDto,
  ScanReceiptResponseDto,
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
  async getModels(
    @Req() req?: AuthenticatedAiRequest,
  ): Promise<AiModelsDiscoveryResponseDto> {
    const caller = req?.user?.id
      ? { id: req.user.id, email: req.user.email }
      : undefined;
    return this.aiChatService.getAvailableModels(caller);
  }

  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @Post('chat')
  async processChat(
    @Body() body: AiChatRequestDto,
    @Req() req?: AuthenticatedAiRequest,
  ): Promise<Record<string, unknown>> {
    const {
      message,
      history = [],
      provider,
      model,
      providerOrder,
      strictProviderOrder,
    } = body;
    const caller = req?.user?.id
      ? { id: req.user.id, email: req.user.email }
      : undefined;
    if (strictProviderOrder) {
      return this.aiChatService.processChat(
        message,
        history,
        provider,
        model,
        providerOrder,
        caller,
        true,
      );
    }
    return this.aiChatService.processChat(
      message,
      history,
      provider,
      model,
      providerOrder,
      caller,
    );
  }

  @Post('local/context')
  async getLocalContext(
    @Body() body: LocalAiContextRequestDto,
    @Req() req?: AuthenticatedAiRequest,
  ): Promise<LocalAiContextResponseDto> {
    const caller = req?.user?.id
      ? { id: req.user.id, email: req.user.email }
      : undefined;
    return this.aiChatService.buildLocalContext(body, caller);
  }

  @Post('local/interpret')
  async interpretLocalResponse(
    @Body() body: LocalAiInterpretRequestDto,
    @Req() req?: AuthenticatedAiRequest,
  ): Promise<LocalAiInterpretResponseDto> {
    const caller = req?.user?.id
      ? { id: req.user.id, email: req.user.email }
      : undefined;
    return this.aiChatService.interpretLocalResponse(body, caller);
  }

  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @Post('receipt/scan')
  async scanReceipt(
    @Body() body: ScanReceiptRequestDto,
    @Req() req?: AuthenticatedAiRequest,
  ): Promise<ScanReceiptResponseDto> {
    const caller = req?.user?.id
      ? { id: req.user.id, email: req.user.email }
      : undefined;
    return this.aiChatService.scanReceipt(body, caller);
  }

  @Throttle({ default: { ttl: 60_000, limit: 20 } })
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
