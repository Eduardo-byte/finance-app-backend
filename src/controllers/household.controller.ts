import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@supabase/supabase-js';
import { Request } from 'express';
import { AuthGuard } from 'src/auth/auth.guard';
import { HouseholdService } from 'src/services/household.service';
import type {
  HouseholdStatusResponse,
  JointTopUpQueryParams,
  JointTopUpResponse,
} from 'src/services/household.service';

export interface AuthenticatedHouseholdRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('household')
export class HouseholdController {
  constructor(private readonly householdService: HouseholdService) {}

  @Get()
  async getHousehold(
    @Req() req: AuthenticatedHouseholdRequest,
  ): Promise<HouseholdStatusResponse> {
    return this.householdService.getHouseholdStatus(
      req.user.id,
      req.user.email || '',
    );
  }

  @Get('joint-topup')
  async getJointTopUp(
    @Req() req: AuthenticatedHouseholdRequest,
    @Query() query: JointTopUpQueryParams,
  ): Promise<JointTopUpResponse> {
    return this.householdService.getJointTopUp(
      req.user.id,
      req.user.email || '',
      query,
    );
  }

  @Post('invite')
  async invitePartner(
    @Body() body: { email?: string },
    @Req() req: AuthenticatedHouseholdRequest,
  ) {
    return this.householdService.invitePartner(
      req.user.id,
      req.user.email || '',
      body?.email,
    );
  }

  @Post('accept')
  async acceptInvite(
    @Body() body: { inviteId?: string },
    @Req() req: AuthenticatedHouseholdRequest,
  ) {
    return this.householdService.acceptInvite(
      req.user.id,
      req.user.email || '',
      body?.inviteId,
    );
  }

  @Post('cancel')
  async cancelInvite(
    @Body() body: { inviteId?: string },
    @Req() req: AuthenticatedHouseholdRequest,
  ) {
    return this.householdService.cancelInvite(
      req.user.id,
      req.user.email || '',
      body?.inviteId,
    );
  }

  @Delete('unlink')
  async unlinkPartner(@Req() req: AuthenticatedHouseholdRequest) {
    return this.householdService.unlinkPartner(
      req.user.id,
      req.user.email || '',
    );
  }
}
