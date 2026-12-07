import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { User } from '@supabase/supabase-js';
import { AuthGuard } from 'src/auth/auth.guard';
import {
  CreateCategoryDto,
  UpdateCategoryDto,
} from 'src/models/categories.dto';
import { CategoriesService } from 'src/services/categories/categories.service';

export interface AuthenticatedRequest extends Request {
  user: User;
  token: string;
}

@UseGuards(AuthGuard)
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {
    // Initialized
  }

  @Get()
  async getAll(@Req() req: AuthenticatedRequest) {
    return this.categoriesService.getAll(req.user.id);
  }

  @Post()
  async create(
    @Body() body: CreateCategoryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.categoriesService.create(body, req.user.id);
  }

  @Put()
  async update(
    @Query('id') id: string,
    @Body() body: UpdateCategoryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const categoryId = id || (body?.id as string);
    return this.categoriesService.update(categoryId, body, req.user.id);
  }

  @Delete()
  async delete(@Query('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.delete(id, req.user.id);
  }
}
