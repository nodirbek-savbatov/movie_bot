// src/services/analytics.service.ts
import { prisma } from './database.service';
import { cache } from './cache.service';
import { logger } from '../utils/logger';
import { StatsData } from '../types';

class AnalyticsService {
  // Fire-and-forget async tracking
  async track(userId: bigint, movieId: number | null, event: string, metadata?: Record<string, unknown>): Promise<void> {
    prisma.analytics.create({
      data: {
        userId,
        movieId,
        event,
        metadata: metadata ? JSON.parse(JSON.stringify(metadata)) : undefined,
      },
    }).catch((err) => logger.error('Analytics track error:', err));
  }

  async updateTrendingScores(): Promise<void> {
    logger.info('Updating trending scores...');

    const movies = await prisma.movie.findMany({
      where: { isPublished: true, isActive: true },
      select: { id: true, views24h: true, views7d: true, saves: true, shares: true },
    });

    const updates = movies.map(async (movie) => {
      const score = movie.views24h * 3 + movie.views7d * 2 + movie.saves + movie.shares;

      await prisma.movie.update({
        where: { id: movie.id },
        data: { trendScore: score },
      });

      // Update trending cache
      await prisma.trendingCache.upsert({
        where: { movieId: movie.id },
        create: { movieId: movie.id, score, rank: 0 },
        update: { score },
      });
    });

    await Promise.all(updates);

    // Recompute ranks
    const ranked = await prisma.trendingCache.findMany({
      orderBy: { score: 'desc' },
    });

    for (let i = 0; i < ranked.length; i++) {
      await prisma.trendingCache.update({
        where: { id: ranked[i].id },
        data: { rank: i + 1 },
      });
    }

    // Invalidate cache
    await cache.del('trending:list');
    logger.info(`Trending scores updated for ${movies.length} movies`);
  }

  async updateViewCountsFromRedis(): Promise<void> {
    logger.info('Syncing view counts from Redis...');

    const today = new Date().toISOString().split('T')[0];
    const dailyKey = `views:daily:${today}`;

    // Get daily views from Redis sorted set
    const dailyViews = await cache.zrange(dailyKey, 0, -1, true);

    // Parse pairs [movieId, score, movieId, score, ...]
    for (let i = 0; i < dailyViews.length; i += 2) {
      const movieId = parseInt(dailyViews[i]);
      const views = parseInt(dailyViews[i + 1]);
      if (!isNaN(movieId) && !isNaN(views)) {
        await prisma.movie.update({
          where: { id: movieId },
          data: { views24h: views },
        }).catch(() => {});
      }
    }

    // Get 7-day views
    const weeklyViews = await cache.zrange('views:weekly', 0, -1, true);
    for (let i = 0; i < weeklyViews.length; i += 2) {
      const movieId = parseInt(weeklyViews[i]);
      const views = parseInt(weeklyViews[i + 1]);
      if (!isNaN(movieId) && !isNaN(views)) {
        await prisma.movie.update({
          where: { id: movieId },
          data: { views7d: views },
        }).catch(() => {});
      }
    }
  }

  async resetDailyViews(): Promise<void> {
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
    await cache.del(`views:daily:${yesterday}`);
    await prisma.movie.updateMany({ data: { views24h: 0 } });
  }

  async resetWeeklyViews(): Promise<void> {
    await cache.del('views:weekly');
    await prisma.movie.updateMany({ data: { views7d: 0 } });
  }

  async getStats(): Promise<StatsData> {
    const cacheKey = 'stats:overview';
    const cached = await cache.get<StatsData>(cacheKey);
    if (cached) return cached;

    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 86400000);
    const oneWeekAgo = new Date(now.getTime() - 7 * 86400000);

    const [totalMovies, totalUsers, viewsAgg, totalShorts, todayViews, weekViews, topMovies] = await Promise.all([
      prisma.movie.count({ where: { isPublished: true, isActive: true } }),
      prisma.user.count(),
      prisma.movie.aggregate({ _sum: { views: true } }),
      prisma.short.count({ where: { isActive: true } }),
      prisma.analytics.count({
        where: { event: 'view', createdAt: { gte: oneDayAgo } },
      }),
      prisma.analytics.count({
        where: { event: 'view', createdAt: { gte: oneWeekAgo } },
      }),
      prisma.movie.findMany({
        where: { isPublished: true, isActive: true },
        orderBy: { views: 'desc' },
        take: 5,
        include: { genres: { include: { genre: true } } },
      }),
    ]);

    const stats: StatsData = {
      totalMovies,
      totalUsers,
      totalViews: viewsAgg._sum.views || 0,
      totalShorts,
      todayViews,
      weekViews,
      topMovies: topMovies as StatsData['topMovies'],
    };

    await cache.set(cacheKey, stats, 300);
    return stats;
  }

  formatStats(stats: StatsData): string {
    return (
      `📊 <b>Bot Statistikasi</b>\n\n` +
      `🎬 Jami kinolar: <b>${stats.totalMovies}</b>\n` +
      `👥 Jami foydalanuvchilar: <b>${stats.totalUsers}</b>\n` +
      `👁 Jami ko'rishlar: <b>${stats.totalViews.toLocaleString()}</b>\n` +
      `📱 Jami shorts: <b>${stats.totalShorts}</b>\n` +
      `📅 Bugungi ko'rishlar: <b>${stats.todayViews}</b>\n` +
      `📈 Haftalik ko'rishlar: <b>${stats.weekViews}</b>\n\n` +
      `🔥 <b>Top kinolar:</b>\n` +
      stats.topMovies
        .map((m, i) => `${i + 1}. ${m.title} — ${m.views.toLocaleString()} marta`)
        .join('\n')
    );
  }
}

export const analyticsService = new AnalyticsService();
