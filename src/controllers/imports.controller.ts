import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import type {
  StatementImportRecord,
  StatementImportRowRecord,
} from 'src/repositories/imports.repository';
import { ImportsService } from 'src/services/imports.service';
import type {
  ConfirmImportPayload,
  ConfirmImportResponse,
  ParseStatementImportPayload,
  StatementImportDetailResponse,
  UpdateImportRowPayload,
} from 'src/services/imports.service';

export interface AuthenticatedImportsRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('imports')
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Get()
  async listImports(
    @Query('account_id') accountId?: string,
  ): Promise<StatementImportRecord[]> {
    return this.importsService.listImports(accountId);
  }

  @Post('parse')
  async parseStatement(
    @Body() body: ParseStatementImportPayload,
    @Req() req: AuthenticatedImportsRequest,
  ): Promise<StatementImportDetailResponse> {
    return this.importsService.parseStatement(body ?? {}, req.user.id);
  }

  @Get(':id')
  async getImportById(
    @Param('id') id: string,
  ): Promise<StatementImportDetailResponse> {
    return this.importsService.getImportById(id);
  }

  @Patch(':id/rows/:rowId')
  async updateImportRow(
    @Param('id') id: string,
    @Param('rowId') rowId: string,
    @Body() body: UpdateImportRowPayload,
  ): Promise<StatementImportRowRecord> {
    return this.importsService.updateImportRow(id, rowId, body ?? {});
  }

  @Post(':id/confirm')
  async confirmImport(
    @Param('id') id: string,
    @Body() body: ConfirmImportPayload,
    @Req() req: AuthenticatedImportsRequest,
  ): Promise<ConfirmImportResponse> {
    return this.importsService.confirmImport(id, req.user.id, body ?? {});
  }

  @Delete(':id')
  async deleteImport(
    @Param('id') id: string,
    @Req() req: AuthenticatedImportsRequest,
  ): Promise<{ success: boolean }> {
    return this.importsService.deleteImport(id, req.user.id);
  }
}
