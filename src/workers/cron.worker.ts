// src/workers/cron.worker.ts
import cron from 'node-cron';
import { analyticsService } from '../services/analytics.service';
import { shortsService } from '../services/shorts.service';
import { logHealth } from '../utils/health';
import { logger } from '../utils/logger';

export function startCronJobs() {
  // Update trending scores every 5 minutes
  cron.schedule('*/5 * * * *', async () => {
    try {
      await analyticsService.updateViewCountsFromRedis();
      await analyticsService.updateTrendingScores();
    } catch (err) {
      logger.error('Trending update cron error:', err);
    }
  });

  // Update shorts rank scores every 15 minutes
  cron.schedule('*/15 * * * *', async () => {
    try {
      await shortsService.updateRankScores();
    } catch (err) {
      logger.error('Shorts rank update cron error:', err);
    }
  });

  // Health check every 10 minutes
  cron.schedule('*/10 * * * *', async () => {
    await logHealth().catch(() => {});
  });

  // Reset daily view counts at midnight
  cron.schedule('0 0 * * *', async () => {
    try {
      await analyticsService.resetDailyViews();
      logger.info('Daily view counts reset');
    } catch (err) {
      logger.error('Daily reset cron error:', err);
    }
  });

  // Reset weekly view counts every Monday at midnight
  cron.schedule('0 0 * * 1', async () => {
    try {
      await analyticsService.resetWeeklyViews();
      logger.info('Weekly view counts reset');
    } catch (err) {
      logger.error('Weekly reset cron error:', err);
    }
  });

  logger.info('Cron jobs started');
}
