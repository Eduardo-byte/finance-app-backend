import { Injectable } from '@nestjs/common';
import { DatabaseQueryDto } from 'src/models/database.dto';

export interface NormalizedDatabaseQuery {
  table: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  filters?: Record<string, unknown>;
  data?: unknown;
  select: string;
  order?: {
    column: string;
    ascending?: boolean;
  };
  limit?: number;
}

@Injectable()
export class DatabaseMapper {
  toNormalizedQuery(dto: DatabaseQueryDto): NormalizedDatabaseQuery {
    return {
      table: dto.table.trim(),
      method: dto.method,
      filters: dto.filters ?? undefined,
      data: dto.data,
      select: dto.select || '*',
      order: dto.order?.column
        ? {
            column: dto.order.column,
            ascending: dto.order.ascending,
          }
        : undefined,
      limit: dto.limit && dto.limit > 0 ? dto.limit : undefined,
    };
  }

  toResponse(data: unknown[] | null): unknown[] | null {
    return data;
  }
}
