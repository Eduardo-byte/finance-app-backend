import { Injectable, Scope, Inject } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Request } from 'express';

@Injectable({ scope: Scope.REQUEST })
export class SupabaseService {
  private clientInstance: SupabaseClient | null = null;

  constructor(@Inject(REQUEST) private readonly request: Request) {}

  getClient(): SupabaseClient {
    if (this.clientInstance) {
      return this.clientInstance;
    }

    const authHeader = this.request.headers.authorization;
    if (!authHeader) {
      throw new Error('Authorization header is missing from the request');
    }

    const token = authHeader.replace('Bearer ', '');
    const url = process.env.SUPABASE_URL;
    const key =
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_KEY;

    if (!url || !key) {
      throw new Error('Supabase environment variables are missing');
    }

    // Create request-scoped client so RLS is automatically enforced for this user!
    this.clientInstance = createClient(url, key, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    return this.clientInstance;
  }
}
