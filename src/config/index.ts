// src/config/index.ts
import * as dotenv from 'dotenv';
dotenv.config();

function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

function parseBigIntList(value: string | undefined, key: string): bigint[] {
  if (!value?.trim()) return [];

  return value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .map((id) => {
      if (!/^\d+$/.test(id)) {
        throw new Error(`Invalid ${key} value: ${id}`);
      }
      return BigInt(id);
    });
}

function parsePositiveInt(value: string | undefined, fallback: number, key: string): number {
  const raw = value ?? String(fallback);
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${key} value: ${raw}`);
  }
  return parsed;
}

export const config = {
  bot: {
    token: required('BOT_TOKEN'),
    username: required('BOT_USERNAME').replace('@', ''), // @ belgisini olib tashlaymiz
    adminIds: parseBigIntList(process.env.ADMIN_IDS, 'ADMIN_IDS'),
    webhookUrl: process.env.WEBHOOK_URL || '',
    webhookPort: parsePositiveInt(process.env.WEBHOOK_PORT, 3000, 'WEBHOOK_PORT'),
  },
  channel: {
    movieStorageId: process.env.MOVIE_STORAGE_CHANNEL_ID || required('STORAGE_CHANNEL_ID'),
    serialStorageId: process.env.SERIAL_STORAGE_CHANNEL_ID || process.env.STORAGE_CHANNEL_ID || '',
    mainId: process.env.MAIN_CHANNEL_ID || '',
    storageId: process.env.MOVIE_STORAGE_CHANNEL_ID || required('STORAGE_CHANNEL_ID'),
  },
  database: {
    url: required('DATABASE_URL'),
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    password: process.env.REDIS_PASSWORD || undefined,
  },
  cache: {
    ttlTrending: parsePositiveInt(process.env.CACHE_TTL_TRENDING, 300, 'CACHE_TTL_TRENDING'),
    ttlMovie: parsePositiveInt(process.env.CACHE_TTL_MOVIE, 3600, 'CACHE_TTL_MOVIE'),
    ttlUser: parsePositiveInt(process.env.CACHE_TTL_USER, 1800, 'CACHE_TTL_USER'),
    ttlGenre: parsePositiveInt(process.env.CACHE_TTL_GENRE, 86400, 'CACHE_TTL_GENRE'),
  },
  pagination: {
    pageSize: parsePositiveInt(process.env.PAGE_SIZE, 10, 'PAGE_SIZE'),
    shortsBatchSize: parsePositiveInt(process.env.SHORTS_BATCH_SIZE, 5, 'SHORTS_BATCH_SIZE'),
  },
  telegram: {
    apiDelayMs: parsePositiveInt(process.env.TELEGRAM_API_DELAY_MS, 50, 'TELEGRAM_API_DELAY_MS'),
    broadcastDelayMs: parsePositiveInt(process.env.BROADCAST_DELAY_MS, 100, 'BROADCAST_DELAY_MS'),
  },
  nodeEnv: process.env.NODE_ENV || 'development',
  logLevel: process.env.LOG_LEVEL || 'info',
} as const;
