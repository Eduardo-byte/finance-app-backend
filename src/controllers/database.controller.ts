import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { SupabaseService } from 'src/db/supabase.service';

@UseGuards(AuthGuard)
@Controller('db/query')
export class DatabaseController {
  constructor(private readonly supabaseService: SupabaseService) { }

  @Post()
  async handleQuery(@Body() body: any) {
    const { table, method, filters, data, select, order, limit } = body;
    const client = this.supabaseService.getClient();

    let query: any = client.from(table);

    if (method === 'GET') {
      query = query.select(select || '*');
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
          query = query.or(val as string);
        } else if (key.endsWith('_in')) {
          const col = key.replace('_in', '');
          query = query.in(col, val as any[]);
        } else if (key.endsWith('_ilike')) {
          const col = key.replace('_ilike', '');
          query = query.ilike(col, val as string);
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

    const { data: result, error } = await query;
    if (error) throw error;

    return result;
  }
}
