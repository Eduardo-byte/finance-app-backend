import { Module } from '@nestjs/common';
import { SupabaseModule } from 'src/module/supabase.module';
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from 'src/auth/auth.module';
import { UserModule } from './module/user.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    SupabaseModule,
    AuthModule,
    UserModule,
  ],
})
export class AppModule {}