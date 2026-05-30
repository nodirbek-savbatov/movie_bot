// src/services/shorts.service.ts
import { prisma } from './database.service';
import { cache } from './cache.service';
import { Short } from '@prisma/client';
import { logger } from '../utils/logger';

class ShortsService {
  async getShorts(page = 0, limit = 5): Promise<Short[]> {
    const cacheKey = `shorts:page:${page}`;
    const cached = await cache.get<Short[]>(cacheKey);
    if (cached) return cached;

    const shorts = await prisma.short.findMany({
      where: { isActive: true },
      orderBy: { rankScore: 'desc' },
      skip: page * limit,
      take: limit,
      include: { movie: true },
    });

    await cache.set(cacheKey, shorts, 300);
    return shorts;
  }

  async getShortById(id: number): Promise<Short | null> {
    return prisma.short.findUnique({
      where: { id },
      include: { movie: true },
    });
  }

  async getShortForUser(userId: bigint): Promise<{ short: Short; index: number; total: number } | null> {
    const stateKey = `user_shorts_idx:${userId}`;
    let index = (await cache.get<number>(stateKey)) || 0;

    const total = await prisma.short.count({ where: { isActive: true } });
    if (total === 0) return null;

    if (index >= total) index = 0;

    const short = await prisma.short.findFirst({
      where: { isActive: true },
      orderBy: { rankScore: 'desc' },
      skip: index,
      include: { movie: true },
    });

    if (!short) return null;

    return { short, index, total };
  }

  async advanceUserShorts(userId: bigint, direction: 'next' | 'prev'): Promise<number> {
    const stateKey = `user_shorts_idx:${userId}`;
    const total = await prisma.short.count({ where: { isActive: true } });
    let index = (await cache.get<number>(stateKey)) || 0;

    if (direction === 'next') {
      index = (index + 1) % total;
    } else {
      index = index > 0 ? index - 1 : total - 1;
    }

    await cache.set(stateKey, index, 86400);
    return index;
  }

  async addShort(data: {
    movieId: number;
    videoFileId: string;
    channelMessageId?: number;
    title?: string;
    duration?: number;
  }): Promise<Short> {
    const short = await prisma.short.create({ data });
    await this.invalidateShortsCache();
    return short;
  }

  async recordView(shortId: number, userId: bigint): Promise<void> {
    prisma.short.update({
      where: { id: shortId },
      data: { views: { increment: 1 } },
    }).catch((err) => logger.error('Short view increment error:', err));

    await prisma.shortsInteraction.create({
      data: { userId, shortId, type: 'VIEW' },
    }).catch(() => {});
  }

  async recordLike(shortId: number, userId: bigint): Promise<void> {
    await prisma.short.update({
      where: { id: shortId },
      data: { likes: { increment: 1 } },
    });

    await prisma.shortsInteraction.create({
      data: { userId, shortId, type: 'LIKE' },
    }).catch(() => {});
  }

  async recordReplay(shortId: number): Promise<void> {
    prisma.short.update({
      where: { id: shortId },
      data: { replays: { increment: 1 } },
    }).catch(() => {});
  }

  async recordCTR(shortId: number, userId: bigint): Promise<void> {
    await prisma.short.update({
      where: { id: shortId },
      data: { ctrToMovie: { increment: 1 } },
    });

    await prisma.shortsInteraction.create({
      data: { userId, shortId, type: 'CTR_CLICK' },
    }).catch(() => {});
  }

  async updateRankScores(): Promise<void> {
    const shorts = await prisma.short.findMany({
      where: { isActive: true },
      select: { id: true, replays: true, shares: true, fullWatchCount: true, views: true },
    });

    for (const short of shorts) {
      const fullWatchRate = short.views > 0 ? short.fullWatchCount / short.views : 0;
      const score = short.replays * 2 + short.shares * 3 + fullWatchRate * 5;

      await prisma.short.update({
        where: { id: short.id },
        data: { rankScore: score },
      });
    }

    await this.invalidateShortsCache();
  }

  formatShortCaption(short: Short & { movie?: { title: string; id: number } | null }): string {
    const title = short.title || short.movie?.title || '🎬 Short';
    return `📱 <b>${title}</b>\n\n👁 ${short.views} views  ❤️ ${short.likes}`;
  }

  private async invalidateShortsCache(): Promise<void> {
    await cache.delPattern('shorts:page:*');
  }
}

export const shortsService = new ShortsService();
