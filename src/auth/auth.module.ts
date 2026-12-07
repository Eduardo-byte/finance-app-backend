import { Module } from '@nestjs/common';
import { SupabaseModule } from 'src/module/supabase/supabase.module';
import { AuthGuard } from './auth.guard';
import { AuthController } from 'src/controllers/auth/auth.controller';
import { AuthMapper } from 'src/mappers/auth/auth.mapper';
import { AuthService } from 'src/services/auth/auth.service';

@Module({
  imports: [SupabaseModule],
  controllers: [AuthController],
  providers: [AuthService, AuthMapper, AuthGuard],
  exports: [AuthService, AuthMapper, AuthGuard],
})
export class AuthModule {}
