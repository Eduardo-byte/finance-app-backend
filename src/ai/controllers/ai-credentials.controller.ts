import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import {
  AiCredentialsStatusResponseDto,
  BYOK_PROVIDERS,
  ByokProvider,
  TestAiCredentialDto,
  TestAiCredentialResponseDto,
  UpsertAiCredentialDto,
} from '../models/ai-credentials.dto';
import { AiCredentialsService } from '../services/ai-credentials.service';

interface AuthenticatedCredentialsRequest extends Request {
  user: User;
}

@UseGuards(AuthGuard)
@Controller('ai/credentials')
export class AiCredentialsController {
  constructor(private readonly credentialsService: AiCredentialsService) {}

  @Get()
  async getStatus(
    @Req() req: AuthenticatedCredentialsRequest,
  ): Promise<AiCredentialsStatusResponseDto> {
    return this.credentialsService.getCredentialsStatus(req.user.id);
  }

  @Put()
  async upsert(
    @Body() body: UpsertAiCredentialDto,
    @Req() req: AuthenticatedCredentialsRequest,
  ): Promise<AiCredentialsStatusResponseDto> {
    return this.credentialsService.upsertCredential(req.user.id, body);
  }

  @Post('test')
  async testConnection(
    @Body() body: TestAiCredentialDto,
    @Req() req: AuthenticatedCredentialsRequest,
  ): Promise<TestAiCredentialResponseDto> {
    return this.credentialsService.testCredential(req.user.id, body);
  }

  @Delete(':provider')
  async remove(
    @Param('provider') provider: string,
    @Req() req: AuthenticatedCredentialsRequest,
  ): Promise<AiCredentialsStatusResponseDto> {
    const normalized = provider.trim().toLowerCase() as ByokProvider;
    if (!BYOK_PROVIDERS.includes(normalized)) {
      throw new BadRequestException(
        'provider must be one of: openai, gemini, ollama.',
      );
    }
    return this.credentialsService.removeCredential(req.user.id, normalized);
  }
}
