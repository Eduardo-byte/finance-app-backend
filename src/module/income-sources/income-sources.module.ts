import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { IncomeSourcesController } from 'src/controllers/income-sources/income-sources.controller';
import { IncomeSourcesMapper } from 'src/mappers/income-sources/income-sources.mapper';
import { IncomeSourcesRepository } from 'src/repositories/income-sources/income-sources.repository';
import { IncomeSourcesService } from 'src/services/income-sources/income-sources.service';
import { SupabaseModule } from '../supabase/supabase.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [SupabaseModule, AuthModule, UserModule],
  controllers: [IncomeSourcesController],
  providers: [
    IncomeSourcesService,
    IncomeSourcesRepository,
    IncomeSourcesMapper,
  ],
  exports: [IncomeSourcesService, IncomeSourcesRepository, IncomeSourcesMapper],
})
export class IncomeSourcesModule {}
