import { Markup } from 'telegraf';
import { prisma } from './database.service';
import { cache } from './cache.service';

export interface RequiredChannelInfo {
  id: number;
  chatId: string;
  title: string;
  inviteUrl?: string | null;
}

class RequiredChannelService {
  async getActive(): Promise<RequiredChannelInfo[]> {
    const cacheKey = 'required_channels:active';
    const cached = await cache.get<RequiredChannelInfo[]>(cacheKey);
    if (cached) return cached;

    const channels = await prisma.requiredChannel.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, chatId: true, title: true, inviteUrl: true },
    });

    await cache.set(cacheKey, channels, 300);
    return channels;
  }

  async listAll(): Promise<RequiredChannelInfo[]> {
    return prisma.requiredChannel.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      select: { id: true, chatId: true, title: true, inviteUrl: true },
    });
  }

  async add(chatId: string, title: string, inviteUrl?: string): Promise<RequiredChannelInfo> {
    const channel = await prisma.requiredChannel.upsert({
      where: { chatId },
      create: { chatId, title, inviteUrl, isActive: true },
      update: { title, inviteUrl, isActive: true },
      select: { id: true, chatId: true, title: true, inviteUrl: true },
    });
    await cache.del('required_channels:active');
    return channel;
  }

  async remove(id: number): Promise<void> {
    await prisma.requiredChannel.update({
      where: { id },
      data: { isActive: false },
    });
    await cache.del('required_channels:active');
  }

  async getMissingChannels(telegram: any, userId: number | bigint): Promise<RequiredChannelInfo[]> {
    const channels = await this.getActive();
    const missing: RequiredChannelInfo[] = [];

    for (const channel of channels) {
      try {
        const member = await telegram.getChatMember(channel.chatId, Number(userId));
        if (['left', 'kicked'].includes(member.status)) {
          missing.push(channel);
        }
      } catch {
        missing.push(channel);
      }
    }

    return missing;
  }

  subscriptionKeyboard(channels: RequiredChannelInfo[]) {
    return Markup.inlineKeyboard([
      ...channels.map((channel) => [
        channel.inviteUrl
          ? Markup.button.url(channel.title, channel.inviteUrl)
          : Markup.button.callback(channel.title, 'subscription:missing_url'),
      ]),
      [Markup.button.callback('Tekshirish', 'subscription:check')],
    ]);
  }
}

export const requiredChannelService = new RequiredChannelService();
