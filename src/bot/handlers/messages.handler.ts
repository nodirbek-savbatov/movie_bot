// src/bot/handlers/messages.handler.ts
import { Telegraf, Markup } from 'telegraf';
import { BotContext } from '../../types';
import { movieService } from '../../services/movie.service';
import { shortsService } from '../../services/shorts.service';
import { genreService } from '../../services/genre.service';
import { analyticsService } from '../../services/analytics.service';
import { userService } from '../../services/user.service';
import { config } from '../../config';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

export function registerMessageHandlers(bot: Telegraf<BotContext>) {
  function parseTelegramId(value: string): bigint | null {
    const trimmed = value.trim();
    return /^\d+$/.test(trimmed) ? BigInt(trimmed) : null;
  }

  // ─── 🔍 Kino qidirish ─────────────────────────────────────────────────────
  bot.hears('🔍 Kino qidirish', async (ctx) => {
    (ctx.session as any).state = 'searching';
    await ctx.reply(
      '🔍 <b>Kino qidirish</b>\n\nKino nomi, janr yoki tegni kiriting.\n\n<i>O\'zbek, Rus va Ingliz tillarida qidiriladi</i>',
      { parse_mode: 'HTML' }
    );
  });

  // ─── 🔥 Trendlar ──────────────────────────────────────────────────────────
  bot.hears('🔥 Trendlar', async (ctx) => {
    const movies = await movieService.getTrending(20);
    if (movies.length === 0) { await ctx.reply('Hozircha trend kinolar yo\'q.'); return; }
    const page = 0;
    const paginated = movies.slice(0, 10);
    const text = `🔥 <b>Trend Kinolar</b>\n\n` +
      paginated.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})  👁 ${m.views}`).join('\n');
    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(paginated, 'trending_page', page, movies.length > 10).reply_markup,
    });
  });

  // ─── 🎲 Tasodifiy kino ────────────────────────────────────────────────────
  bot.hears('🎲 Tasodifiy kino', async (ctx) => {
    const movie = await movieService.getRandomMovie();
    if (!movie) { await ctx.reply('Hozircha kinolar yo\'q.'); return; }
    const userId = BigInt(ctx.from!.id);
    const isFav = await movieService.isFavorite(userId, movie.id);
    if (movie.posterFileId) {
      await ctx.replyWithPhoto(movie.posterFileId, {
        caption: movieService.formatMovieCaption(movie),
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movie.id, isFav).reply_markup,
      });
    } else {
      await ctx.reply(movieService.formatMovieCaption(movie), {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movie.id, isFav).reply_markup,
      });
    }
  });

  // ─── 🎬 Janrlar ───────────────────────────────────────────────────────────
  bot.hears('🎬 Janrlar', async (ctx) => {
    const genres = await genreService.getAllGenres();
    await ctx.reply('🎬 <b>Janr bo\'yicha qidirish</b>\n\nJanrni tanlang:', {
      parse_mode: 'HTML',
      reply_markup: Keyboards.genreList(genres).reply_markup,
    });
  });

  // ─── 🎞 Shorts ────────────────────────────────────────────────────────────
  bot.hears('🎞 Shorts', async (ctx) => {
    const userId = BigInt(ctx.from!.id);
    const result = await shortsService.getShortForUser(userId);
    if (!result) { await ctx.reply('📱 Hozircha shorts yo\'q!'); return; }
    const { short } = result;
    const caption = shortsService.formatShortCaption(short as any);
    let sentMessage: any;
    if (short.channelMessageId) {
      sentMessage = await ctx.telegram.copyMessage(ctx.chat!.id, config.channel.storageId, short.channelMessageId, {
        caption, parse_mode: 'HTML',
        reply_markup: Keyboards.shorts(short.id, short.movieId).reply_markup,
      });
    } else {
      sentMessage = await ctx.replyWithVideo(short.videoFileId, {
        caption, parse_mode: 'HTML',
        reply_markup: Keyboards.shorts(short.id, short.movieId).reply_markup,
      });
    }
    (ctx.session as any).shortsMessageId = sentMessage.message_id;
    shortsService.recordView(short.id, userId).catch(() => {});
  });

  // ─── 📈 Ko'p ko'rilgan ────────────────────────────────────────────────────
  bot.hears('📈 Ko\'p ko\'rilgan', async (ctx) => {
    const movies = await movieService.getMostViewed(0, 10);
    const text = `📈 <b>Ko'p ko'rilgan kinolar</b>\n\n` +
      movies.map((m, i) => `${i + 1}. <b>${m.title}</b> — 👁 ${m.views.toLocaleString()}`).join('\n');
    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(movies, 'most_viewed', 0, movies.length === 10).reply_markup,
    });
  });

  // ─── 🕓 Yangi qo'shilgan ──────────────────────────────────────────────────
  bot.hears('🕓 Yangi qo\'shilgan', async (ctx) => {
    const movies = await movieService.getLatest(0, 10);
    const text = `🕓 <b>Yangi qo'shilgan kinolar</b>\n\n` +
      movies.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');
    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(movies, 'latest', 0, movies.length === 10).reply_markup,
    });
  });

  // ─── ❤️ Sevimlilar ────────────────────────────────────────────────────────
  bot.hears('❤️ Sevimlilar', async (ctx) => {
    const userId = BigInt(ctx.from!.id);
    const favorites = await movieService.getFavorites(userId, 0, 10);
    if (favorites.length === 0) {
      await ctx.reply('❤️ Siz hali hech qanday kino saqlamagansiz.\n\nKinoni topib, ❤️ Saqlash tugmasini bosing!');
      return;
    }
    const text = `❤️ <b>Sevimli kinolaringiz</b>\n\n` +
      favorites.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');
    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(favorites, 'favorites', 0, favorites.length === 10).reply_markup,
    });
  });

  // ─── Admin tugmalar ───────────────────────────────────────────────────────
  bot.hears('📊 Statistika', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    const stats = await analyticsService.getStats();
    await ctx.reply(analyticsService.formatStats(stats), { parse_mode: 'HTML' });
  });

  bot.hears('➕ Kino qo\'shish', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    await ctx.scene.enter('upload_movie');
  });

  bot.hears('📺 Seriallar boshqaruvi', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    await ctx.reply(
      '📺 <b>Seriallar Boshqaruvi</b>\n\nYangi serial qo\'shishingiz yoki mavjud seriallarni boshqarishingiz mumkin.',
      {
        parse_mode: 'HTML',
        ...Keyboards.serialManagementMenu(),
      }
    );
  });

  bot.hears('✏️ Kinoni tahrirlash', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    await ctx.scene.enter('edit_movie');
  });

  bot.hears('🗑 Kinoni o\'chirish', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    await ctx.scene.enter('delete_movie');
  });

  bot.hears('🎞 Short qo\'shish', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    await ctx.scene.enter('add_shorts');
  });

  bot.hears('📢 Xabar yuborish', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    await ctx.scene.enter('broadcast');
  });

  bot.hears('👑 Admin qo\'shish', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    (ctx.session as any).state = 'adding_admin';
    await ctx.reply(
      '👑 <b>Admin qo\'shish</b>\n\nFoydalanuvchining Telegram ID sini yuboring:\n\n<i>ID ni bilish uchun @userinfobot ga /start yuboring</i>',
      { parse_mode: 'HTML' }
    );
  });

  bot.hears('🎬 Janrlarni boshqarish', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    const genres = await genreService.getAllGenres();
    const text = `🎬 <b>Janrlarni boshqarish</b>\n\n` +
      genres.map((g, i) => `${i + 1}. ${g.isActive ? '✅' : '❌'} ${g.name} (ID: ${g.id})`).join('\n') +
      `\n\nAmal tanlang:`;
    await ctx.reply(text, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('➕ Yangi janr qo\'shish', 'genre_mgmt:add')],
        ...genres.map((g) => [
          Markup.button.callback(
            `${g.isActive ? '🔴 O\'chirish' : '🟢 Yoqish'} — ${g.name}`,
            `genre_mgmt:toggle:${g.id}`
          ),
        ]),
      ]),
    });
  });

  bot.hears('🔄 Trend yangilash', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    await analyticsService.updateTrendingScores();
    await ctx.reply('✅ Trend reytingi yangilandi!');
  });

  // ─── Asosiy menyu tugmasi ─────────────────────────────────────────────────
  bot.hears('🔙 Asosiy menyu', async (ctx) => {
    await ctx.reply('🏠 Asosiy menyu', Keyboards.mainMenu());
  });

// ─── Matn handler: qidiruv + admin qo'shish + janr qo'shish ─────────────
// ─── Matn handler: qidiruv + admin qo'shish + janr qo'shish ─────────────
bot.on('text', async (ctx) => {
  // Scene ichida bo'lsa (edit, delete, upload, shorts, broadcast) — o'tkazib yuboramiz
  const sceneId = (ctx.session as any)?.__scenes?.current;
  if (sceneId) return;

  const state = (ctx.session as any).state;

    // Admin qo'shish
    if (state === 'adding_admin') {
      (ctx.session as any).state = undefined;
      if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
      const targetId = parseTelegramId(ctx.message.text);
      if (!targetId) {
        await ctx.reply('❌ Noto\'g\'ri ID. Raqam kiriting.');
        return;
      }
      await userService.setAdmin(targetId, true);
      await ctx.reply(
        `✅ Foydalanuvchi <b>${targetId}</b> admin qilindi!\n\nU endi /admin buyrug\'i orqali admin panelga kira oladi.`,
        { parse_mode: 'HTML', ...Keyboards.adminMenu() }
      );
      return;
    }

    // Janr qo'shish
    if (state === 'adding_genre') {
      (ctx.session as any).state = undefined;
      if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
      const parts = ctx.message.text.split('|').map((s) => s.trim());
      const name = parts[0];
      if (!name) { await ctx.reply('❌ Janr nomi bo\'sh bo\'lmasligi kerak.'); return; }
      try {
        const genre = await genreService.createGenre(name, parts[1], parts[2]);
        await ctx.reply(`✅ <b>${genre.name}</b> janri qo\'shildi! (ID: ${genre.id})`,
          { parse_mode: 'HTML', ...Keyboards.adminMenu() });
      } catch {
        await ctx.reply('❌ Bu janr allaqachon mavjud yoki noto\'g\'ri nom.');
      }
      return;
    }

    // Kino qidirish
    if (state === 'searching') {
      (ctx.session as any).state = undefined;
      const query = ctx.message.text;
      if (query.length < 2) { await ctx.reply('🔍 Kamida 2 ta harf kiriting.'); return; }
      const result = await movieService.search(query, 0, 10);
      if (result.movies.length === 0) {
        await ctx.reply(`❌ "<b>${query}</b>" bo\'yicha hech narsa topilmadi.\n\nBoshqa kalit so\'z bilan urinib ko\'ring.`,
          { parse_mode: 'HTML' });
        return;
      }
      const text = `🔍 "<b>${query}</b>" — ${result.total} ta natija\n\n` +
        result.movies.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');
      (ctx.session as any).searchQuery = query;
      await ctx.reply(text, {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieList(result.movies, `search:${encodeURIComponent(query)}`, 0, result.hasMore).reply_markup,
      });
      analyticsService.track(BigInt(ctx.from.id), null, 'search', { query }).catch(() => {});
      return;
    }
  });

  // ─── Video handling: Episode upload ────────────────────────────────────────
  bot.on('video', async (ctx) => {
    const state = (ctx.session as any).state;

    if (state === 'adding_episode_video') {
      if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;

      const { serialService } = await import('../../services/serial.service');
      const config = (await import('../../config')).config;

      const serialId = (ctx.session as any).currentSerialId;
      const msg = ctx.message;

      try {
        // Forward video to storage channel
        const forwarded = await ctx.telegram.forwardMessage(
          config.channel.storageId,
          ctx.chat!.id,
          msg.message_id
        );

        const episode = await serialService.addEpisode(serialId, {
          title: `Qism ${(forwarded.message_id % 1000) + 1}`,
          videoFileId: msg.video.file_id,
          channelMessageId: forwarded.message_id,
          duration: msg.video.duration,
        });

        (ctx.session as any).state = undefined;
        (ctx.session as any).currentSerialId = undefined;

        await ctx.reply(
          `✅ <b>Qism muvaffaqiyatli qo'shildi!</b>\n\n` +
          `📺 Serial ID: <code>${serialId}</code>\n` +
          `Qism: <code>${episode.episodeNumber}</code>\n\n` +
          `Yana qism qo'shishni xohlaysizmi?`,
          {
            parse_mode: 'HTML',
            reply_markup: Markup.inlineKeyboard([
              [Markup.button.callback('➕ Yana qism', `add_episode:${serialId}`)],
              [Markup.button.callback('🔙 Admin panelga qaytish', 'admin_menu')],
            ]).reply_markup,
          }
        );
      } catch (err) {
        logger.error('Episode upload error:', err);
        await ctx.reply('❌ Xato: Video yuklashda muammo yuz berdi.');
        (ctx.session as any).state = undefined;
      }
    }
  });
}
