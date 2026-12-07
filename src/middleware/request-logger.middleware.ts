import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import * as jwt from 'jsonwebtoken';
import { log } from '../utils/common/logger';

export interface TracedRequest extends Request {
  requestId?: string;
  correlationId?: string;
}

export const REDACTED_VALUE = '[REDACTED]';

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'apikey',
]);

const SENSITIVE_KEY_SUBSTRINGS = [
  'password',
  'passwd',
  'secret',
  'apikey',
  'api_key',
  'private_key',
  'privatekey',
  'authorization',
  'cookie',
  'file_content_base64',
  'csv_text',
  'raw_statement',
  'raw_content',
  'statement_text',
];

const SENSITIVE_TOKEN_KEYS = new Set([
  'token',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'authtoken',
  'providertoken',
  'providerrefreshtoken',
  'bearertoken',
  'sessiontoken',
  'csrftoken',
  'jwt',
]);

const INLINE_BEARER_JWT_REGEX =
  /Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi;

function isSensitiveBodyKey(key: string): boolean {
  const lowerKey = key.toLowerCase();
  if (SENSITIVE_KEY_SUBSTRINGS.some((part) => lowerKey.includes(part))) {
    return true;
  }
  const normalizedKey = lowerKey.replace(/[-_]/g, '');
  return SENSITIVE_TOKEN_KEYS.has(normalizedKey);
}

function scrubInlineBearerJwt(text: string): string {
  return text.replace(INLINE_BEARER_JWT_REGEX, `Bearer ${REDACTED_VALUE}`);
}

export function redactHeaders(
  headers: Record<string, unknown> | undefined | null,
): Record<string, unknown> {
  if (!headers || typeof headers !== 'object') {
    return {};
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
      sanitized[key] = REDACTED_VALUE;
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export function redactPayload(
  value: unknown,
  seen = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return scrubInlineBearerJwt(value);
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date) {
    return value;
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactPayload(item, seen));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (isSensitiveBodyKey(key)) {
      sanitized[key] = REDACTED_VALUE;
    } else {
      sanitized[key] = redactPayload(entryValue, seen);
    }
  }
  return sanitized;
}

export function sanitizeBodyForLog(body: unknown, maxLength?: number): string {
  let serialized: string;

  if (body === undefined) {
    serialized = 'undefined';
  } else if (Buffer.isBuffer(body)) {
    serialized = sanitizeBodyForLog(body.toString('utf8'));
  } else if (typeof body === 'string') {
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed !== null && typeof parsed === 'object') {
        serialized = JSON.stringify(redactPayload(parsed));
      } else {
        serialized = scrubInlineBearerJwt(body);
      }
    } catch {
      serialized = scrubInlineBearerJwt(body);
    }
  } else {
    serialized = JSON.stringify(redactPayload(body));
  }

  if (maxLength !== undefined && serialized.length > maxLength) {
    return (
      serialized.substring(0, maxLength) +
      `... (truncated, total length: ${serialized.length})`
    );
  }

  return serialized;
}

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const tracedReq = req as TracedRequest;
    const requestId = uuidv4();
    const correlationId =
      (tracedReq.headers['x-correlation-id'] as string) || uuidv4();
    const startTime = Date.now();

    // Attach tracing to Request
    tracedReq.requestId = requestId;
    tracedReq.correlationId = correlationId;

    // Helper to extract JWT payload context if authenticated
    const getUserInfo = () => {
      if (
        tracedReq.headers.authorization &&
        tracedReq.headers.authorization.startsWith('Bearer ')
      ) {
        try {
          const token = tracedReq.headers.authorization.substring(7);
          const payload = jwt.decode(token) as jwt.JwtPayload | null;
          return (
            (payload?.email as string | undefined) ||
            payload?.sub ||
            'authenticated-user'
          );
        } catch {
          // Ignore decoding error
        }
      }
      return 'anonymous';
    };

    const logRequest = () => {
      const safeHeaders = redactHeaders(tracedReq.headers);
      const safeBody = sanitizeBodyForLog(tracedReq.body);
      const requestBegin = `
================================================= REQUEST BEGIN =================================================
requestId    : ${requestId}
correlationId: ${correlationId}
userId       : ${getUserInfo()}
URI          : ${tracedReq.protocol}://${tracedReq.get('host')}${tracedReq.originalUrl}
Method       : ${tracedReq.method}
Headers      : ${JSON.stringify(safeHeaders)}
Request body : ${safeBody}
================================================== REQUEST END ==================================================
`;
      log.info(requestBegin);
    };

    logRequest();

    // Capture Response Send
    const oldSend = res.send;
    res.send = function (this: Response, body?: unknown): Response {
      const duration = Date.now() - startTime;
      const MAX_BODY_LENGTH = 1000;
      const safeResponseHeaders = redactHeaders(res.getHeaders());
      const bodyStr = sanitizeBodyForLog(body, MAX_BODY_LENGTH);

      const responseLog = `
================================================= RESPONSE BEGIN =================================================
requestId    : ${requestId}
correlationId: ${correlationId}
userId       : ${getUserInfo()}
URI          : ${tracedReq.protocol}://${tracedReq.get('host')}${tracedReq.originalUrl}
Method       : ${tracedReq.method}
Status code  : ${res.statusCode}
Status text  : ${res.statusMessage || (res.statusCode === 200 ? 'OK' : '')}
Duration     : ${duration}ms
Headers      : ${JSON.stringify(safeResponseHeaders)}
Response body: ${bodyStr}
================================================== RESPONSE END ==================================================
`;
      log.info(responseLog);
      return oldSend.call(this, body) as Response;
    };

    next();
  }
}
