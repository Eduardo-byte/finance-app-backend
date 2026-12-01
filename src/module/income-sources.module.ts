import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { IncomeSourcesController } from 'src/controllers/income-sources.controller';
import { IncomeSourcesRepository } from 'src/repositories/income-sources.repository';
import { IncomeSourcesService } from 'src/services/income-sources.service';
import { SupabaseModule } from './supabase.module';
import { UserModule } from './user.module';

@Module({
  imports: [SupabaseModule, AuthModule, UserModule],
  controllers: [IncomeSourcesController],
  providers: [IncomeSourcesService, IncomeSourcesRepository],
  exports: [IncomeSourcesService, IncomeSourcesRepository],
})
export class IncomeSourcesModule {}
