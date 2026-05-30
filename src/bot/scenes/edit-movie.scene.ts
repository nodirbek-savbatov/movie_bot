// src/bot/scenes/edit-movie.scene.ts
import { Scenes, Markup } from 'telegraf';

import { movieService } from '../../services/movie.service';
import { genreService } from '../../services/genre.service';
import { prisma } from '../../services/database.service';
import { cache } from '../../services/cache.service';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

const CANCEL_KB = Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'edit:cancel')]]);

async function showEditFields(ctx: Scenes.WizardContext, movieId: number) {
  const movie = await movieService.getMovieById(movieId);
  if (!movie) {
    await ctx.reply('❌ Kino topilmadi. ID ni tekshiring.', CANCEL_KB as any);
    return false;
  }

  (ctx.wizard.state as Record<string, unknown>).movieId = movieId;

  const genres = movie.genres.map(g => g.genre.name).join(', ');
  const info =
    `📋 <b>${movie.title}</b> (ID: ${movie.id})\n` +
    `📅 ${movie.year || '?'}  ⏱ ${movie.duration || '?'} daq  🌍 ${movie.country || '?'}\n` +
    `🎭 ${genres || 'Kiritilmagan'}\n\n` +
    `Qaysi maydonni tahrirlaysiz?`;

  await ctx.reply(info, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard([
      [Markup.button.callback('📝 Nomi', 'edit_field:title'), Markup.button.callback('🌍 Mamlakat', 'edit_field:country')],
      [Markup.button.callback('📅 Yil', 'edit_field:year'), Markup.button.callback('⏱ Davomiyligi', 'edit_field:duration')],
      [Markup.button.callback('📖 Tavsif', 'edit_field:description'), Markup.button.callback('🏷 Teglar', 'edit_field:tags')],
      [Markup.button.callback('🎭 Janrlar', 'edit_field:genres'), Markup.button.callback('🖼 Poster', 'edit_field:poster')],
      [Markup.button.callback('❌ Bekor qilish', 'edit:cancel')],
    ]),
  });

  return true;
}

export const editMovieScene = new Scenes.WizardScene<Scenes.WizardContext>(
  'edit_movie',

  // Step 0: ID so'rash + ro'yxat
  async (ctx) => {
    (ctx.wizard.state as Record<string, unknown>).editData = {};
    const state = ctx.wizard.state as { movieId?: number };

    if (state.movieId) {
      const shown = await showEditFields(ctx, state.movieId);
      if (shown) {
        ctx.wizard.selectStep(2);
        return;
      }
    }

    try {
      const movies = await prisma.movie.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, title: true, year: true },
      });

      const list = movies.map(m =>
        `ID:<code>${m.id}</code> — ${m.title} (${m.year || '?'})`
      ).join('\n');

      await ctx.reply(
        `✏️ <b>Kinoni tahrirlash</b>\n\n` +
        `<b>Oxirgi kinolar:</b>\n${list}\n\n` +
        `Tahrirlash uchun kino ID sini yuboring:`,
        { parse_mode: 'HTML', ...CANCEL_KB }
      );
    } catch {
      await ctx.reply('⚠️ Kinolar ro\'yxatini yuklashda xatolik yuz berdi.', CANCEL_KB);
    }
    return ctx.wizard.next();
  },

  // Step 1: ID qabul qilish → maydon tanlash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    const movieId = parseInt(msg.text.trim());
    if (isNaN(movieId)) {
      await ctx.reply('❌ Noto\'g\'ri ID. Iltimos, raqam kiriting.', CANCEL_KB as any);
      return;
    }

    try {
      await showEditFields(ctx, movieId);
    } catch {
      await ctx.reply('⚠️ Kino ma\'lumotlarini yuklashda xatolik yuz berdi.', CANCEL_KB as any);
      return ctx.scene.leave();
    }
    return ctx.wizard.next();
  },

  // Step 2: Maydon qiymati kiritilishini kutish
  async (ctx) => {
    const state = ctx.wizard.state as {
      movieId: number;
      editField?: string;
      selectedGenres?: number[];
    };

    const msg = ctx.message;
    if (!msg) return;

    const field = state.editField;
    if (!field) {
      await ctx.reply('👆 Iltimos, yuqoridagi tugmalardan birini tanlang.', CANCEL_KB as any);
      return;
    }

    const movieId = state.movieId;
    let updateData: Record<string, unknown> = {};

    if (field === 'poster') {
      if (!('photo' in msg)) {
        await ctx.reply('❌ Iltimos, poster rasm yuboring.', CANCEL_KB as any);
        return;
      }
      const photo = msg.photo[msg.photo.length - 1];
      updateData = { posterFileId: photo.file_id };
    } else if (field === 'genres') {
      return;
    } else if ('text' in msg) {
      switch (field) {
        case 'title':
          updateData = { title: msg.text };
          break;
        case 'country':
          updateData = { country: msg.text };
          break;
        case 'description':
          updateData = { description: msg.text };
          break;
        case 'tags':
          updateData = { tags: msg.text.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean) };
          break;
        case 'year': {
          const year = parseInt(msg.text);
          if (isNaN(year)) { await ctx.reply('❌ Noto\'g\'ri yil. Masalan: 2024', CANCEL_KB as any); return; }
          updateData = { year };
          break;
        }
        case 'duration': {
          const dur = parseInt(msg.text);
          if (isNaN(dur)) { await ctx.reply('❌ Noto\'g\'ri davomiylik. Masalan: 120', CANCEL_KB as any); return; }
          updateData = { duration: dur };
          break;
        }
      }
    }

    if (Object.keys(updateData).length === 0) return;

    try {
      await prisma.movie.update({ where: { id: movieId }, data: updateData });
      await cache.del(`movie:${movieId}`);
      const fieldNames: Record<string, string> = {
        title: 'Nomi', country: 'Mamlakat', year: 'Yil',
        duration: 'Davomiyligi', description: 'Tavsif', tags: 'Teglar', poster: 'Poster',
      };
      await ctx.reply(`✅ <b>${fieldNames[field] || field}</b> muvaffaqiyatli yangilandi!`, { parse_mode: 'HTML' });
    } catch (err) {
      logger.error('Edit movie error:', err);
      await ctx.reply('❌ Yangilashda xatolik yuz berdi.');
    }

    await ctx.scene.leave();
    await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
  }
);

// Maydon tanlash tugmalari
editMovieScene.action(/^edit_field:(.+)$/, async (ctx) => {
  const field = ctx.match[1];
  const state = ctx.wizard.state as { movieId: number; editField?: string; selectedGenres?: number[] };
  state.editField = field;

  if (field === 'genres') {
    state.selectedGenres = [];
    const genres = await genreService.getAllGenres();
    await ctx.editMessageText('🎭 Yangi janrlarni tanlang:', {
      reply_markup: Keyboards.genreSelector(genres, []).reply_markup,
    });
    await ctx.answerCbQuery();
    return;
  }

  const prompts: Record<string, string> = {
    title: '📝 Yangi nomni kiriting:',
    country: '🌍 Yangi mamlakatni kiriting:',
    year: '📅 Yangi yilni kiriting (masalan: 2024):',
    duration: '⏱ Yangi davomiylikni kiriting (daqiqada):',
    description: '📖 Yangi tavsifni kiriting:',
    tags: '🏷 Yangi teglarni kiriting (vergul bilan):',
    poster: '🖼 Yangi poster rasmini yuboring:',
  };

  await ctx.editMessageText(prompts[field] || 'Yangi qiymat kiriting:', {
    reply_markup: CANCEL_KB.reply_markup,
  });
  await ctx.answerCbQuery();
});

editMovieScene.action(/^select_genre:(\d+)$/, async (ctx) => {
  const genreId = parseInt(ctx.match[1]);
  const state = ctx.wizard.state as { selectedGenres?: number[] };
  if (!state.selectedGenres) state.selectedGenres = [];

  const idx = state.selectedGenres.indexOf(genreId);
  if (idx >= 0) state.selectedGenres.splice(idx, 1);
  else state.selectedGenres.push(genreId);

  const genres = await genreService.getAllGenres();
  await ctx.editMessageReplyMarkup(Keyboards.genreSelector(genres, state.selectedGenres).reply_markup);
  await ctx.answerCbQuery();
});

editMovieScene.action('genres_done', async (ctx) => {
  const state = ctx.wizard.state as { movieId: number; selectedGenres?: number[] };
  const movieId = state.movieId;
  const genreIds = state.selectedGenres || [];

  try {
    await prisma.movieGenre.deleteMany({ where: { movieId } });
    if (genreIds.length > 0) {
      await prisma.movieGenre.createMany({
        data: genreIds.map((genreId) => ({ movieId, genreId })),
      });
    }
    await cache.del(`movie:${movieId}`);
    await cache.delPattern('genre:*');
    await ctx.editMessageText(`✅ Janrlar yangilandi (${genreIds.length} ta tanlandi)`);
  } catch (err) {
    logger.error('Genres update error:', err);
    await ctx.reply('❌ Janrlarni yangilashda xatolik yuz berdi.');
  }

  await ctx.answerCbQuery();
  await ctx.scene.leave();
  await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
});

editMovieScene.action('edit:cancel', async (ctx) => {
  await ctx.deleteMessage().catch(() => {});
  await ctx.scene.leave();
  await ctx.reply('❌ Tahrirlash bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery().catch(() => {});
});

editMovieScene.hears(['/cancel', 'cancel', 'bekor qilish', 'orqaga', '/start', '🔙 Asosiy menyu'], async (ctx) => {
  await ctx.reply('❌ Tahrirlash bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.scene.leave();
});
