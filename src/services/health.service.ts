import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { HealthRepository } from 'src/repositories/health.repository';

export const DEFAULT_DB_PING_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface LivenessHealthResponse {
  status: 'ok';
  database: 'connected' | 'cached' | 'degraded';
  dbChecked: boolean;
  timestamp: string;
}

export interface DatabaseHealthResponse {
  status: 'ok';
  database: 'connected';
  timestamp: string;
}

@Injectable()
export class HealthService {
  private lastDbPingAt: number | null = null;
  private inFlightPing: Promise<boolean> | null = null;

  constructor(private readonly healthRepository: HealthRepository) {}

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
      return {
        status: 'ok',
        database: 'cached',
        dbChecked: false,
        timestamp: new Date(now).toISOString(),
      };
    }

    const isHealthy = await this.runPing();
    const checkedAt = Date.now();

    if (isHealthy) {
      this.lastDbPingAt = checkedAt;
      return {
        status: 'ok',
        database: 'connected',
        dbChecked: true,
        timestamp: new Date(checkedAt).toISOString(),
      };
    }

    return {
      status: 'ok',
      database: 'degraded',
      dbChecked: true,
      timestamp: new Date(checkedAt).toISOString(),
    };
  }

  async checkDatabaseHealth(): Promise<DatabaseHealthResponse> {
    const isHealthy = await this.runPing();
    const checkedAt = Date.now();

    if (!isHealthy) {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'unreachable',
        timestamp: new Date(checkedAt).toISOString(),
      });
    }

    this.lastDbPingAt = checkedAt;
    return {
      status: 'ok',
      database: 'connected',
      timestamp: new Date(checkedAt).toISOString(),
    };
  }
}
