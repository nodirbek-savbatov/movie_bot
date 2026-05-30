// src/bot/handlers/channel.handler.ts
// Kanaldan chiqib ketgan foydalanuvchilarni aniqlash va qaytarishga undash

import { Telegraf } from 'telegraf';
import { BotContext } from '../../types';
import { movieService } from '../../services/movie.service';
import { config } from '../../config';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

export function registerChannelHandlers(bot: Telegraf<BotContext>) {

  // chat_member update — foydalanuvchi kanaldan chiqib ketganda ishlaydi
  bot.on('chat_member', async (ctx) => {
    try {
      const update = ctx.chatMember;
      const chat = update.chat;
      const member = update.new_chat_member;
      const oldMember = update.old_chat_member;

      // Faqat bizning kanalimiz uchun
      if (!config.channel.mainId || chat.id.toString() !== config.channel.mainId) return;

      // Chiqib ketdi: avval member edi, endi left/kicked
      const wasIn = ['member', 'administrator', 'creator'].includes(oldMember.status);
      const nowOut = ['left', 'kicked'].includes(member.status);

      if (wasIn && nowOut) {
        const userId = member.user.id;
        const userName = member.user.first_name;

        logger.info(`User ${userId} (${userName}) left the channel`);

        // Trend kinolardan birini ol
        const trending = await movieService.getTrending(5);
        if (!trending.length) return;
        const randomMovie = trending[Math.floor(Math.random() * trending.length)];
        const genres = randomMovie.genres.map((g) => g.genre.name).join(', ');

        const message =
          `😢 <b>${userName}</b>, kanaldan chiqdingiz!\n\n` +
          `Nima uchun chiqdingiz? Fikringizni bilsak xursand bo'lamiz.\n\n` +
          `Siz uchun bu kino tavsiya qilamiz:\n\n` +
          `🎬 <b>${randomMovie.title}</b> (${randomMovie.year || '?'})\n` +
          `🎭 ${genres}\n` +
          `👁 ${randomMovie.views.toLocaleString()} marta ko'rilgan\n\n` +
          `Qaytib keling, yangi kinolar har kuni qo'shiladi! 🎥`;

        await ctx.telegram.sendMessage(userId, message, {
          parse_mode: 'HTML',
          reply_markup: Keyboards.reEngageLeft(randomMovie.id, config.bot.username).reply_markup,
        }).catch((err) => {
          // Foydalanuvchi botni bloklagan bo'lishi mumkin
          logger.warn(`Could not message user ${userId} after leaving channel:`, err.message);
        });
      }
    } catch (err) {
      logger.error('Channel handler error:', err);
    }
  });
}
