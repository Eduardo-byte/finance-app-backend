import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { SavingsController } from 'src/controllers/savings.controller';
import { SavingsService } from 'src/services/savings.service';
import { SavingsRepository } from 'src/repositories/savings.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [SavingsController],
  providers: [SavingsService, SavingsRepository],
  exports: [SavingsService, SavingsRepository],
})
export class SavingsModule {}
