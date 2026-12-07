import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import {
  ConvertScenarioDto,
  CreateScenarioDto,
  ScenariosListQueryDto,
  SimulateScenarioDto,
  UpdateScenarioDto,
} from 'src/models/scenarios.dto';
import type { FinancialScenarioRecord } from 'src/repositories/scenarios/scenarios.repository';
import { ScenariosService } from 'src/services/scenarios/scenarios.service';
import type { ConvertScenarioResult } from 'src/services/scenarios/scenarios.service';
import type { ScenarioSimulationResult } from 'src/utils/forecast/scenario-simulator.util';

export interface AuthenticatedScenariosRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('scenarios')
export class ScenariosController {
  constructor(private readonly scenariosService: ScenariosService) {}

  @Get()
  async getAll(
    @Query() query: ScenariosListQueryDto,
    @Req() req: AuthenticatedScenariosRequest,
  ): Promise<FinancialScenarioRecord[]> {
    return this.scenariosService.getAll(req.user.id, query?.view);
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<FinancialScenarioRecord> {
    return this.scenariosService.getById(id);
  }

  @Post()
  async create(
    @Body() body: CreateScenarioDto,
    @Req() req: AuthenticatedScenariosRequest,
  ): Promise<FinancialScenarioRecord> {
    return this.scenariosService.create(body ?? {}, req.user.id);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() body: UpdateScenarioDto,
  ): Promise<FinancialScenarioRecord> {
    return this.scenariosService.update(id, body ?? {});
  }

  @Delete(':id')
  async delete(
    @Param('id') id: string,
    @Req() req: AuthenticatedScenariosRequest,
  ): Promise<{ success: boolean }> {
    return this.scenariosService.delete(id, req.user.id);
  }

  @Post('simulate')
  async simulate(
    @Body() body: SimulateScenarioDto,
    @Req() req: AuthenticatedScenariosRequest,
  ): Promise<ScenarioSimulationResult> {
    return this.scenariosService.simulate(req.user.id, body ?? {});
  }

  @Post(':id/convert')
  async convert(
    @Param('id') id: string,
    @Body() body: ConvertScenarioDto,
    @Req() req: AuthenticatedScenariosRequest,
  ): Promise<ConvertScenarioResult> {
    return this.scenariosService.convert(id, req.user.id, body ?? {});
  }
}
