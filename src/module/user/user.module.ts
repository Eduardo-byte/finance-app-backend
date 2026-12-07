import { Module } from '@nestjs/common';
import { UserController } from 'src/controllers/user/user.controller';
import { UserMapper } from 'src/mappers/user/user.mapper';
import { UserService } from 'src/services/user/user.service';
import { UserRepository } from 'src/repositories/user/user.repository';
import { SupabaseModule } from '../supabase/supabase.module';
import { AuthGuard } from 'src/auth/auth.guard';
import { AuthModule } from 'src/auth/auth.module';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [UserController],
  providers: [UserService, UserRepository, UserMapper, AuthGuard],
  exports: [UserService, UserRepository, UserMapper],
})
export class UserModule {}
