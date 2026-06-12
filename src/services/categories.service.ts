import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';

@Injectable()
export class CategoriesService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getAll(userId: string) {
    const { data, error } = await this.getClient()
      .from('categories')
      .select('*')
      .eq('user_id', userId);

    if (error) throw error;
    return data;
  }

  async create(body: any, userId: string) {
    const { data, error } = await this.getClient()
      .from('categories')
      .insert({ ...body, user_id: userId })
      .select()
      .single();

    if (error) throw error;
    return data;
  }
}
