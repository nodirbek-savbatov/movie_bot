// src/services/cache.service.ts
import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';

class CacheService {
  private client: Redis;

  constructor() {
    this.client = new Redis({
      host: new URL(config.redis.url).hostname,
      port: parseInt(new URL(config.redis.url).port || '6379'),
      password: config.redis.password,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 50, 2000),
    });

    this.client.on('error', (err) => logger.error('Redis error:', err));
    this.client.on('connect', () => logger.info('Redis connected'));
  }

  async connect() {
    await this.client.connect();
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const val = await this.client.get(key);
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  }

async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  try {
    const serialized = JSON.stringify(value, (_, v) =>
      typeof v === 'bigint' ? v.toString() : v
    );
    if (ttlSeconds) {
      await this.client.setex(key, ttlSeconds, serialized);
    } else {
      await this.client.set(key, serialized);
    }
  } catch (err) {
    logger.error('Cache set error:', err);
  }
}
  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async delPattern(pattern: string): Promise<void> {
    const keys = await this.client.keys(pattern);
    if (keys.length > 0) {
      await this.client.del(...keys);
    }
  }

  async incr(key: string, ttl?: number): Promise<number> {
    const val = await this.client.incr(key);
    if (ttl && val === 1) {
      await this.client.expire(key, ttl);
    }
    return val;
  }

  async hset(key: string, field: string, value: unknown): Promise<void> {
    await this.client.hset(key, field, JSON.stringify(value));
  }

  async hget<T>(key: string, field: string): Promise<T | null> {
    const val = await this.client.hget(key, field);
    return val ? JSON.parse(val) : null;
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.client.zadd(key, score, member);
  }

  async zrange(key: string, start: number, stop: number, withScores = false): Promise<string[]> {
    if (withScores) {
      return this.client.zrevrange(key, start, stop, 'WITHSCORES');
    }
    return this.client.zrevrange(key, start, stop);
  }

  async zincrby(key: string, increment: number, member: string): Promise<void> {
    await this.client.zincrby(key, increment, member);
  }

  // Rate limiting
  async checkRateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
    const count = await this.incr(`ratelimit:${key}`, windowSec);
    return count <= limit;
  }

  // Session management
  async getSession(userId: bigint): Promise<Record<string, unknown> | null> {
    return this.get(`session:${userId}`);
  }

  async setSession(userId: bigint, data: Record<string, unknown>): Promise<void> {
    await this.set(`session:${userId}`, data, 86400); // 24h TTL
  }

  async getClient(): Promise<Redis> {
    return this.client;
  }
}

export const cache = new CacheService();
