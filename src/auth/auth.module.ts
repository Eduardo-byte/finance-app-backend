import { Module } from '@nestjs/common';
import { SupabaseModule } from 'src/module/supabase.module';
import { AuthGuard } from './auth.guard';
import { AuthController } from 'src/controllers/auth.controller';
import { AuthService } from 'src/services/auth.service';

@Module({
  imports: [SupabaseModule],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard],
  exports: [AuthService, AuthGuard],
})
export class AuthModule {}
