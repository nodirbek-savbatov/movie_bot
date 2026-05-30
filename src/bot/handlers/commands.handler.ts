// src/bot/handlers/commands.handler.ts
import { Telegraf } from 'telegraf';
import { BotContext } from '../../types';
import { movieService } from '../../services/movie.service';
import { userService } from '../../services/user.service';
import { shortsService } from '../../services/shorts.service';
import { config } from '../../config';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

export function registerCommandHandlers(bot: Telegraf<BotContext>) {

  // ─── /start ───────────────────────────────────────────────────────────────
  bot.start(async (ctx) => {
    const payload = ctx.startPayload;

    if (payload) {
      if (payload.startsWith('movie_')) {
        const movieId = parseInt(payload.replace('movie_', ''));
        if (!isNaN(movieId)) return handleMovieDeepLink(ctx, movieId);
      }
      if (payload === 'trending') return handleTrending(ctx);
      if (payload === 'random') return handleRandom(ctx);
      if (payload === 'shorts') return handleShorts(ctx);
    }

    const isAdmin = await userService.isAdmin(BigInt(ctx.from!.id));
    const name = ctx.from!.first_name;

    await ctx.reply(
      `👋 Salom, <b>${name}</b>! <b>Kino Vaqti</b> botiga xush kelibsiz!\n\n` +
      `🎬 Minglab kinolar sizni kutmoqda.\n` +
      `Quyidagi menyudan boshlang 👇`,
      { parse_mode: 'HTML', ...Keyboards.mainMenu() }
    );

    if (isAdmin) {
      await ctx.reply('👑 Admin paneliga xush kelibsiz!', Keyboards.adminMenu());
    }
  });

  // ─── /admin ───────────────────────────────────────────────────────────────
  bot.command('admin', async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) {
      await ctx.reply('❌ Bu buyruq faqat adminlar uchun.');
      return;
    }
    await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
  });

  // ─── /menu ────────────────────────────────────────────────────────────────
  bot.command('menu', async (ctx) => {
    await ctx.reply('🏠 Asosiy menyu', Keyboards.mainMenu());
  });

  // ─── Deep link: kino ──────────────────────────────────────────────────────
  async function handleMovieDeepLink(ctx: BotContext, movieId: number) {
    const movie = await movieService.getMovieById(movieId);
    if (!movie || !movie.isPublished || !movie.isActive) {
      await ctx.reply('❌ Kino topilmadi yoki o\'chirilgan.');
      return;
    }
    const userId = BigInt(ctx.from!.id);
    const isFav = await movieService.isFavorite(userId, movieId);

    if (movie.posterFileId) {
      await ctx.replyWithPhoto(movie.posterFileId, {
        caption: movieService.formatMovieCaption(movie),
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movieId, isFav).reply_markup,
      });
    } else {
      await ctx.reply(movieService.formatMovieCaption(movie), {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movieId, isFav).reply_markup,
      });
    }
    movieService.incrementViews(movieId, userId).catch(() => {});
  }

  async function handleTrending(ctx: BotContext) {
    const movies = await movieService.getTrending(10);
    if (!movies.length) { await ctx.reply('Hozircha trend kinolar yo\'q.'); return; }
    const text = `🔥 <b>Trend Kinolar</b>\n\n` +
      movies.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})  👁 ${m.views}`).join('\n');
    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(movies, 'trending_page', 0, false).reply_markup,
    });
  }

  async function handleRandom(ctx: BotContext) {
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
  }

  async function handleShorts(ctx: BotContext) {
    const userId = BigInt(ctx.from!.id);
    const result = await shortsService.getShortForUser(userId);
    if (!result) { await ctx.reply('📱 Hozircha shorts yo\'q!'); return; }
    const { short } = result;
    const caption = shortsService.formatShortCaption(short as any);
    let sentMessage: any;
    if (short.channelMessageId) {
      sentMessage = await ctx.telegram.copyMessage(ctx.chat!.id, config.channel.movieStorageId, short.channelMessageId, {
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
  }
}
