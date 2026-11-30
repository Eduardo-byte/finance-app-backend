import { Module } from '@nestjs/common';
import { UserController } from 'src/controllers/user.controller';
import { UserService } from 'src/services/user.service';
import { UserRepository } from 'src/repositories/user.repository';
import { SupabaseModule } from './supabase.module';
import { AuthGuard } from 'src/auth/auth.guard';
import { AuthModule } from 'src/auth/auth.module';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [UserController],
  providers: [UserService, UserRepository, AuthGuard],
  exports: [UserService, UserRepository],
})
export class UserModule {}
