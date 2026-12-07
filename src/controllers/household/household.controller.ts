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
import {
  InviteActionDto,
  InvitePartnerDto,
  JointTopUpQueryDto,
} from 'src/models/household.dto';
import { HouseholdService } from 'src/services/household/household.service';
import type {
  HouseholdStatusResponse,
  JointTopUpResponse,
} from 'src/services/household/household.service';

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
    @Query() query: JointTopUpQueryDto,
  ): Promise<JointTopUpResponse> {
    return this.householdService.getJointTopUp(
      req.user.id,
      req.user.email || '',
      query,
    );
  }

  @Post('invite')
  async invitePartner(
    @Body() body: InvitePartnerDto,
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
    @Body() body: InviteActionDto,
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
    @Body() body: InviteActionDto,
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
