import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { ScenariosController } from 'src/controllers/scenarios.controller';
import { ScenariosRepository } from 'src/repositories/scenarios.repository';
import { ScenariosService } from 'src/services/scenarios.service';
import { CalendarModule } from './calendar.module';
import { DebtsModule } from './debts.module';
import { ForecastModule } from './forecast.module';
import { SupabaseModule } from './supabase.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    ForecastModule,
    CalendarModule,
    DebtsModule,
  ],
  controllers: [ScenariosController],
  providers: [ScenariosService, ScenariosRepository],
  exports: [ScenariosService, ScenariosRepository],
})
export class ScenariosModule {}
