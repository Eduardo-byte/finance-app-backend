import type { NextFunction, Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';
import {
  REDACTED_VALUE,
  RequestLoggerMiddleware,
  redactHeaders,
  redactPayload,
  sanitizeBodyForLog,
} from 'src/middleware/request-logger.middleware';
import { log } from 'src/utils/common/logger';

jest.mock('src/utils/common/logger', () => ({
  log: {
    info: jest.fn(),
    warn: jest.fn(),
    warning: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

describe('RequestLoggerMiddleware & Secret Redaction', () => {
  const mockedLogInfo = log.info as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('redactHeaders', () => {
    it('masks sensitive headers case-insensitively without mutating the input', () => {
      const headers = {
        Authorization: 'Bearer super.secret.jwt',
        cookie: 'sb-access-token=xyz',
        'Set-Cookie': 'session=abc; HttpOnly',
        'X-API-Key': 'sk-live-12345',
        'content-type': 'application/json',
        host: 'localhost:3000',
      };

      const redacted = redactHeaders(headers);

      expect(redacted).toEqual({
        Authorization: REDACTED_VALUE,
        cookie: REDACTED_VALUE,
        'Set-Cookie': REDACTED_VALUE,
        'X-API-Key': REDACTED_VALUE,
        'content-type': 'application/json',
        host: 'localhost:3000',
      });
      // Original headers remain untouched
      expect(headers.Authorization).toBe('Bearer super.secret.jwt');
      expect(headers.cookie).toBe('sb-access-token=xyz');
    });
  });

  describe('redactPayload', () => {
    it('recursively masks passwords, tokens, and secrets while keeping safe fields', () => {
      const payload = {
        email: 'eduardo@example.com',
        password: 'MySuperSecretPassword123!',
        newPassword: 'AnotherPassword456!',
        session: {
          access_token: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
          refresh_token: 'rt_secret_refresh_token',
          expires_in: 3600,
        },
        nestedList: [
          { apiKey: 'api-key-value', amount: 42.5, total_tokens: 150 },
        ],
      };

      const redacted = redactPayload(payload) as Record<string, unknown>;

      expect(redacted).toEqual({
        email: 'eduardo@example.com',
        password: REDACTED_VALUE,
        newPassword: REDACTED_VALUE,
        session: {
          access_token: REDACTED_VALUE,
          refresh_token: REDACTED_VALUE,
          expires_in: 3600,
        },
        nestedList: [
          { apiKey: REDACTED_VALUE, amount: 42.5, total_tokens: 150 },
        ],
      });
      // Original payload remains untouched
      expect(payload.password).toBe('MySuperSecretPassword123!');
      expect(payload.session.access_token).toBe(
        'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      );
    });

    it('handles circular object references without throwing', () => {
      const circular: Record<string, unknown> = {
        email: 'monica@example.com',
        password: 'hidden',
      };
      circular.self = circular;

      const redacted = redactPayload(circular) as Record<string, unknown>;

      expect(redacted.email).toBe('monica@example.com');
      expect(redacted.password).toBe(REDACTED_VALUE);
      expect(redacted.self).toBe('[Circular]');
    });

    it('scrubs inline Bearer JWT strings without altering plain sentences', () => {
      expect(
        redactPayload('Auth failed for Bearer eyJhbGci.eyJzdWIi.signature123'),
      ).toBe(`Auth failed for Bearer ${REDACTED_VALUE}`);
      expect(redactPayload('Bearer of good news')).toBe('Bearer of good news');
    });
  });

  describe('sanitizeBodyForLog', () => {
    it('redacts sensitive fields inside JSON strings and preserves plain text', () => {
      const jsonString = JSON.stringify({
        user: { email: 'eduardo@example.com' },
        session: {
          access_token: 'jwt-access-123',
          refresh_token: 'jwt-refresh-456',
        },
      });

      const sanitized = sanitizeBodyForLog(jsonString);

      expect(sanitized).toContain('eduardo@example.com');
      expect(sanitized).toContain(REDACTED_VALUE);
      expect(sanitized).not.toContain('jwt-access-123');
      expect(sanitized).not.toContain('jwt-refresh-456');
      expect(sanitizeBodyForLog('Hello World!')).toBe('Hello World!');
    });

    it('truncates long bodies after redaction so secrets are never exposed', () => {
      const longJson = JSON.stringify({
        password: 'top-secret-password',
        notes: 'a'.repeat(1200),
      });

      const sanitized = sanitizeBodyForLog(longJson, 100);

      expect(sanitized).not.toContain('top-secret-password');
      expect(sanitized).toContain(REDACTED_VALUE);
      expect(sanitized).toContain('... (truncated, total length:');
    });
  });

  describe('RequestLoggerMiddleware.use', () => {
    it('masks request/response secrets in logs while preserving live payloads and userId', () => {
      const middleware = new RequestLoggerMiddleware();
      const fakeJwt = jwt.sign(
        { email: 'eduardo@example.com', sub: 'user-uuid-1' },
        'test-only-signing-key',
      );

      const reqHeaders = {
        authorization: `Bearer ${fakeJwt}`,
        cookie: 'session_cookie=secret-cookie-value',
        'content-type': 'application/json',
      };
      const reqBody = {
        email: 'eduardo@example.com',
        password: 'PlainTextPassword99!',
      };

      const req = {
        headers: reqHeaders,
        body: reqBody,
        protocol: 'https',
        originalUrl: '/auth/login',
        method: 'POST',
        get: jest.fn(() => 'localhost:3000'),
      } as unknown as Request;

      const sentPayloads: unknown[] = [];
      const originalSend = jest.fn(function (
        this: Response,
        payload?: unknown,
      ): Response {
        sentPayloads.push(payload);
        return this;
      });

      const res = {
        statusCode: 200,
        statusMessage: 'OK',
        send: originalSend,
        getHeaders: jest.fn(() => ({
          'content-type': 'application/json',
          'set-cookie': 'refresh=raw-cookie-secret',
        })),
      } as unknown as Response;

      const next: NextFunction = jest.fn();

      middleware.use(req, res, next);

      const responsePayload = JSON.stringify({
        user: { email: 'eduardo@example.com' },
        session: {
          access_token: 'live-access-token-secret',
          refresh_token: 'live-refresh-token-secret',
        },
      });
      res.send(responsePayload);

      expect(next).toHaveBeenCalledTimes(1);
      expect(mockedLogInfo).toHaveBeenCalledTimes(2);

      const requestLog = mockedLogInfo.mock.calls[0][0] as string;
      const responseLog = mockedLogInfo.mock.calls[1][0] as string;

      // Request log contains email/userId and redacts Authorization, cookie, and password
      expect(requestLog).toContain('userId       : eduardo@example.com');
      expect(requestLog).toContain(`"authorization":"${REDACTED_VALUE}"`);
      expect(requestLog).toContain(`"cookie":"${REDACTED_VALUE}"`);
      expect(requestLog).toContain(`"password":"${REDACTED_VALUE}"`);
      expect(requestLog).not.toContain(fakeJwt);
      expect(requestLog).not.toContain('secret-cookie-value');
      expect(requestLog).not.toContain('PlainTextPassword99!');

      // Response log redacts set-cookie, access_token, and refresh_token
      expect(responseLog).toContain(`"set-cookie":"${REDACTED_VALUE}"`);
      expect(responseLog).toContain(`"access_token":"${REDACTED_VALUE}"`);
      expect(responseLog).toContain(`"refresh_token":"${REDACTED_VALUE}"`);
      expect(responseLog).not.toContain('raw-cookie-secret');
      expect(responseLog).not.toContain('live-access-token-secret');
      expect(responseLog).not.toContain('live-refresh-token-secret');

      // Live request/response values remain completely unmodified for controllers & clients
      expect(req.headers.authorization).toBe(`Bearer ${fakeJwt}`);
      expect((req.body as { password: string }).password).toBe(
        'PlainTextPassword99!',
      );
      expect(sentPayloads[0]).toBe(responsePayload);
    });
  });
});
