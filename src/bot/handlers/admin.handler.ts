// src/bot/handlers/admin.handler.ts
import { Telegraf, Markup } from 'telegraf';
import { BotContext } from '../../types';
import { genreService } from '../../services/genre.service';
import { serialService } from '../../services/serial.service';
import { analyticsService } from '../../services/analytics.service';
import { userService } from '../../services/user.service';
import { cache } from '../../services/cache.service';
import { prisma } from '../../services/database.service';
import { channelPublisherService } from '../../services/channel-publisher.service';
import { requiredChannelService } from '../../services/required-channel.service';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

export function registerAdminHandlers(bot: Telegraf<BotContext>) {

  async function isAdmin(ctx: BotContext): Promise<boolean> {
    if (!ctx.from) return false;
    return userService.isAdmin(BigInt(ctx.from.id));
  }

  function parseTelegramId(value: string | undefined): bigint | null {
    if (!value) return null;
    const trimmed = value.trim();
    return /^\d+$/.test(trimmed) ? BigInt(trimmed) : null;
  }

  // ─── Janr boshqaruv callbacklari ─────────────────────────────────────────
  bot.action('genre_mgmt:add', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    (ctx.session as any).state = 'adding_genre';
    await ctx.reply(
      '➕ Yangi janr nomini kiriting:\n\nFormat: <code>Inglizcha | Ruscha | O\'zbekcha</code>\nMisol: <code>Western | Вестерн | Vestern</code>',
      { parse_mode: 'HTML' }
    );
    await ctx.answerCbQuery();
  });

  bot.action(/^genre_mgmt:toggle:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const genreId = parseInt(ctx.match[1]);
    const updated = await genreService.toggleGenre(genreId);
    await ctx.answerCbQuery(updated.isActive ? '✅ Yoqildi' : '🔴 O\'chirildi');

    const genres = await genreService.getAllGenres();
    const text = `🎬 <b>Janrlarni boshqarish</b>\n\n` +
      genres.map((g, i) => `${i + 1}. ${g.isActive ? '✅' : '❌'} ${g.name} (ID: ${g.id})`).join('\n');

    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: Markup.inlineKeyboard([
        [Markup.button.callback('➕ Yangi janr qo\'shish', 'genre_mgmt:add')],
        ...genres.map((g) => [
          Markup.button.callback(
            `${g.isActive ? '🔴 O\'chirish' : '🟢 Yoqish'} — ${g.name}`,
            `genre_mgmt:toggle:${g.id}`
          ),
        ]),
      ]).reply_markup,
    }).catch(() => {});
  });

  // ─── /stats ───────────────────────────────────────────────────────────────
  bot.command('stats', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const stats = await analyticsService.getStats();
    await ctx.reply(analyticsService.formatStats(stats), { parse_mode: 'HTML' });
  });

  // ─── /movies — kino ro'yxati ID bilan ────────────────────────────────────
  bot.command('movies', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const movies = await prisma.movie.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, title: true, year: true, isPublished: true, views: true },
    });
    const text = `🎬 <b>Kinolar (oxirgi 20 ta)</b>\n\n` +
      movies.map((m) =>
        `ID:<code>${m.id}</code> ${m.isPublished ? '✅' : '⏳'} <b>${m.title}</b> (${m.year || '?'}) — 👁 ${m.views}`
      ).join('\n');
    await ctx.reply(text, { parse_mode: 'HTML' });
  });

  // ─── /ban <user_id> ───────────────────────────────────────────────────────
  bot.command('ban', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const args = ctx.message.text.split(' ');
    const userId = parseTelegramId(args[1]);
    if (!userId) { await ctx.reply('Ishlatish: /ban <user_id>'); return; }
    await userService.ban(userId);
    await ctx.reply(`✅ Foydalanuvchi ${userId} bloklandi.`);
  });

  // ─── /setadmin <user_id> ──────────────────────────────────────────────────
  bot.command('setadmin', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const args = ctx.message.text.split(' ');
    const userId = parseTelegramId(args[1]);
    if (!userId) { await ctx.reply('Ishlatish: /setadmin <user_id>'); return; }
    await userService.setAdmin(userId, true);
    await ctx.reply(`✅ Foydalanuvchi ${userId} admin qilindi.`);
  });

  // ─── /cache_clear ─────────────────────────────────────────────────────────
  bot.command('cache_clear', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    await Promise.all([
      cache.delPattern('movie:*'), cache.delPattern('trending:*'),
      cache.delPattern('genre:*'), cache.delPattern('latest:*'),
      cache.delPattern('most_viewed:*'), cache.delPattern('similar:*'),
      cache.delPattern('search:*'), cache.del('stats:overview'),
    ]);
    await ctx.reply('✅ Barcha keshlar tozalandi.');
  });

  bot.action(/^admin:send_main:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const movieId = parseInt(ctx.match[1], 10);

    try {
      const messageId = await channelPublisherService.sendMovieToMainChannel(ctx.telegram, movieId);
      await ctx.editMessageText(
        `✅ Kino asosiy kanalga yuborildi.\n\nKod: <code>${movieId}</code>\nPost message_id: <code>${messageId}</code>`,
        { parse_mode: 'HTML' }
      ).catch(async () => {
        await ctx.reply(`✅ Kino asosiy kanalga yuborildi. Kod: ${movieId}`);
      });
      await ctx.answerCbQuery('Yuborildi');
    } catch (err) {
      logger.error('Send movie to main channel error:', err);
      await ctx.answerCbQuery('Yuborishda xatolik');
      await ctx.reply('❌ Asosiy kanalga yuborilmadi. MAIN_CHANNEL_ID va bot admin huquqlarini tekshiring.');
    }
  });

  bot.action(/^admin:edit_movie:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    await ctx.scene.enter('edit_movie', { movieId: parseInt(ctx.match[1], 10) });
    await ctx.answerCbQuery();
  });

  // ─── /users — foydalanuvchilar soni ───────────────────────────────────────
  bot.command('users', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const total = await prisma.user.count();
    const admins = await prisma.user.count({ where: { isAdmin: true } });
    const banned = await prisma.user.count({ where: { isBanned: true } });
    await ctx.reply(
      `👥 <b>Foydalanuvchilar</b>\n\n` +
      `Jami: <b>${total}</b>\n👑 Adminlar: <b>${admins}</b>\n🚫 Bloklangan: <b>${banned}</b>`,
      { parse_mode: 'HTML' }
    );
  });

  bot.action('required_channels:add', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    (ctx.session as any).state = 'adding_required_channel';
    await ctx.reply(
      'Majburiy obuna kanalini kiriting.\n\nFormat: <code>chat_id | nomi | invite_link</code>\nMisol: <code>-1001234567890 | Asosiy kanal | https://t.me/+invite</code>\n\nBot kanal admini bo\'lishi shart.',
      { parse_mode: 'HTML' }
    );
    await ctx.answerCbQuery();
  });

  bot.action(/^required_channels:remove:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const channelId = parseInt(ctx.match[1], 10);
    await requiredChannelService.remove(channelId);
    await ctx.answerCbQuery('O\'chirildi');
    await ctx.editMessageText('✅ Majburiy obuna kanali o\'chirildi.').catch(() => {});
  });

  // ─── Admin orqaga ──────────────────────────────────────────────────────────
  bot.action(['admin:back', 'admin_menu'], async (ctx) => {
    if (!await isAdmin(ctx)) return;
    await ctx.scene.leave().catch(() => {});
    const text = '👑 Admin Panel';
    try {
      await ctx.deleteMessage().catch(() => {});
      await ctx.reply(text, Keyboards.adminMenu());
    } catch {
      await ctx.reply(text, Keyboards.adminMenu());
    }
    await ctx.answerCbQuery();
  });

  // ─── Seriallar Boshqaruvi ──────────────────────────────────────────────────
  bot.action('admin_serials:menu', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    await ctx.scene.leave().catch(() => {});
    try {
      await ctx.deleteMessage().catch(() => {});
      await ctx.reply(
        '📺 <b>Seriallar Boshqaruvi</b>\n\nYangi serial qo\'shishingiz yoki mavjud seriallarni boshqarishingiz mumkin.',
        {
          parse_mode: 'HTML',
          ...Keyboards.serialManagementMenu(),
        }
      );
    } catch {
      await ctx.reply(
        '📺 <b>Seriallar Boshqaruvi</b>\n\nYangi serial qo\'shishingiz yoki mavjud seriallarni boshqarishingiz mumkin.',
        {
          parse_mode: 'HTML',
          ...Keyboards.serialManagementMenu(),
        }
      );
    }
    await ctx.answerCbQuery();
  });

  bot.action('admin_serials:add_new', async (ctx) => {
    if (!await isAdmin(ctx)) return;
    await ctx.scene.enter('upload_serial');
    await ctx.answerCbQuery();
  });

  bot.action(/^admin_serials:edit:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const serialId = parseInt(ctx.match[1]);
    await ctx.scene.enter('edit_serial', { serialId });
    await ctx.answerCbQuery();
  });

  bot.action(/^admin_serials:list:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const page = parseInt(ctx.match[1]);
    const limit = 5;

    try {
      const serials = await serialService.getAdminSerialsPaginated(page, limit);
      const totalCount = await serialService.getAdminSerialsCount();
      const hasMore = (page + 1) * limit < totalCount;

      const text = `📚 <b>Mavjud Seriallar (Jami: ${totalCount})</b>\n\n` +
        (serials.length === 0 
          ? 'Hozircha hech qanday serial mavjud emas.' 
          : 'Boshqarish uchun serialni tanlang:');

      try {
        await ctx.deleteMessage().catch(() => {});
        await ctx.reply(text, {
          parse_mode: 'HTML',
          ...Keyboards.adminSerialList(serials, page, hasMore),
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: 'HTML',
          ...Keyboards.adminSerialList(serials, page, hasMore),
        });
      }
    } catch (err) {
      logger.error('Error fetching admin serials list:', err);
      await ctx.answerCbQuery().catch(() => {});
      await ctx.reply(
        '⚠️ <b>Tizimda vaqtinchalik xatolik</b>\n\nMa\'lumotlar bazasi bilan bog\'lanishda xatolik yuz berdi. Iltimos, ma\'lumotlar bazasi migratsiyalarini tekshiring yoki keyinroq qayta urinib ko\'ring.',
        { parse_mode: 'HTML' }
      ).catch(() => {});
      return;
    }
    await ctx.answerCbQuery().catch(() => {});
  });

  bot.action(/^admin_serials:details:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const serialId = parseInt(ctx.match[1]);
    
    try {
      const serial = await serialService.getSerialById(serialId);

      if (!serial) {
        await ctx.answerCbQuery('❌ Serial topilmadi.').catch(() => {});
        return;
      }

      const text = `📺 <b>Serial ma'lumotlari</b>\n\n` +
        `📌 Nomi: <b>${serial.title}</b>\n` +
        `🆔 ID: <code>${serial.id}</code>\n` +
        `🎬 Qismlar soni: <b>${serial.totalEpisodes} ta</b>\n` +
        `👁 Ko'rishlar: <b>${serial.views} marta</b>\n` +
        `📝 Tavsif: <i>${serial.description || 'Kiritilmagan'}</i>\n` +
        `📅 Yaratilgan sana: <b>${new Date(serial.createdAt).toLocaleDateString('uz-UZ')}</b>`;

      try {
        await ctx.deleteMessage().catch(() => {});
        if (serial.posterFileId) {
          await ctx.replyWithPhoto(serial.posterFileId, {
            caption: text,
            parse_mode: 'HTML',
            ...Keyboards.adminSerialDetails(serialId),
          });
        } else {
          await ctx.reply(text, {
            parse_mode: 'HTML',
            ...Keyboards.adminSerialDetails(serialId),
          });
        }
      } catch {
        await ctx.reply(text, {
          parse_mode: 'HTML',
          ...Keyboards.adminSerialDetails(serialId),
        });
      }
    } catch (err) {
      logger.error(`Error fetching serial details for ID ${serialId}:`, err);
      await ctx.answerCbQuery().catch(() => {});
      await ctx.reply(
        '⚠️ <b>Tizimda vaqtinchalik xatolik</b>\n\nSerial ma\'lumotlarini yuklashda xatolik yuz berdi. Iltimos, keyinroq qayta urinib ko\'ring.',
        { parse_mode: 'HTML' }
      ).catch(() => {});
      return;
    }
    await ctx.answerCbQuery().catch(() => {});
  });

  bot.action(/^admin_serials:delete:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const serialId = parseInt(ctx.match[1]);

    try {
      await serialService.deleteSerial(serialId);
      await ctx.answerCbQuery('🗑 Serial o\'chirildi.').catch(() => {});

      const limit = 5;
      const serials = await serialService.getAdminSerialsPaginated(0, limit);
      const totalCount = await serialService.getAdminSerialsCount();
      const hasMore = limit < totalCount;

      const text = `📚 <b>Mavjud Seriallar (Jami: ${totalCount})</b>\n\n` +
        (serials.length === 0 
          ? 'Hozircha hech qanday serial mavjud emas.' 
          : 'Boshqarish uchun serialni tanlang:');

      try {
        await ctx.deleteMessage().catch(() => {});
        await ctx.reply(text, {
          parse_mode: 'HTML',
          ...Keyboards.adminSerialList(serials, 0, hasMore),
        });
      } catch {
        await ctx.reply(text, {
          parse_mode: 'HTML',
          ...Keyboards.adminSerialList(serials, 0, hasMore),
        });
      }
    } catch (err) {
      logger.error(`Error deleting serial for ID ${serialId}:`, err);
      await ctx.answerCbQuery().catch(() => {});
      await ctx.reply(
        '⚠️ <b>Tizimda vaqtinchalik xatolik</b>\n\nSerialni o\'chirishda xatolik yuz berdi. Iltimos, keyinroq qayta urinib ko\'ring.',
        { parse_mode: 'HTML' }
      ).catch(() => {});
    }
  });

  // ─── Add episode to serial ─────────────────────────────────────────────────
  bot.action(/^add_episode:(\d+)$/, async (ctx) => {
    if (!await isAdmin(ctx)) return;
    const serialId = parseInt(ctx.match[1]);
    (ctx.session as any).currentSerialId = serialId;
    (ctx.session as any).state = 'adding_episode_video';
    
    await ctx.answerCbQuery();
    await ctx.reply(
      `📹 <b>Qism Qo'shish</b>\n\nSerial ID: <code>${serialId}</code>\n\n` +
      `Video faylini yuboring:`,
      { parse_mode: 'HTML' }
    );
  });
}
