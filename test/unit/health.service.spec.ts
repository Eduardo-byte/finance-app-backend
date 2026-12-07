import { ServiceUnavailableException } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { HealthController } from 'src/controllers/health/health.controller';
import { HealthRepository } from 'src/repositories/health/health.repository';
import {
  DEFAULT_DB_PING_INTERVAL_MS,
  HealthService,
} from 'src/services/health/health.service';

describe('HealthModule (HealthService, HealthRepository, HealthController)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));
    process.env = { ...originalEnv };
    delete process.env.HEALTH_DB_PING_INTERVAL_MS;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('HealthService', () => {
    const createService = () => {
      const mockRepo = {
        pingDatabase: jest.fn<Promise<boolean>, []>(),
      };
      const service = new HealthService(
        mockRepo as unknown as HealthRepository,
      );
      return { service, mockRepo };
    };

    it('invokes pingDatabase on first checkHealth call and returns connected', async () => {
      const { service, mockRepo } = createService();
      mockRepo.pingDatabase.mockResolvedValueOnce(true);

      const result = await service.checkHealth();

      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        status: 'ok',
        database: 'connected',
        dbChecked: true,
        timestamp: '2026-11-30T12:00:00.000Z',
      });
    });

    it('skips pingDatabase on subsequent checkHealth calls within 6 hours and returns cached', async () => {
      const { service, mockRepo } = createService();
      mockRepo.pingDatabase.mockResolvedValueOnce(true);

      await service.checkHealth();
      jest.advanceTimersByTime(14 * 60 * 1000); // 14 minutes later

      const secondResult = await service.checkHealth();

      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(1);
      expect(secondResult).toEqual({
        status: 'ok',
        database: 'cached',
        dbChecked: false,
        timestamp: '2026-11-30T12:14:00.000Z',
      });
    });

    it('invokes pingDatabase again once the 6-hour interval elapses', async () => {
      const { service, mockRepo } = createService();
      mockRepo.pingDatabase.mockResolvedValue(true);

      await service.checkHealth();
      jest.advanceTimersByTime(DEFAULT_DB_PING_INTERVAL_MS);

      const refreshedResult = await service.checkHealth();

      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(2);
      expect(refreshedResult).toEqual({
        status: 'ok',
        database: 'connected',
        dbChecked: true,
        timestamp: '2026-11-30T18:00:00.000Z',
      });
    });

    it('returns HTTP-200 degraded payload when DB ping fails and retries on next call', async () => {
      const { service, mockRepo } = createService();
      mockRepo.pingDatabase
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      const degradedResult = await service.checkHealth();
      expect(degradedResult).toEqual({
        status: 'ok',
        database: 'degraded',
        dbChecked: true,
        timestamp: '2026-11-30T12:00:00.000Z',
      });

      // Next ping shortly after must retry instead of returning cached
      jest.advanceTimersByTime(60 * 1000);
      const recoveredResult = await service.checkHealth();

      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(2);
      expect(recoveredResult).toEqual({
        status: 'ok',
        database: 'connected',
        dbChecked: true,
        timestamp: '2026-11-30T12:01:00.000Z',
      });
    });

    it('always pings DB on checkDatabaseHealth and throws 503 when unreachable', async () => {
      const { service, mockRepo } = createService();
      mockRepo.pingDatabase
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      // Prime the cache via checkHealth
      await service.checkHealth();
      // checkDatabaseHealth must bypass throttle and ping immediately
      const readyResult = await service.checkDatabaseHealth();
      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(2);
      expect(readyResult).toEqual({
        status: 'ok',
        database: 'connected',
        timestamp: '2026-11-30T12:00:00.000Z',
      });

      // Unreachable DB throws ServiceUnavailableException (HTTP 503)
      await expect(service.checkDatabaseHealth()).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(3);
    });

    it('coalesces overlapping concurrent health pings into a single DB call', async () => {
      const { service, mockRepo } = createService();
      let resolvePing: (value: boolean) => void = () => undefined;
      mockRepo.pingDatabase.mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            resolvePing = resolve;
          }),
      );

      const firstCall = service.checkHealth();
      const secondCall = service.checkHealth();

      resolvePing(true);
      const [firstResult, secondResult] = await Promise.all([
        firstCall,
        secondCall,
      ]);

      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(1);
      expect(firstResult.database).toBe('connected');
      expect(secondResult.database).toBe('connected');
    });

    it('respects valid HEALTH_DB_PING_INTERVAL_MS and ignores invalid values', async () => {
      const { service, mockRepo } = createService();
      mockRepo.pingDatabase.mockResolvedValue(true);

      process.env.HEALTH_DB_PING_INTERVAL_MS = '60000';
      await service.checkHealth();
      jest.advanceTimersByTime(60000);
      await service.checkHealth();
      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(2);

      // Invalid env value falls back to 6 hours
      process.env.HEALTH_DB_PING_INTERVAL_MS = 'not-a-number';
      jest.advanceTimersByTime(60000);
      const cachedResult = await service.checkHealth();
      expect(mockRepo.pingDatabase).toHaveBeenCalledTimes(2);
      expect(cachedResult.database).toBe('cached');
    });
  });

  describe('HealthRepository', () => {
    it('executes a minimal head-only query on households and handles errors safely', async () => {
      const limitMock = jest
        .fn()
        .mockResolvedValueOnce({ error: null })
        .mockResolvedValueOnce({ error: { message: 'connection refused' } })
        .mockRejectedValueOnce(new Error('network timeout'));
      const selectMock = jest.fn(() => ({ limit: limitMock }));
      const fromMock = jest.fn(() => ({ select: selectMock }));
      const supabaseMock = { from: fromMock } as unknown as SupabaseClient;

      const repo = new HealthRepository(supabaseMock);

      await expect(repo.pingDatabase()).resolves.toBe(true);
      expect(fromMock).toHaveBeenCalledWith('households');
      expect(selectMock).toHaveBeenCalledWith('id', {
        count: 'exact',
        head: true,
      });
      expect(limitMock).toHaveBeenCalledWith(1);

      await expect(repo.pingDatabase()).resolves.toBe(false);
      await expect(repo.pingDatabase()).resolves.toBe(false);
    });
  });

  describe('HealthController', () => {
    it('delegates GET /health and GET /health/db to HealthService', async () => {
      const mockService = {
        checkHealth: jest.fn().mockResolvedValue({
          status: 'ok',
          database: 'connected',
          dbChecked: true,
          timestamp: '2026-11-30T12:00:00.000Z',
        }),
        checkDatabaseHealth: jest.fn().mockResolvedValue({
          status: 'ok',
          database: 'connected',
          timestamp: '2026-11-30T12:00:00.000Z',
        }),
      };

      const controller = new HealthController(
        mockService as unknown as HealthService,
      );

      await expect(controller.checkHealth()).resolves.toEqual({
        status: 'ok',
        database: 'connected',
        dbChecked: true,
        timestamp: '2026-11-30T12:00:00.000Z',
      });
      await expect(controller.checkDatabaseHealth()).resolves.toEqual({
        status: 'ok',
        database: 'connected',
        timestamp: '2026-11-30T12:00:00.000Z',
      });
    });
  });
});
