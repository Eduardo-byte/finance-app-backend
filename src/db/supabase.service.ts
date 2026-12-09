import { Injectable, Scope, Inject } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Request } from 'express';

export function assertSafeRlsSupabaseConfig(key: string, token: string): void {
  const trimmedKey = (key ?? '').trim();
  if (!trimmedKey || trimmedKey.startsWith('sb_secret_')) {
    throw new Error(
      'Request-scoped Supabase client refused a secret key to prevent RLS bypass.',
    );
  }

  // Decode JWT payload (if JWT-formatted) and block any service_role token
  const checkJwtForServiceRole = (candidate: string, label: string) => {
    const parts = candidate.split('.');
    if (parts.length !== 3) return;
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8'),
      ) as { role?: string };
      if (payload?.role === 'service_role') {
        throw new Error(
          `Request-scoped Supabase client refused a service_role ${label} to prevent RLS bypass.`,
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('service_role')) {
        throw err;
      }
    }
  };

  checkJwtForServiceRole(trimmedKey, 'API key');
  checkJwtForServiceRole(token.trim(), 'bearer token');
}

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

    const token = authHeader.replace(/^Bearer\s+/i, '');
    const url = process.env.SUPABASE_URL;
    const key =
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_KEY;

    if (!url || !key) {
      throw new Error('Supabase environment variables are missing');
    }

    assertSafeRlsSupabaseConfig(key, token);

    // Create request-scoped client so RLS is automatically enforced for this user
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
