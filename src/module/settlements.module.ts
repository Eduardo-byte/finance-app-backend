import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { SettlementsController } from 'src/controllers/settlements.controller';
import { SettlementsRepository } from 'src/repositories/settlements.repository';
import { SettlementsService } from 'src/services/settlements.service';
import { SupabaseModule } from './supabase.module';
import { UserModule } from './user.module';

@Module({
  imports: [SupabaseModule, AuthModule, UserModule],
  controllers: [SettlementsController],
  providers: [SettlementsService, SettlementsRepository],
  exports: [SettlementsService, SettlementsRepository],
})
export class SettlementsModule {}
