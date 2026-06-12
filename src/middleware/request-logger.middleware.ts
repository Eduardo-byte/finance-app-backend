import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import * as jwt from 'jsonwebtoken';
import { log } from '../utils/logger';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const requestId = uuidv4();
    const correlationId =
      (req.headers['x-correlation-id'] as string) || uuidv4();
    const startTime = Date.now();

    // Attach tracing to Request
    (req as any).requestId = requestId;
    (req as any).correlationId = correlationId;

    // Helper to extract JWT payload context if authenticated
    const getUserInfo = () => {
      if (
        req.headers.authorization &&
        req.headers.authorization.startsWith('Bearer ')
      ) {
        try {
          const token = req.headers.authorization.substring(7);
          const payload = jwt.decode(token) as any;
          return payload?.email || payload?.sub || 'authenticated-user';
        } catch (err) {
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
URI          : ${req.protocol}://${req.get('host')}${req.originalUrl}
Method       : ${req.method}
Headers      : ${JSON.stringify(req.headers)}
Request body : ${JSON.stringify(req.body)}
================================================== REQUEST END ==================================================
`;
      log.info(requestBegin);
    };

    logRequest();

    // Capture Response Send
    const oldSend = res.send;
    res.send = function (data) {
      const duration = Date.now() - startTime;

      let bodyStr = typeof data === 'string' ? data : JSON.stringify(data);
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
URI          : ${req.protocol}://${req.get('host')}${req.originalUrl}
Method       : ${req.method}
Status code  : ${res.statusCode}
Status text  : ${res.statusMessage || (res.statusCode === 200 ? 'OK' : '')}
Duration     : ${duration}ms
Headers      : ${JSON.stringify(res.getHeaders())}
Response body: ${bodyStr}
================================================== RESPONSE END ==================================================
`;
      log.info(responseLog);
      return oldSend.apply(res, arguments as any);
    };

    next();
  }
}
