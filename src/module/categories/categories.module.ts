import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AuthModule } from 'src/auth/auth.module';
import { CategoriesController } from 'src/controllers/categories/categories.controller';
import { CategoriesMapper } from 'src/mappers/categories/categories.mapper';
import { CategoriesService } from 'src/services/categories/categories.service';
import { CategoriesRepository } from 'src/repositories/categories/categories.repository';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [CategoriesController],
  providers: [CategoriesService, CategoriesRepository, CategoriesMapper],
  exports: [CategoriesService, CategoriesRepository, CategoriesMapper],
})
export class CategoriesModule {}
