import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { SettlementsController } from 'src/controllers/settlements/settlements.controller';
import { SettlementsMapper } from 'src/mappers/settlements/settlements.mapper';
import { SettlementsRepository } from 'src/repositories/settlements/settlements.repository';
import { SettlementsService } from 'src/services/settlements/settlements.service';
import { SupabaseModule } from '../supabase/supabase.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [SupabaseModule, AuthModule, UserModule],
  controllers: [SettlementsController],
  providers: [SettlementsService, SettlementsRepository, SettlementsMapper],
  exports: [SettlementsService, SettlementsRepository, SettlementsMapper],
})
export class SettlementsModule {}
