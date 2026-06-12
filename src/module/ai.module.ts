import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { AiService } from 'src/services/ai.service';

@Module({
  imports: [SupabaseModule, AuthModule],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
