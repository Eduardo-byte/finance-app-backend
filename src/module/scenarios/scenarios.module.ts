import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { ScenariosController } from 'src/controllers/scenarios/scenarios.controller';
import { ScenariosMapper } from 'src/mappers/scenarios/scenarios.mapper';
import { ScenariosRepository } from 'src/repositories/scenarios/scenarios.repository';
import { ScenariosService } from 'src/services/scenarios/scenarios.service';
import { CalendarModule } from '../calendar/calendar.module';
import { DebtsModule } from '../debts/debts.module';
import { ForecastModule } from '../forecast/forecast.module';
import { SupabaseModule } from '../supabase/supabase.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    ForecastModule,
    CalendarModule,
    DebtsModule,
  ],
  controllers: [ScenariosController],
  providers: [ScenariosService, ScenariosRepository, ScenariosMapper],
  exports: [ScenariosService, ScenariosRepository, ScenariosMapper],
})
export class ScenariosModule {}
