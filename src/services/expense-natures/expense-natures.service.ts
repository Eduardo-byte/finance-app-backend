import { Injectable, Optional } from '@nestjs/common';
import { ExpenseNaturesMapper } from 'src/mappers/expense-natures/expense-natures.mapper';
import {
  CreateExpenseNatureDto,
  ExpenseNatureResponseDto,
  UpdateExpenseNatureDto,
} from 'src/models/expense-natures.dto';
import { ExpenseNaturesRepository } from 'src/repositories/expense-natures/expense-natures.repository';

@Injectable()
export class ExpenseNaturesService {
  constructor(
    private readonly expenseNaturesRepository: ExpenseNaturesRepository,
    @Optional()
    private readonly expenseNaturesMapper: ExpenseNaturesMapper = new ExpenseNaturesMapper(),
  ) {}

  async getAll(): Promise<ExpenseNatureResponseDto[]> {
    const rows = await this.expenseNaturesRepository.getAll();
    return this.expenseNaturesMapper.toListResponse(rows);
  }

  async create(
    body: CreateExpenseNatureDto | Record<string, unknown>,
    userId: string,
  ): Promise<ExpenseNatureResponseDto> {
    const payload = this.expenseNaturesMapper.toCreatePersistence(body);
    const created = await this.expenseNaturesRepository.create(payload, userId);
    return this.expenseNaturesMapper.toResponse(created);
  }

  async update(
    id: string,
    body: UpdateExpenseNatureDto | Record<string, unknown>,
    userId: string,
  ): Promise<ExpenseNatureResponseDto> {
    const payload = this.expenseNaturesMapper.toUpdatePersistence(body);
    const updated = await this.expenseNaturesRepository.update(
      id,
      payload,
      userId,
    );
    return this.expenseNaturesMapper.toResponse(updated);
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    return this.expenseNaturesRepository.delete(id, userId);
  }
}
