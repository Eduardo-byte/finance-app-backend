import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { SupabaseClient } from '@supabase/supabase-js';
import { AllExceptionsFilter } from 'src/common/all-exceptions.filter';
import {
  assertSafeRlsSupabaseConfig,
  SupabaseService,
} from 'src/db/supabase.service';
import { AuthService } from 'src/services/auth/auth.service';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

describe('Production Security Hardening', () => {
  const originalAllowPublicSignup = process.env.ALLOW_PUBLIC_SIGNUP;

  afterEach(() => {
    if (originalAllowPublicSignup === undefined) {
      delete process.env.ALLOW_PUBLIC_SIGNUP;
    } else {
      process.env.ALLOW_PUBLIC_SIGNUP = originalAllowPublicSignup;
    }
    jest.restoreAllMocks();
  });

  describe('AllExceptionsFilter', () => {
    function buildMockHost() {
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      const host = {
        switchToHttp: () => ({
          getResponse: () => ({ status }),
        }),
      } as unknown as ArgumentsHost;
      return { host, status, json };
    }

    it('preserves structured HttpException responses cleanly', () => {
      const filter = new AllExceptionsFilter();
      const { host, status, json } = buildMockHost();

      filter.catch(new BadRequestException('Invalid amount'), host);

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
          message: 'Invalid amount',
        }),
      );
    });

    it('sanitizes unexpected non-Http errors so internal SQL/stack messages never leak', () => {
      const errorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      const filter = new AllExceptionsFilter();
      const { host, status, json } = buildMockHost();

      filter.catch(
        new Error('relation "public.secret_table" does not exist'),
        host,
      );

      expect(status).toHaveBeenCalledWith(500);
      expect(json).toHaveBeenCalledWith({
        statusCode: 500,
        message: 'An unexpected error occurred. Please try again.',
      });
      errorSpy.mockRestore();
    });
  });

  describe('ALLOW_PUBLIC_SIGNUP guard', () => {
    it('blocks signUp with 403 Forbidden when ALLOW_PUBLIC_SIGNUP=false without calling Supabase', async () => {
      process.env.ALLOW_PUBLIC_SIGNUP = 'false';
      const mockClient = {
        auth: { signUp: jest.fn() },
      };
      const authService = new AuthService(
        mockClient as unknown as SupabaseClient,
        {} as unknown as SupabaseService,
      );

      await expect(
        authService.signUp('newuser@example.com', 'StrongPass123!'),
      ).rejects.toThrow(ForbiddenException);
      expect(mockClient.auth.signUp).not.toHaveBeenCalled();
    });
  });

  describe('Fail-closed RLS key guard in SupabaseService', () => {
    it('rejects sb_secret_ API keys and service_role JWTs', () => {
      const userJwt = makeFakeJwt({ role: 'authenticated', sub: 'user-1' });
      const serviceRoleJwt = makeFakeJwt({ role: 'service_role' });

      expect(() =>
        assertSafeRlsSupabaseConfig('sb_secret_live_123456', userJwt),
      ).toThrow(/secret key/i);

      expect(() =>
        assertSafeRlsSupabaseConfig(serviceRoleJwt, userJwt),
      ).toThrow(/service_role/i);

      expect(() =>
        assertSafeRlsSupabaseConfig('sb_publishable_safe_key', serviceRoleJwt),
      ).toThrow(/service_role/i);

      expect(() =>
        assertSafeRlsSupabaseConfig('sb_publishable_safe_key', userJwt),
      ).not.toThrow();
    });
  });

  describe('Legacy /db/query removal & package pinning', () => {
    it('confirms legacy DatabaseController is deleted and @supabase/supabase-js is pinned', () => {
      const root = path.resolve(__dirname, '../..');
      expect(
        fs.existsSync(
          path.join(root, 'src/controllers/database/database.controller.ts'),
        ),
      ).toBe(false);

      const pkg = JSON.parse(
        fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
      ) as { dependencies: Record<string, string> };
      expect(pkg.dependencies['@supabase/supabase-js']).not.toBe('latest');
      expect(pkg.dependencies.helmet).toBeDefined();
      expect(pkg.dependencies['@nestjs/throttler']).toBeDefined();
    });
  });
});
