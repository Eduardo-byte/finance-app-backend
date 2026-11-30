import type { Request } from 'express';
import { createClient } from '@supabase/supabase-js';
import { AuthGuard } from 'src/auth/auth.guard';
import { createSupabaseClient } from 'src/db/supabase.connection';
import { SupabaseService } from 'src/db/supabase.service';

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: {
      getUser: jest.fn(),
    },
  })),
}));

describe('Supabase Environment Key Resolution', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_KEY;
    delete process.env.SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('createSupabaseClient', () => {
    it('prefers SUPABASE_SECRET_KEY over legacy SUPABASE_KEY with stateless auth options', () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_SECRET_KEY = 'dummy-secret-key';
      process.env.SUPABASE_KEY = 'dummy-legacy-key';

      createSupabaseClient();

      expect(createClient).toHaveBeenCalledWith(
        'https://example.supabase.co',
        'dummy-secret-key',
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        },
      );
    });

    it('falls back to legacy SUPABASE_KEY when SUPABASE_SECRET_KEY is unset', () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_KEY = 'dummy-legacy-key';

      createSupabaseClient();

      expect(createClient).toHaveBeenCalledWith(
        'https://example.supabase.co',
        'dummy-legacy-key',
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        },
      );
    });

    it('throws when SUPABASE_URL or key variables are missing', () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';

      expect(() => createSupabaseClient()).toThrow(
        'Missing Supabase env variables',
      );
    });
  });

  describe('SupabaseService', () => {
    const mockRequest = {
      headers: { authorization: 'Bearer user-jwt-token' },
    } as Request;

    it('uses SUPABASE_PUBLISHABLE_KEY with user Bearer header for RLS enforcement', () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_PUBLISHABLE_KEY = 'dummy-publishable-key';
      process.env.SUPABASE_KEY = 'dummy-legacy-key';

      const service = new SupabaseService(mockRequest);
      service.getClient();

      expect(createClient).toHaveBeenCalledWith(
        'https://example.supabase.co',
        'dummy-publishable-key',
        {
          global: {
            headers: {
              Authorization: 'Bearer user-jwt-token',
            },
          },
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        },
      );
    });

    it('falls back to SUPABASE_KEY when SUPABASE_PUBLISHABLE_KEY is unset', () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_KEY = 'dummy-legacy-key';

      const service = new SupabaseService(mockRequest);
      service.getClient();

      expect(createClient).toHaveBeenCalledWith(
        'https://example.supabase.co',
        'dummy-legacy-key',
        expect.objectContaining({
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      );
    });
  });

  describe('AuthGuard', () => {
    it('prefers SUPABASE_PUBLISHABLE_KEY with stateless auth options', () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_PUBLISHABLE_KEY = 'dummy-publishable-key';
      process.env.SUPABASE_SECRET_KEY = 'dummy-secret-key';

      new AuthGuard();

      expect(createClient).toHaveBeenCalledWith(
        'https://example.supabase.co',
        'dummy-publishable-key',
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        },
      );
    });

    it('falls back to SUPABASE_SECRET_KEY or SUPABASE_KEY when publishable key is absent', () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_SECRET_KEY = 'dummy-secret-key';

      new AuthGuard();

      expect(createClient).toHaveBeenCalledWith(
        'https://example.supabase.co',
        'dummy-secret-key',
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        },
      );
    });
  });
});
