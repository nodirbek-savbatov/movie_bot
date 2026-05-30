// src/bot/handlers/callbacks.handler.ts
import { Telegraf } from 'telegraf';
import { BotContext } from '../../types';
import { movieService } from '../../services/movie.service';
import { shortsService } from '../../services/shorts.service';
import { genreService } from '../../services/genre.service';
import { analyticsService } from '../../services/analytics.service';
import { userService } from '../../services/user.service';
import { requiredChannelService } from '../../services/required-channel.service';
import { config } from '../../config';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

export function registerCallbackHandlers(bot: Telegraf<BotContext>) {
  // ─── Movie page ───────────────────────────────────────────────────────────
  bot.action(/^movie:(\d+)$/, async (ctx) => {
    const movieId = parseInt(ctx.match[1]);
    const movie = await movieService.getMovieById(movieId);

    if (!movie) {
      await ctx.answerCbQuery('❌ Kino topilmadi');
      return;
    }

    const userId = BigInt(ctx.from!.id);
    const isFav = await movieService.isFavorite(userId, movieId);
    const caption = movieService.formatMovieCaption(movie);

    if (movie.posterFileId) {
      await ctx.replyWithPhoto(movie.posterFileId, {
        caption,
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movieId, isFav).reply_markup,
      });
    } else {
      await ctx.reply(caption, {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movieId, isFav).reply_markup,
      });
    }

    movieService.incrementViews(movieId, userId).catch(() => {});
    await ctx.answerCbQuery();
  });

  // ─── Watch movie ──────────────────────────────────────────────────────────
  bot.action(/^watch:(\d+)$/, async (ctx) => {
    const movieId = parseInt(ctx.match[1]);
    const movie = await movieService.getMovieById(movieId);

    if (!movie) {
      await ctx.answerCbQuery('❌ Kino topilmadi');
      return;
    }

    if (!movie.channelMessageId) {
      await ctx.answerCbQuery('❌ Video mavjud emas');
      return;
    }

    try {
      // Use copyMessage — never re-uploads
      await ctx.telegram.copyMessage(
        ctx.chat!.id,
        config.channel.movieStorageId,
        movie.channelMessageId
      );

      // Add to history async
      const userId = BigInt(ctx.from!.id);
      movieService.addToHistory(userId, movieId).catch(() => {});
      analyticsService.track(userId, movieId, 'watch').catch(() => {});
    } catch (err) {
      logger.error('Copy message error:', err);
      await ctx.answerCbQuery('❌ Failed to send video');
      return;
    }

    await ctx.answerCbQuery('▶️ Kino yuborilmoqda...');
  });

  // ─── Save/Unsave ──────────────────────────────────────────────────────────
  bot.action(/^(save|unsave):(\d+)$/, async (ctx) => {
    const action = ctx.match[1];
    const movieId = parseInt(ctx.match[2]);
    const userId = BigInt(ctx.from!.id);

    if (action === 'save') {
      await movieService.addFavorite(userId, movieId);
      await ctx.answerCbQuery('❤️ Sevimlilarga saqlandi!');
    } else {
      await movieService.removeFavorite(userId, movieId);
      await ctx.answerCbQuery('💔 Sevimlilardan chiqarildi');
    }

    // Update keyboard
    const isFav = action === 'save';
    await ctx.editMessageReplyMarkup(
      Keyboards.movieActions(movieId, isFav).reply_markup
    ).catch(() => {});
  });

  // ─── Random similar ───────────────────────────────────────────────────────
  bot.action(/^random_similar:(\d+)$/, async (ctx) => {
    const movieId = parseInt(ctx.match[1]);
    const similar = await movieService.getSimilarMovies(movieId, 10);

    if (similar.length === 0) {
      await ctx.answerCbQuery("O'xshash kino topilmadi");
      return;
    }

    const random = similar[Math.floor(Math.random() * similar.length)];
    const userId = BigInt(ctx.from!.id);
    const isFav = await movieService.isFavorite(userId, random.id);
    const caption = movieService.formatMovieCaption(random);

    if (random.posterFileId) {
      await ctx.replyWithPhoto(random.posterFileId, {
        caption,
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(random.id, isFav).reply_markup,
      });
    } else {
      await ctx.reply(caption, {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(random.id, isFav).reply_markup,
      });
    }

    await ctx.answerCbQuery("🎲 O'xshash tasodifiy!");
  });

  // ─── Similar Movies ───────────────────────────────────────────────────────
  bot.action(/^similar:(\d+)$/, async (ctx) => {
    const movieId = parseInt(ctx.match[1]);
    const similar = await movieService.getSimilarMovies(movieId, 8);

    if (similar.length === 0) {
      await ctx.answerCbQuery("O'xshash kino topilmadi");
      return;
    }

    const text = `🎬 <b>Similar Movies</b>\n\n` +
      similar.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');

    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(similar, `similar:${movieId}`, 0, false).reply_markup,
    });

    await ctx.answerCbQuery();
  });

  // ─── Genre browse ─────────────────────────────────────────────────────────
  bot.action(/^genre:(\d+):(\d+)$/, async (ctx) => {
    const genreId = parseInt(ctx.match[1]);
    const page = parseInt(ctx.match[2]);

    const movies = await movieService.getByGenre(genreId, page, 10);
    const hasMore = movies.length === 10;

    if (movies.length === 0) {
      await ctx.answerCbQuery("Bu janrda kino yo'q");
      return;
    }

    const genres = await genreService.getAllGenres();
    const genre = genres.find((g) => g.id === genreId);
    const text =
      `🎬 <b>${genre?.name || 'Genre'}</b> — Page ${page + 1}\n\n` +
      movies.map((m, i) => `${page * 10 + i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');

    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(movies, `genre:${genreId}`, page, hasMore).reply_markup,
    }).catch(async () => {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieList(movies, `genre:${genreId}`, page, hasMore).reply_markup,
      });
    });

    await ctx.answerCbQuery();
  });

  // ─── Shorts navigation ────────────────────────────────────────────────────
  bot.action(/^short:(next|prev):(\d+)$/, async (ctx) => {
    const direction = ctx.match[1] as 'next' | 'prev';
    const userId = BigInt(ctx.from!.id);

    const index = await shortsService.advanceUserShorts(userId, direction);
    const shorts = await shortsService.getShorts(Math.floor(index / 5), 5);
    const localIdx = index % 5;
    const short = shorts[localIdx];

    if (!short) {
      await ctx.answerCbQuery("Boshqa shorts yo'q");
      return;
    }

    // Delete old message to simulate feed
    if ((ctx.session as any).shortsMessageId) {
      await ctx.telegram.deleteMessage(ctx.chat!.id, (ctx.session as any).shortsMessageId).catch(() => {});
    }

    const caption = shortsService.formatShortCaption(short as Parameters<typeof shortsService.formatShortCaption>[0]);
    let sentMessage;

    if (short.channelMessageId) {
      sentMessage = await ctx.telegram.copyMessage(
        ctx.chat!.id,
        config.channel.movieStorageId,
        short.channelMessageId,
        {
          caption,
          parse_mode: 'HTML',
          reply_markup: Keyboards.shorts(short.id, short.movieId).reply_markup,
        }
      );
    } else {
      sentMessage = await ctx.replyWithVideo(short.videoFileId, {
        caption,
        parse_mode: 'HTML',
        reply_markup: Keyboards.shorts(short.id, short.movieId).reply_markup,
      });
    }

    (ctx.session as any).shortsMessageId = sentMessage.message_id;
    shortsService.recordView(short.id, userId).catch(() => {});
    await ctx.answerCbQuery();
  });

  bot.action(/^short:movie:(\d+)$/, async (ctx) => {
    const movieId = parseInt(ctx.match[1]);
    const movie = await movieService.getMovieById(movieId);

    if (!movie) {
      await ctx.answerCbQuery('Movie not found');
      return;
    }

    const userId = BigInt(ctx.from!.id);
    const isFav = await movieService.isFavorite(userId, movieId);
    const caption = movieService.formatMovieCaption(movie);

    if (movie.posterFileId) {
      await ctx.replyWithPhoto(movie.posterFileId, {
        caption,
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movieId, isFav).reply_markup,
      });
    } else {
      await ctx.reply(caption, {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movieId, isFav).reply_markup,
      });
    }

    await ctx.answerCbQuery("🎬 To'liq kino!");
  });

  bot.action(/^short:like:(\d+)$/, async (ctx) => {
    const shortId = parseInt(ctx.match[1]);
    const userId = BigInt(ctx.from!.id);
    await shortsService.recordLike(shortId, userId);
    await ctx.answerCbQuery('❤️ Layk bosildi!');
  });

  bot.action('subscription:check', async (ctx) => {
    const missingChannels = await requiredChannelService.getMissingChannels(ctx.telegram, ctx.from!.id);
    if (missingChannels.length > 0) {
      await ctx.answerCbQuery('Hali obuna to\'liq emas');
      await ctx.reply(
        'Quyidagi kanallarga obuna bo\'ling va qayta tekshiring.',
        requiredChannelService.subscriptionKeyboard(missingChannels)
      );
      return;
    }

    await ctx.answerCbQuery('Obuna tasdiqlandi');
    await ctx.reply('✅ Obuna tasdiqlandi. /start ni bosing.', Keyboards.mainMenu());
  });

  bot.action('subscription:missing_url', async (ctx) => {
    await ctx.answerCbQuery('Bu kanal uchun invite link kiritilmagan. Adminga xabar bering.');
  });

  // ─── Pagination ──────────────────────────────────────────────────────────
  bot.action(/^trending_page:(\d+)$/, async (ctx) => {
    const page = parseInt(ctx.match[1]);
    const movies = await movieService.getTrending(20);
    const paginated = movies.slice(page * 10, (page + 1) * 10);
    const hasMore = movies.length > (page + 1) * 10;

    const text =
      `🔥 <b>Trending Movies</b> — Page ${page + 1}\n\n` +
      paginated.map((m, i) => `${page * 10 + i + 1}. <b>${m.title}</b> (${m.year || '?'})  👁 ${m.views}`).join('\n');

    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(paginated, 'trending_page', page, hasMore).reply_markup,
    }).catch(() => {});

    await ctx.answerCbQuery();
  });

  bot.action(/^most_viewed:(\d+)$/, async (ctx) => {
    const page = parseInt(ctx.match[1]);
    const movies = await movieService.getMostViewed(page, 10);
    const hasMore = movies.length === 10;

    const text =
      `📈 <b>Most Viewed</b> — Page ${page + 1}\n\n` +
      movies.map((m, i) => `${page * 10 + i + 1}. <b>${m.title}</b> — 👁 ${m.views.toLocaleString()}`).join('\n');

    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(movies, 'most_viewed', page, hasMore).reply_markup,
    }).catch(() => {});

    await ctx.answerCbQuery();
  });

  bot.action(/^latest:(\d+)$/, async (ctx) => {
    const page = parseInt(ctx.match[1]);
    const movies = await movieService.getLatest(page, 10);
    const hasMore = movies.length === 10;

    const text =
      `🕓 <b>Latest Added</b> — Page ${page + 1}\n\n` +
      movies.map((m, i) => `${page * 10 + i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');

    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(movies, 'latest', page, hasMore).reply_markup,
    }).catch(() => {});

    await ctx.answerCbQuery();
  });

  bot.action(/^favorites:(\d+)$/, async (ctx) => {
    const page = parseInt(ctx.match[1]);
    const userId = BigInt(ctx.from!.id);
    const favorites = await movieService.getFavorites(userId, page, 10);
    const hasMore = favorites.length === 10;

    const text =
      `❤️ <b>Your Favorites</b> — Page ${page + 1}\n\n` +
      favorites.map((m, i) => `${page * 10 + i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');

    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(favorites, 'favorites', page, hasMore).reply_markup,
    }).catch(() => {});

    await ctx.answerCbQuery();
  });

  // ─── Main menu shortcut ────────────────────────────────────────────────────
  bot.action('main_menu', async (ctx) => {
    await ctx.reply('🏠 Main Menu', Keyboards.mainMenu());
    await ctx.answerCbQuery();
  });

  bot.action('trending', async (ctx) => {
    const movies = await movieService.getTrending(10);
    const text =
      `🔥 <b>Trending Movies</b>\n\n` +
      movies.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})  👁 ${m.views}`).join('\n');

    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(movies, 'trending_page', 0, movies.length === 10).reply_markup,
    });
    await ctx.answerCbQuery();
  });

  bot.action('random', async (ctx) => {
    const movie = await movieService.getRandomMovie();
    if (!movie) {
      await ctx.answerCbQuery('Kinolar mavjud emas');
      return;
    }

    const userId = BigInt(ctx.from!.id);
    const isFav = await movieService.isFavorite(userId, movie.id);
    const caption = movieService.formatMovieCaption(movie);

    if (movie.posterFileId) {
      await ctx.replyWithPhoto(movie.posterFileId, {
        caption,
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movie.id, isFav).reply_markup,
      });
    } else {
      await ctx.reply(caption, {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieActions(movie.id, isFav).reply_markup,
      });
    }

    await ctx.answerCbQuery('🎲 Tasodifiy!');
  });

  // ─── Admin actions ─────────────────────────────────────────────────────────
  bot.action(/^admin:delete:(\d+)$/, async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    const movieId = parseInt(ctx.match[1]);
    await movieService.deleteMovie(movieId);
    await ctx.editMessageText(`✅ Movie ${movieId} deleted.`).catch(() => {});
    await ctx.answerCbQuery("Kino o'chirildi");
  });

  bot.action(/^admin:publish:(\d+)$/, async (ctx) => {
    if (!await userService.isAdmin(BigInt(ctx.from!.id))) return;
    const movieId = parseInt(ctx.match[1]);
    await movieService.publishMovie(movieId);
    await ctx.editMessageText(`✅ Movie ${movieId} published!`).catch(() => {});
    await ctx.answerCbQuery('Nashr etildi!');
  });

  bot.action('admin:cancel', async (ctx) => {
    await ctx.editMessageText('❌ Cancelled').catch(() => {});
    await ctx.answerCbQuery();
  });

  // ─── Search pagination ────────────────────────────────────────────────────
  bot.action(/^search:(.+):(\d+)$/, async (ctx) => {
    const rawQuery = ctx.match[1];
    const page = parseInt(ctx.match[2]);

    let query: string;
    try {
      query = decodeURIComponent(rawQuery);
    } catch {
      query = rawQuery;
    }

    const result = await movieService.search(query, page, 10);

    if (result.movies.length === 0) {
      await ctx.answerCbQuery("Boshqa natija yo'q");
      return;
    }

    const text =
      `🔍 Results for "<b>${query}</b>" — Page ${page + 1} (${result.total} total)\n\n` +
      result.movies.map((m, i) => `${page * 10 + i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');

    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(
        result.movies,
        `search:${rawQuery}`,
        page,
        result.hasMore
      ).reply_markup,
    }).catch(async () => {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        reply_markup: Keyboards.movieList(result.movies, `search:${rawQuery}`, page, result.hasMore).reply_markup,
      });
    });

    await ctx.answerCbQuery();
  });

  // ─── Recommendations ──────────────────────────────────────────────────────
  bot.action('recommendations', async (ctx) => {
    const userId = BigInt(ctx.from!.id);
    const recs = await movieService.getPersonalRecommendations(userId, 10);

    if (recs.length === 0) {
      await ctx.reply('🎯 Watch some movies first to get personalized recommendations!');
      await ctx.answerCbQuery();
      return;
    }

    const text =
      `🎯 <b>Recommended for You</b>\n\n` +
      recs.map((m, i) => `${i + 1}. <b>${m.title}</b> (${m.year || '?'})`).join('\n');

    await ctx.reply(text, {
      parse_mode: 'HTML',
      reply_markup: Keyboards.movieList(recs, 'recs', 0, false).reply_markup,
    });
    await ctx.answerCbQuery();
  });

  // ─── Cancel upload ────────────────────────────────────────────────────────
  bot.action('cancel_upload', async (ctx) => {
    await ctx.scene.leave();
    await ctx.reply('❌ Bekor qilindi', Keyboards.adminMenu());
    await ctx.answerCbQuery();
  });

  // ─── Admin menu ────────────────────────────────────────────────────────────
  bot.action('admin_menu', async (ctx) => {
    await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
    await ctx.answerCbQuery();
  });
}
