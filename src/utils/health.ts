// src/utils/health.ts
import { prisma } from '../services/database.service';
import { cache } from '../services/cache.service';
import { logger } from './logger';

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'down';
  database: boolean;
  redis: boolean;
  uptime: number;
  timestamp: string;
}

export async function checkHealth(): Promise<HealthStatus> {
  let dbOk = false;
  let redisOk = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch (err) {
    logger.error('DB health check failed:', err);
  }

  try {
    const client = await cache.getClient();
    await client.ping();
    redisOk = true;
  } catch (err) {
    logger.error('Redis health check failed:', err);
  }

  const allOk = dbOk && redisOk;
  const anyOk = dbOk || redisOk;

  return {
    status: allOk ? 'ok' : anyOk ? 'degraded' : 'down',
    database: dbOk,
    redis: redisOk,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  };
}

export async function logHealth(): Promise<void> {
  const health = await checkHealth();
  if (health.status === 'ok') {
    logger.info(`Health: OK — DB:✅ Redis:✅ Uptime: ${Math.floor(health.uptime)}s`);
  } else {
    logger.warn(`Health: ${health.status.toUpperCase()} — DB:${health.database ? '✅' : '❌'} Redis:${health.redis ? '✅' : '❌'}`);
  }
}
