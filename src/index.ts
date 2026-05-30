// src/index.ts
import { config } from './config';
import { db } from './services/database.service';
import { cache } from './services/cache.service';
import { createBot } from './bot/bot';
import { genreService } from './services/genre.service';
import { startCronJobs } from './workers/cron.worker';
import { checkHealth } from './utils/health';
import { logger } from './utils/logger';
import * as fs from 'fs';

// Ensure logs dir exists
if (!fs.existsSync('logs')) fs.mkdirSync('logs');

async function bootstrap() {
  logger.info('🚀 Starting Telegram Movie Bot...');

  // ─── Connect services ────────────────────────────────────────────────────
  await db.connect();
  await cache.connect();

  // ─── Health check ─────────────────────────────────────────────────────────
  const health = await checkHealth();
  logger.info(`🏥 Health: DB=${health.database ? 'OK' : 'FAIL'} Redis=${health.redis ? 'OK' : 'FAIL'}`);

  if (!health.database) {
    logger.error('❌ Database is not available. Exiting.');
    process.exit(1);
  }

  // ─── Seed genres ──────────────────────────────────────────────────────────
  await genreService.seedDefaultGenres();
  logger.info('✅ Genres ready');

  // ─── Start bot ────────────────────────────────────────────────────────────
  const bot = createBot();

  // ─── Start cron jobs ──────────────────────────────────────────────────────
  startCronJobs();

  // ─── Launch ──────────────────────────────────────────────────────────────
  if (config.bot.webhookUrl) {
    await bot.launch({
      webhook: {
        domain: config.bot.webhookUrl,
        port: config.bot.webhookPort,
      },
    });
    logger.info(`✅ Bot started via webhook on port ${config.bot.webhookPort}`);
  } else {
    await bot.launch({
      allowedUpdates: ['message', 'callback_query', 'inline_query', 'chat_member'],
    });
    logger.info('✅ Bot started via long polling');
  }

  logger.info(`🤖 Bot: @${config.bot.username}`);
  logger.info(`👑 Admins: ${config.bot.adminIds.join(', ')}`);

  // ─── Graceful shutdown ────────────────────────────────────────────────────
  process.once('SIGINT', async () => {
    logger.info('SIGINT received, shutting down...');
    bot.stop('SIGINT');
    await db.disconnect();
    process.exit(0);
  });

  process.once('SIGTERM', async () => {
    logger.info('SIGTERM received, shutting down...');
    bot.stop('SIGTERM');
    await db.disconnect();
    process.exit(0);
  });
}

bootstrap().catch((err) => {
  logger.error('Fatal bootstrap error:', err);
  process.exit(1);
});
