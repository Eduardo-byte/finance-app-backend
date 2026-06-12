import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { DashboardService } from 'src/services/dashboard.service';

@UseGuards(AuthGuard)
@Controller('dashboard/stats')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) { }

  @Get()
  async getDashboardStats() {
    return this.dashboardService.getDashboardStats();
  }
}
