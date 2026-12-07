import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HealthMapper } from 'src/mappers/health/health.mapper';
import { DatabaseHealthDto, LivenessHealthDto } from 'src/models/health.dto';
import { HealthRepository } from 'src/repositories/health/health.repository';

export const DEFAULT_DB_PING_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type LivenessHealthResponse = LivenessHealthDto;
export type DatabaseHealthResponse = DatabaseHealthDto;

@Injectable()
export class HealthService {
  private lastDbPingAt: number | null = null;
  private inFlightPing: Promise<boolean> | null = null;

  constructor(
    private readonly healthRepository: HealthRepository,
    @Optional()
    private readonly healthMapper: HealthMapper = new HealthMapper(),
  ) {}

  private getPingIntervalMs(): number {
    const rawInterval = process.env.HEALTH_DB_PING_INTERVAL_MS;
    if (!rawInterval) {
      return DEFAULT_DB_PING_INTERVAL_MS;
    }

    const parsed = Number(rawInterval);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return DEFAULT_DB_PING_INTERVAL_MS;
    }

    return parsed;
  }

  private runPing(): Promise<boolean> {
    if (!this.inFlightPing) {
      this.inFlightPing = this.healthRepository.pingDatabase().finally(() => {
        this.inFlightPing = null;
      });
    }
    return this.inFlightPing;
  }

  async checkHealth(): Promise<LivenessHealthResponse> {
    const now = Date.now();
    const intervalMs = this.getPingIntervalMs();
    const isPingDue =
      this.lastDbPingAt === null || now - this.lastDbPingAt >= intervalMs;

    if (!isPingDue) {
      return this.healthMapper.toLivenessResponse('cached', false, now);
    }

    const isHealthy = await this.runPing();
    const checkedAt = Date.now();

    if (isHealthy) {
      this.lastDbPingAt = checkedAt;
      return this.healthMapper.toLivenessResponse('connected', true, checkedAt);
    }

    return this.healthMapper.toLivenessResponse('degraded', true, checkedAt);
  }

  async checkDatabaseHealth(): Promise<DatabaseHealthResponse> {
    const isHealthy = await this.runPing();
    const checkedAt = Date.now();

    if (!isHealthy) {
      throw new ServiceUnavailableException(
        this.healthMapper.toUnreachableErrorPayload(checkedAt),
      );
    }

    this.lastDbPingAt = checkedAt;
    return this.healthMapper.toDatabaseResponse(checkedAt);
  }
}
