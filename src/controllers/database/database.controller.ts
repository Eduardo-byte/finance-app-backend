import { Controller, Post, Body, UseGuards, Optional } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { SupabaseService } from 'src/db/supabase.service';
import { DatabaseMapper } from 'src/mappers/database/database.mapper';
import { DatabaseQueryDto } from 'src/models/database.dto';

interface QueryResult {
  data: unknown[] | null;
  error: any;
}

interface ChainableQuery {
  select(columns?: string): ChainableQuery;
  insert(values: unknown): ChainableQuery;
  update(values: unknown): ChainableQuery;
  delete(): ChainableQuery;
  or(filters: unknown): ChainableQuery;
  in(column: string, values: unknown[]): ChainableQuery;
  ilike(column: string, value: unknown): ChainableQuery;
  gte(column: string, value: unknown): ChainableQuery;
  lt(column: string, value: unknown): ChainableQuery;
  eq(column: string, value: unknown): ChainableQuery;
  order(column: string, options?: { ascending?: boolean }): ChainableQuery;
  limit(count: number): ChainableQuery;
  then(
    onfulfilled?: (value: QueryResult) => any,
    onrejected?: (reason: any) => any,
  ): Promise<QueryResult>;
}

@UseGuards(AuthGuard)
@Controller('db/query')
export class DatabaseController {
  constructor(
    private readonly supabaseService: SupabaseService,
    @Optional()
    private readonly databaseMapper: DatabaseMapper = new DatabaseMapper(),
  ) {
    // Initialized
  }

  @Post()
  async handleQuery(@Body() body: DatabaseQueryDto) {
    const normalized = this.databaseMapper.toNormalizedQuery(body);
    const { table, method, filters, data, select, order, limit } = normalized;
    const client = this.supabaseService.getClient();

    let query = client.from(table) as unknown as ChainableQuery;

    if (method === 'GET') {
      query = query.select(select);
    } else if (method === 'POST') {
      query = query.insert(data).select();
    } else if (method === 'PUT') {
      query = query.update(data).select();
    } else if (method === 'DELETE') {
      query = query.delete().select();
    }

    // Apply filters dynamically
    if (filters) {
      for (const [key, val] of Object.entries(filters)) {
        if (key === '_or') {
          query = query.or(val);
        } else if (key.endsWith('_in')) {
          const col = key.replace('_in', '');
          query = query.in(col, val as unknown[]);
        } else if (key.endsWith('_ilike')) {
          const col = key.replace('_ilike', '');
          query = query.ilike(col, val);
        } else if (key.endsWith('_gte')) {
          const col = key.replace('_gte', '');
          query = query.gte(col, val);
        } else if (key.endsWith('_lt')) {
          const col = key.replace('_lt', '');
          query = query.lt(col, val);
        } else {
          query = query.eq(key, val);
        }
      }
    }

    if (order && order.column) {
      query = query.order(order.column, { ascending: order.ascending });
    }

    if (limit) {
      query = query.limit(limit);
    }

    const response = await query;
    if (response.error) throw response.error;

    return this.databaseMapper.toResponse(response.data);
  }
}
