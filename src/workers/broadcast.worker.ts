// src/workers/broadcast.worker.ts
import Bull from 'bull';
import { Telegraf } from 'telegraf';
import { BotContext, BroadcastOptions } from '../types';
import { userService } from '../services/user.service';
import { config } from '../config';
import { logger } from '../utils/logger';
import { Keyboards } from '../utils/keyboards';

let progressMessageId: number | null = null;
let progressChatId: number | null = null;
let progressBot: Telegraf<BotContext> | null = null;

export function createBroadcastQueue(bot: Telegraf<BotContext>): Bull.Queue {
  progressBot = bot;

  const queue = new Bull('broadcast', {
    redis: {
      host: new URL(config.redis.url).hostname,
      port: parseInt(new URL(config.redis.url).port || '6379'),
      password: config.redis.password,
    },
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: 'fixed', delay: 1000 },
    },
  });

  let sent = 0;
  let failed = 0;
  let total = 0;
  let lastUpdate = 0;

  queue.process('send_message', async (job) => {
    const { userId, message, mediaFileId, mediaType } = job.data;
    total = job.data.total || total;

    try {
      if (mediaFileId && mediaType === 'photo') {
        await bot.telegram.sendPhoto(userId, mediaFileId, { caption: message, parse_mode: 'HTML' });
      } else if (mediaFileId && mediaType === 'video') {
        await bot.telegram.sendVideo(userId, mediaFileId, { caption: message, parse_mode: 'HTML' });
      } else {
        await bot.telegram.sendMessage(userId, message, { parse_mode: 'HTML' });
      }
      sent++;
      await new Promise((res) => setTimeout(res, config.telegram.broadcastDelayMs));
    } catch (err: any) {
      if (err.code === 403 || err.code === 400) {
        // Bloklagan yoki o'chirilgan — o'tkazib yuboramiz
        sent++;
      } else {
        failed++;
        throw err;
      }
    }

    // Har 10 ta xabarda progress yangilaymiz
    const now = Date.now();
    if (progressMessageId && progressChatId && progressBot && (now - lastUpdate > 3000)) {
      lastUpdate = now;
      const text = Keyboards.broadcastProgress(sent, total, failed);
      progressBot.telegram.editMessageText(
        progressChatId, progressMessageId, undefined, text, { parse_mode: 'HTML' }
      ).catch(() => {});
    }
  });

  queue.on('completed', async () => {
    if (progressMessageId && progressChatId && progressBot) {
      const text =
        `✅ <b>Xabar yuborish tugadi!</b>\n\n` +
        `✅ Muvaffaqiyatli: ${sent}\n` +
        `❌ Xato: ${failed}\n` +
        `📊 Jami: ${total}`;
      await progressBot.telegram.editMessageText(
        progressChatId, progressMessageId, undefined, text, { parse_mode: 'HTML' }
      ).catch(() => {});
      sent = 0; failed = 0; total = 0;
      progressMessageId = null;
    }
  });

  queue.on('failed', (job, err) => {
    logger.error(`Broadcast job ${job.id} failed:`, err);
  });

  return queue;
}

export async function scheduleBroadcast(
  queue: Bull.Queue,
  options: BroadcastOptions,
  adminChatId: number,
): Promise<{ queued: number; messageId: number }> {
  const userIds = await userService.getAllUserIds();
  const total = userIds.length;

  // Admin uchun progress xabarini yuboramiz
  let msgId = 0;
  if (progressBot) {
    const msg = await progressBot.telegram.sendMessage(
      adminChatId,
      Keyboards.broadcastProgress(0, total, 0),
      { parse_mode: 'HTML' }
    );
    msgId = msg.message_id;
    progressMessageId = msgId;
    progressChatId = adminChatId;
  }

  const jobs = userIds.map((userId) => ({
    name: 'send_message',
    data: {
      userId: userId.toString(),
      message: options.message,
      mediaFileId: options.mediaFileId,
      mediaType: options.mediaType,
      total,
    },
  }));

  await queue.addBulk(jobs);
  logger.info(`Broadcast queued for ${jobs.length} users`);

  return { queued: jobs.length, messageId: msgId };
}
