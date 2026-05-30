// src/config/index.ts
import * as dotenv from 'dotenv';
dotenv.config();

function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

export const config = {
  bot: {
    token: required('BOT_TOKEN'),
    username: required('BOT_USERNAME').replace('@', ''), // @ belgisini olib tashlaymiz
    adminIds: (process.env.ADMIN_IDS || '').split(',').map(id => BigInt(id.trim())).filter(Boolean),
    webhookUrl: process.env.WEBHOOK_URL || '',
    webhookPort: parseInt(process.env.WEBHOOK_PORT || '3000'),
  },
  channel: {
    storageId: required('STORAGE_CHANNEL_ID'),
  },
  database: {
    url: required('DATABASE_URL'),
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    password: process.env.REDIS_PASSWORD || undefined,
  },
  cache: {
    ttlTrending: parseInt(process.env.CACHE_TTL_TRENDING || '300'),
    ttlMovie: parseInt(process.env.CACHE_TTL_MOVIE || '3600'),
    ttlUser: parseInt(process.env.CACHE_TTL_USER || '1800'),
    ttlGenre: parseInt(process.env.CACHE_TTL_GENRE || '86400'),
  },
  pagination: {
    pageSize: parseInt(process.env.PAGE_SIZE || '10'),
    shortsBatchSize: parseInt(process.env.SHORTS_BATCH_SIZE || '5'),
  },
  telegram: {
    apiDelayMs: parseInt(process.env.TELEGRAM_API_DELAY_MS || '50'),
    broadcastDelayMs: parseInt(process.env.BROADCAST_DELAY_MS || '100'),
  },
  nodeEnv: process.env.NODE_ENV || 'development',
  logLevel: process.env.LOG_LEVEL || 'info',
} as const;
