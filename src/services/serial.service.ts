// src/services/serial.service.ts
import { prisma } from './database.service';
import { cache } from './cache.service';
import { config } from '../config';
import { logger } from '../utils/logger';

interface UploadSerialData {
  title?: string;
  description?: string;
  posterFileId?: string;
}

class SerialService {
  // ─── Create serial ─────────────────────────────────────────────────────────
  async createSerial(data: UploadSerialData): Promise<any> {
    try {
      const serial = await prisma.serial.create({
        data: {
          title: data.title || 'Serial',
          description: data.description,
          posterFileId: data.posterFileId,
        },
      });
      
      // Clear cache
      await cache.del('serials:all');
      
      logger.info(`✅ Serial created: ${serial.title} (ID: ${serial.id})`);
      return serial;
    } catch (err) {
      logger.error('Serial create error:', err);
      throw err;
    }
  }

  // ─── Get serial by ID ──────────────────────────────────────────────────────
  async getSerialById(id: number): Promise<any> {
    const cacheKey = `serial:${id}`;
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const serial = await prisma.serial.findUnique({
      where: { id, isActive: true },
      include: {
        episodes: {
          where: { isPublished: true },
          orderBy: { episodeNumber: 'asc' },
        },
      },
    });

    if (serial) {
      await cache.set(cacheKey, serial, config.cache.ttlMovie);
    }
    return serial;
  }

  // ─── Get all published serials ─────────────────────────────────────────────
  async getAllSerials(page = 0, limit = 10): Promise<any[]> {
    const cacheKey = `serials:${page}`;
    const cached = await cache.get<any[]>(cacheKey);
    if (cached) return cached;

    const serials = await prisma.serial.findMany({
      where: { isPublished: true, isActive: true },
      orderBy: { publishedAt: 'desc' },
      skip: page * limit,
      take: limit,
      include: { episodes: { select: { episodeNumber: true } } },
    });

    await cache.set(cacheKey, serials, 300);
    return serials;
  }

  // ─── Add episode to serial ────────────────────────────────────────────────
  async addEpisode(serialId: number, episodeData: any): Promise<any> {
    try {
      const serial = await prisma.serial.findUnique({
        where: { id: serialId },
      });

      if (!serial) throw new Error('Serial not found');

      const episodeNumber = serial.totalEpisodes + 1;

      const episode = await prisma.serialEpisode.create({
        data: {
          serialId,
          episodeNumber,
          title: episodeData.title || `Episode ${episodeNumber}`,
          videoFileId: episodeData.videoFileId,
          channelMessageId: episodeData.channelMessageId,
          duration: episodeData.duration,
        },
      });

      // Update episode count
      await prisma.serial.update({
        where: { id: serialId },
        data: { totalEpisodes: { increment: 1 } },
      });

      // Clear cache
      await cache.del(`serial:${serialId}`);

      logger.info(`✅ Episode added: Serial ID ${serialId}, Episode ${episodeNumber}`);
      return episode;
    } catch (err) {
      logger.error('Episode add error:', err);
      throw err;
    }
  }

  // ─── Publish serial ───────────────────────────────────────────────────────
  async publishSerial(serialId: number): Promise<any> {
    try {
      const serial = await prisma.serial.update({
        where: { id: serialId },
        data: {
          isPublished: true,
          publishedAt: new Date(),
        },
      });

      await cache.del(`serial:${serialId}`);
      await cache.del('serials:all');

      logger.info(`✅ Serial published: ${serial.title}`);
      return serial;
    } catch (err) {
      logger.error('Serial publish error:', err);
      throw err;
    }
  }

  // ─── Delete serial ────────────────────────────────────────────────────────
  async deleteSerial(serialId: number): Promise<void> {
    try {
      await prisma.serial.update({
        where: { id: serialId },
        data: { isActive: false },
      });

      await cache.del(`serial:${serialId}`);
      await cache.del('serials:all');

      logger.info(`🗑 Serial deleted: ID ${serialId}`);
    } catch (err) {
      logger.error('Serial delete error:', err);
      throw err;
    }
  }

  // ─── Get admin serials list ────────────────────────────────────────────────
  async getAdminSerials(): Promise<any[]> {
    return prisma.serial.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        title: true,
        totalEpisodes: true,
        isPublished: true,
        views: true,
      },
    });
  }

  async getAdminSerialsPaginated(page = 0, limit = 10): Promise<any[]> {
    return prisma.serial.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      skip: page * limit,
      take: limit,
      select: {
        id: true,
        title: true,
        totalEpisodes: true,
        isPublished: true,
        views: true,
      },
    });
  }

  async getAdminSerialsCount(): Promise<number> {
    return prisma.serial.count({
      where: { isActive: true },
    });
  }
}

export const serialService = new SerialService();
