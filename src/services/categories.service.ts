import { Injectable } from '@nestjs/common';
import { CategoriesRepository } from 'src/repositories/categories.repository';

@Injectable()
export class CategoriesService {
  constructor(private readonly categoriesRepository: CategoriesRepository) {}

  async getAll(userId: string): Promise<Record<string, unknown>[]> {
    return this.categoriesRepository.getAll(userId);
  }

  async create(
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.categoriesRepository.create(body, userId);
  }

  async update(
    id: string,
    body: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.categoriesRepository.update(id, body, userId);
  }

  async delete(id: string, userId: string): Promise<Record<string, unknown>> {
    return this.categoriesRepository.delete(id, userId);
  }
}
