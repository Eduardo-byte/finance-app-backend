import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const rawBody = exception.getResponse();
      if (typeof rawBody === 'string') {
        response.status(status).json({
          statusCode: status,
          message: rawBody,
        });
        return;
      }
      response.status(status).json(rawBody);
      return;
    }

    // Log server-side for operator diagnostics without leaking stack traces or SQL details to clients
    console.error(
      '[AllExceptionsFilter] Unhandled exception:',
      exception instanceof Error ? exception.message : 'Unknown error',
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'An unexpected error occurred. Please try again.',
    });
  }
}
