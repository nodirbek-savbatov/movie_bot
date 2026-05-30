// src/services/user.service.ts
import { prisma } from './database.service';
import { cache } from './cache.service';
import { config } from '../config';
import { User } from '@prisma/client';

class UserService {
  async getOrCreate(telegramUser: {
    id: number;
    username?: string;
    first_name: string;
    last_name?: string;
    language_code?: string;
  }): Promise<User> {
    const userId = BigInt(telegramUser.id);
    const cacheKey = `user:${userId}`;
    const cached = await cache.get<User>(cacheKey);
    if (cached) return cached;

    const isAdmin = config.bot.adminIds.includes(userId);

    const user = await prisma.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        username: telegramUser.username,
        firstName: telegramUser.first_name,
        lastName: telegramUser.last_name,
        languageCode: telegramUser.language_code,
        isAdmin,
      },
      update: {
        username: telegramUser.username,
        firstName: telegramUser.first_name,
        lastName: telegramUser.last_name,
      },
    });

    await cache.set(cacheKey, user, config.cache.ttlUser);
    return user;
  }

  async isAdmin(userId: bigint): Promise<boolean> {
    if (config.bot.adminIds.includes(userId)) return true;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    return user?.isAdmin || false;
  }

  async setAdmin(userId: bigint, isAdmin: boolean): Promise<void> {
    await prisma.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        firstName: `user_${userId}`,
        isAdmin,
      },
      update: { isAdmin },
    });
    await cache.del(`user:${userId}`);
  }

  async ban(userId: bigint): Promise<void> {
    await prisma.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        firstName: `user_${userId}`,
        isBanned: true,
      },
      update: { isBanned: true },
    });
    await cache.del(`user:${userId}`);
  }

  async getAllUserIds(): Promise<bigint[]> {
    const users = await prisma.user.findMany({
      where: { isBanned: false },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }
}

export const userService = new UserService();
