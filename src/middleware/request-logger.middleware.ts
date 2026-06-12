import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import * as jwt from 'jsonwebtoken';
import { log } from '../utils/logger';

export interface TracedRequest extends Request {
  requestId?: string;
  correlationId?: string;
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
      const requestBegin = `
================================================= REQUEST BEGIN =================================================
requestId    : ${requestId}
correlationId: ${correlationId}
userId       : ${getUserInfo()}
URI          : ${tracedReq.protocol}://${tracedReq.get('host')}${tracedReq.originalUrl}
Method       : ${tracedReq.method}
Headers      : ${JSON.stringify(tracedReq.headers)}
Request body : ${JSON.stringify(tracedReq.body)}
================================================== REQUEST END ==================================================
`;
      log.info(requestBegin);
    };

    logRequest();

    // Capture Response Send
    const oldSend = res.send;
    res.send = function (this: Response, body?: unknown): Response {
      const duration = Date.now() - startTime;

      let bodyStr = typeof body === 'string' ? body : JSON.stringify(body);
      const MAX_BODY_LENGTH = 1000;
      if (bodyStr && bodyStr.length > MAX_BODY_LENGTH) {
        bodyStr =
          bodyStr.substring(0, MAX_BODY_LENGTH) +
          `... (truncated, total length: ${bodyStr.length})`;
      }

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
Headers      : ${JSON.stringify(res.getHeaders())}
Response body: ${bodyStr}
================================================== RESPONSE END ==================================================
`;
      log.info(responseLog);
      return oldSend.call(this, body) as Response;
    };

    next();
  }
}
