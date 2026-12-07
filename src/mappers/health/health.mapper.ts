import { Injectable } from '@nestjs/common';
import {
  DatabaseHealthDto,
  LivenessHealthDto,
  UnreachableHealthErrorDto,
} from 'src/models/health.dto';

@Injectable()
export class HealthMapper {
  toLivenessResponse(
    database: 'connected' | 'cached' | 'degraded',
    dbChecked: boolean,
    timestampMs: number,
  ): LivenessHealthDto {
    return {
      status: 'ok',
      database,
      dbChecked,
      timestamp: new Date(timestampMs).toISOString(),
    };
  }

  toDatabaseResponse(timestampMs: number): DatabaseHealthDto {
    return {
      status: 'ok',
      database: 'connected',
      timestamp: new Date(timestampMs).toISOString(),
    };
  }

  toUnreachableErrorPayload(timestampMs: number): UnreachableHealthErrorDto {
    return {
      status: 'error',
      database: 'unreachable',
      timestamp: new Date(timestampMs).toISOString(),
    };
  }
}
