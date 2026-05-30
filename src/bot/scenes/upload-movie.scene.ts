// src/bot/scenes/upload-movie.scene.ts
import { Scenes, Markup } from 'telegraf';
import { UploadMovieData } from '../../types';
import { genreService } from '../../services/genre.service';
import { movieService } from '../../services/movie.service';
import { config } from '../../config';
import { logger } from '../../utils/logger';
import { Keyboards } from '../../utils/keyboards';

type WCtx = Scenes.WizardContext;

const SCENE_ID = 'upload_movie';

function getData(ctx: WCtx): UploadMovieData {
  return (ctx.wizard.state as { movieData?: UploadMovieData }).movieData || {};
}

function setData(ctx: WCtx, data: Partial<UploadMovieData>): void {
  const state = ctx.wizard.state as { movieData?: UploadMovieData };
  state.movieData = { ...getData(ctx), ...data };
}

const CANCEL_KB = Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'upload:cancel')]]);

export const uploadMovieScene = new Scenes.WizardScene<WCtx>(
  SCENE_ID,

  // Bosqich 1: Video so'rash
  async (ctx) => {
    (ctx.wizard.state as { movieData: UploadMovieData }).movieData = {};
    await ctx.reply(
      '🎬 <b>Kino Yuklash</b>\n\n<b>Bosqich 1/11:</b> Kino video faylini yuboring.',
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 2: Videoni qabul qilish → poster so'rash
  async (ctx) => {
    const msg = ctx.message;

    if (!msg || !('video' in msg)) {
      await ctx.reply('❌ Iltimos, video fayl yuboring.', CANCEL_KB as any);
      return;
    }

    try {
      const forwarded = await ctx.telegram.forwardMessage(
        config.channel.storageId,
        ctx.chat!.id,
        msg.message_id
      );

      setData(ctx, {
        videoFileId: msg.video.file_id,
        channelMessageId: forwarded.message_id,
      });

      await ctx.reply(
        '✅ Video kanalga yuklandi!\n\n<b>Bosqich 2/11:</b> Kino posteri (rasm) yuboring.',
        { parse_mode: 'HTML', ...CANCEL_KB }
      );
      return ctx.wizard.next();
    } catch (err) {
      logger.error('Video forward error:', err);
      await ctx.reply('❌ Videoni kanalga yuklashda xatolik. Bot kanal admini ekanligini tekshiring.', CANCEL_KB as any);
    }
  },

  // Bosqich 3: Posterni qabul qilish → nom so'rash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('photo' in msg)) {
      await ctx.reply('❌ Iltimos, poster rasmini yuboring.', CANCEL_KB as any);
      return;
    }

    const photo = msg.photo[msg.photo.length - 1];
    setData(ctx, { posterFileId: photo.file_id });

    await ctx.reply(
      '✅ Poster saqlandi!\n\n<b>Bosqich 3/11:</b> Kino nomini kiriting.',
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 4: Nom → asl nom so'rash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) {
      await ctx.reply('❌ Iltimos, kino nomini matn ko\'rinishida kiriting.', CANCEL_KB as any);
      return;
    }

    setData(ctx, { title: msg.text });
    await ctx.reply(
      `✅ Nomi: <b>${msg.text}</b>\n\n<b>Bosqich 4/11:</b> Asl nomini kiriting (yoki /skip bosing).`,
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 5: Asl nom → janr tanlash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    if (msg.text !== '/skip') {
      setData(ctx, { originalTitle: msg.text });
    }

    const genres = await genreService.getAllGenres();
    const state = ctx.wizard.state as { movieData: UploadMovieData; selectedGenres?: number[] };
    state.selectedGenres = [];

    await ctx.reply(
      '<b>Bosqich 5/11:</b> Janrlarni tanlang (tanlab, ✅ Tayyor tugmasini bosing):',
      { parse_mode: 'HTML', ...Keyboards.genreSelector(genres, []) }
    );
    return ctx.wizard.next();
  },

  // Bosqich 6: Janr tanlash (action orqali boshqariladi)
  async (ctx) => {
    const msg = ctx.message;
    if (msg && 'text' in msg) {
      await ctx.reply('👆 Iltimos, janrlarni yuqoridagi tugmalar orqali tanlang.');
      return;
    }
  },

  // Bosqich 7: Yil
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) {
      await ctx.reply('❌ Iltimos, yilni kiriting.', CANCEL_KB as any);
      return;
    }

    const year = parseInt(msg.text);
    if (isNaN(year) || year < 1900 || year > 2100) {
      await ctx.reply('❌ Noto\'g\'ri yil. Masalan: 2024', CANCEL_KB as any);
      return;
    }

    setData(ctx, { year });
    await ctx.reply(
      `✅ Yil: ${year}\n\n<b>Bosqich 7/11:</b> Davomiylikni daqiqada kiriting.`,
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 8: Davomiylik
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    const duration = parseInt(msg.text);
    if (isNaN(duration) || duration < 1) {
      await ctx.reply('❌ Noto\'g\'ri davomiylik. Masalan: 120', CANCEL_KB as any);
      return;
    }

    setData(ctx, { duration });
    await ctx.reply(
      `✅ Davomiylik: ${duration} daq\n\n<b>Bosqich 8/11:</b> Kelib chiqqan mamlakatini kiriting.`,
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 9: Mamlakat
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    setData(ctx, { country: msg.text });
    await ctx.reply(
      `✅ Mamlakat: ${msg.text}\n\n<b>Bosqich 9/11:</b> Kino tavsifini kiriting (yoki /skip bosing).`,
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 10: Tavsif
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    if (msg.text !== '/skip') {
      setData(ctx, { description: msg.text });
    }

    await ctx.reply(
      '<b>Bosqich 10/11:</b> Teglarni vergul bilan kiriting (masalan: jangari, qahramon)\nYoki /skip bosing.',
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 11: Teglar → ko'rib chiqish
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    if (msg.text !== '/skip') {
      const tags = msg.text.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
      setData(ctx, { tags });
    }

    const data = getData(ctx);
    const preview =
      `📋 <b>Ko'rib Chiqish</b>\n\n` +
      `🎬 <b>${data.title}</b>` +
      (data.originalTitle ? ` (${data.originalTitle})` : '') +
      `\n📅 ${data.year}  ⏱ ${data.duration} daq  🌍 ${data.country}\n` +
      `🏷 Teglar: ${(data.tags || []).join(', ') || 'kiritilmagan'}\n` +
      `📝 ${data.description?.slice(0, 200) || 'Tavsif kiritilmagan'}\n\n` +
      `✅ Nashr etishga tayyormisiz?`;

    await ctx.reply(preview, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Nashr etish', 'upload:confirm'),
          Markup.button.callback('❌ Bekor qilish', 'upload:cancel'),
        ],
      ]),
    });
    return ctx.wizard.next();
  },

  // Bosqich 12: Tasdiqlash
  async (ctx) => {
    await ctx.reply('👆 Iltimos, yuqoridagi tugmalardan birini bosing.', CANCEL_KB as any);
  }
);

// Janr tanlash
uploadMovieScene.action(/^select_genre:(\d+)$/, async (ctx) => {
  const genreId = parseInt(ctx.match[1]);
  const state = ctx.wizard.state as { movieData: UploadMovieData; selectedGenres: number[] };

  if (!state.selectedGenres) state.selectedGenres = [];

  const idx = state.selectedGenres.indexOf(genreId);
  if (idx >= 0) {
    state.selectedGenres.splice(idx, 1);
  } else {
    state.selectedGenres.push(genreId);
  }

  const genres = await genreService.getAllGenres();
  await ctx.editMessageReplyMarkup(
    Keyboards.genreSelector(genres, state.selectedGenres).reply_markup
  );
  await ctx.answerCbQuery();
});

uploadMovieScene.action('genres_done', async (ctx) => {
  const state = ctx.wizard.state as { movieData: UploadMovieData; selectedGenres: number[] };
  setData(ctx as WCtx, { genres: state.selectedGenres || [] });

  await ctx.editMessageText(
    `✅ Tanlangan janrlar: ${state.selectedGenres?.length || 0} ta\n\n<b>Bosqich 6/11:</b> Chiqarilgan yilini kiriting.`,
    { parse_mode: 'HTML' }
  );
  await ctx.answerCbQuery();
  ctx.wizard.selectStep(6);
});

uploadMovieScene.action('upload:confirm', async (ctx) => {
  const data = getData(ctx as WCtx);

  try {
    const movie = await movieService.createMovie(data);

    const caption = movieService.formatMovieCaption(movie);
    const botUsername = config.bot.username;

    await ctx.telegram.sendPhoto(config.channel.storageId, movie.posterFileId!, {
      caption,
      parse_mode: 'HTML',
      reply_markup: Keyboards.channelPost(movie.id, botUsername).reply_markup,
    });

    await movieService.publishMovie(movie.id);

    await ctx.editMessageText(
      `✅ Kino nashr etildi!\n\n🎬 <b>${movie.title}</b>\nID: ${movie.id}`,
      { parse_mode: 'HTML' }
    );
  } catch (err) {
    logger.error('Movie publish error:', err);
    await ctx.editMessageText('❌ Kinoni nashr etishda xatolik yuz berdi. Qayta urinib ko\'ring.');
  }

  await ctx.scene.leave();
  await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery();
});

uploadMovieScene.action(['upload:cancel', 'cancel_upload'], async (ctx) => {
  await ctx.deleteMessage().catch(() => {});
  await ctx.scene.leave();
  await ctx.reply('❌ Yuklash bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery().catch(() => {});
});

uploadMovieScene.hears(['/cancel', 'cancel', 'bekor qilish', 'orqaga', '/start', '🔙 Asosiy menyu'], async (ctx) => {
  await ctx.reply('❌ Yuklash bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.scene.leave();
});
