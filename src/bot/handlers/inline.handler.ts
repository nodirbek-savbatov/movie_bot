// src/bot/handlers/inline.handler.ts
import { Telegraf } from 'telegraf';
import { BotContext } from '../../types';
import { movieService } from '../../services/movie.service';
import { config } from '../../config';
import { InlineQueryResultArticle, InlineQueryResultPhoto } from 'telegraf/types';

export function registerInlineHandler(bot: Telegraf<BotContext>) {
  bot.on('inline_query', async (ctx) => {
    const query = ctx.inlineQuery.query.trim();

    if (query.length < 2) {
      // Show trending when no query
      const trending = await movieService.getTrending(8);
      const results: InlineQueryResultArticle[] = trending.map((movie) => ({
        type: 'article',
        id: `movie_${movie.id}`,
        title: `🎬 ${movie.title}`,
        description: `${movie.year || ''} • ${movie.genres.map((g) => g.genre.name).join(', ')} • 👁 ${movie.views}`,
        input_message_content: {
          message_text: `🎬 <b>${movie.title}</b>\n\nWatch: <a href="https://t.me/${config.bot.username}?start=movie_${movie.id}">Click here</a>`,
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [[
            { text: '▶ Watch Movie', url: `https://t.me/${config.bot.username}?start=movie_${movie.id}` },
          ]],
        },
        thumb_url: '', // optional poster URL if available
      }));

      await ctx.answerInlineQuery(results, { cache_time: 60 });
      return;
    }

    const result = await movieService.search(query, 0, 8);

    if (result.movies.length === 0) {
      await ctx.answerInlineQuery(
        [{
          type: 'article',
          id: 'no_results',
          title: '❌ No movies found',
          description: `No results for "${query}"`,
          input_message_content: {
            message_text: `No movies found for: ${query}`,
          },
        }],
        { cache_time: 10 }
      );
      return;
    }

    const results: InlineQueryResultArticle[] = result.movies.map((movie) => {
      const genres = movie.genres.map((g) => g.genre.name).join(', ');
      const desc = `${movie.year || ''} • ${genres} • 👁 ${movie.views}`;

      return {
        type: 'article',
        id: `movie_${movie.id}`,
        title: `🎬 ${movie.title}`,
        description: desc,
        input_message_content: {
          message_text: `🎬 <b>${movie.title}</b> (${movie.year || 'N/A'})\n🎭 ${genres}\n\nWatch now 👇`,
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [[
            {
              text: '▶ Watch Movie',
              url: `https://t.me/${config.bot.username}?start=movie_${movie.id}`,
            },
          ]],
        },
      } as InlineQueryResultArticle;
    });

    await ctx.answerInlineQuery(results, { cache_time: 30 });
  });
}
