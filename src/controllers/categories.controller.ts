import { Controller, Get, Post, Body, UseGuards, Req } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { CategoriesService } from 'src/services/categories.service';

@UseGuards(AuthGuard)
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) { }

  @Get()
  async getAll(@Req() req: any) {
    return this.categoriesService.getAll(req.user.id);
  }

  @Post()
  async create(@Body() body: any, @Req() req: any) {
    return this.categoriesService.create(body, req.user.id);
  }
}
