import { Injectable, Optional } from '@nestjs/common';
import { CategoriesMapper } from 'src/mappers/categories/categories.mapper';
import {
  CategoryResponseDto,
  CreateCategoryDto,
  UpdateCategoryDto,
} from 'src/models/categories.dto';
import { CategoriesRepository } from 'src/repositories/categories/categories.repository';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categoriesRepository: CategoriesRepository,
    @Optional()
    private readonly categoriesMapper: CategoriesMapper = new CategoriesMapper(),
  ) {}

  async getAll(userId: string): Promise<CategoryResponseDto[]> {
    const rows = await this.categoriesRepository.getAll(userId);
    return this.categoriesMapper.toListResponse(rows);
  }

  async create(
    body: CreateCategoryDto | Record<string, unknown>,
    userId: string,
  ): Promise<CategoryResponseDto> {
    const payload = this.categoriesMapper.toCreatePersistence(body);
    const created = await this.categoriesRepository.create(payload, userId);
    return this.categoriesMapper.toResponse(created);
  }

  async update(
    id: string,
    body: UpdateCategoryDto | Record<string, unknown>,
    userId: string,
  ): Promise<CategoryResponseDto> {
    const payload = this.categoriesMapper.toUpdatePersistence(body);
    const updated = await this.categoriesRepository.update(id, payload, userId);
    return this.categoriesMapper.toResponse(updated);
  }

  async delete(id: string, userId: string): Promise<Record<string, unknown>> {
    return this.categoriesRepository.delete(id, userId);
  }
}
