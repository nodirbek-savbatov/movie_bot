// src/bot/scenes/add-shorts.scene.ts
import { Scenes, Markup } from 'telegraf';

import { shortsService } from '../../services/shorts.service';
import { movieService } from '../../services/movie.service';
import { config } from '../../config';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

interface ShortsState {
  movieId?: number;
  videoFileId?: string;
  channelMessageId?: number;
  title?: string;
  duration?: number;
}

function getState(ctx: Scenes.WizardContext): ShortsState {
  return (ctx.wizard.state as { shortsData?: ShortsState }).shortsData || {};
}

function setState(ctx: Scenes.WizardContext, data: Partial<ShortsState>): void {
  const s = ctx.wizard.state as { shortsData?: ShortsState };
  s.shortsData = { ...getState(ctx), ...data };
}

const CANCEL_KB = Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'shorts:cancel')]]);

export const addShortsScene = new Scenes.WizardScene<Scenes.WizardContext>(
  'add_shorts',

  // Bosqich 0: Kino ID so'rash
  async (ctx) => {
    (ctx.wizard.state as { shortsData: ShortsState }).shortsData = {};
    await ctx.reply(
      '🎞 <b>Short Klip Qo\'shish</b>\n\n<b>Bosqich 1/4:</b> Short tegishli bo\'lgan kino ID sini kiriting:',
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 1: Kino ID tasdiqlash → video so'rash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    const movieId = parseInt(msg.text.trim());
    if (isNaN(movieId)) {
      await ctx.reply('❌ Noto\'g\'ri kino ID. Iltimos, raqam kiriting.', CANCEL_KB as any);
      return;
    }

    try {
      const movie = await movieService.getMovieById(movieId);
      if (!movie) {
        await ctx.reply('❌ Kino topilmadi. ID ni tekshiring.', CANCEL_KB as any);
        return;
      }

      setState(ctx, { movieId });
      await ctx.reply(
        `✅ Kino: <b>${movie.title}</b>\n\n<b>Bosqich 2/4:</b> Short video faylini yuboring (vertikal format tavsiya etiladi):`,
        { parse_mode: 'HTML', ...CANCEL_KB }
      );
    } catch {
      await ctx.reply('⚠️ Kino ma\'lumotlarini yuklashda xatolik yuz berdi.', CANCEL_KB as any);
      return ctx.scene.leave();
    }
    return ctx.wizard.next();
  },

  // Bosqich 2: Videoni qabul qilish → nom so'rash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('video' in msg)) {
      await ctx.reply('❌ Iltimos, video fayl yuboring.', CANCEL_KB as any);
      return;
    }

    try {
      const forwarded = await ctx.telegram.forwardMessage(
        config.channel.movieStorageId,
        ctx.chat!.id,
        msg.message_id
      );

      setState(ctx, {
        videoFileId: msg.video.file_id,
        channelMessageId: forwarded.message_id,
        duration: msg.video.duration,
      });

      await ctx.reply(
        '✅ Short video kanalga yuklandi!\n\n<b>Bosqich 3/4:</b> Short uchun nom kiriting (yoki /skip bosing):',
        { parse_mode: 'HTML', ...CANCEL_KB }
      );
      return ctx.wizard.next();
    } catch (err) {
      logger.error('Shorts video forward error:', err);
      await ctx.reply('❌ Kanalga yuklashda xatolik yuz berdi. Bot kanal admini ekanligini tekshiring.', CANCEL_KB as any);
    }
  },

  // Bosqich 3: Nom → davomiylik so'rash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    if (msg.text !== '/skip') {
      setState(ctx, { title: msg.text });
    }

    await ctx.reply(
      '<b>Bosqich 4/4:</b> Davomiylikni soniyada kiriting (yoki /skip bosing):',
      { parse_mode: 'HTML', ...CANCEL_KB }
    );
    return ctx.wizard.next();
  },

  // Bosqich 4: Davomiylik → tasdiqlash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    if (msg.text !== '/skip') {
      const dur = parseInt(msg.text);
      if (!isNaN(dur)) setState(ctx, { duration: dur });
    }

    const data = getState(ctx);

    const preview =
      `📋 <b>Short Ko'rib Chiqish</b>\n\n` +
      `🎬 Kino ID: ${data.movieId}\n` +
      `📝 Nom: ${data.title || '(kiritilmagan)'}\n` +
      `⏱ Davomiylik: ${data.duration ? data.duration + ' son.' : '(noma\'lum)'}\n\n` +
      `Saqlashga tayyormisiz?`;

    await ctx.reply(preview, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Saqlash', 'shorts:confirm'),
          Markup.button.callback('❌ Bekor qilish', 'shorts:cancel'),
        ],
      ]),
    });
    return ctx.wizard.next();
  },

  // Bosqich 5: Tugmani kutish
  async (ctx) => {
    await ctx.reply('👆 Iltimos, yuqoridagi tugmalardan birini bosing.', CANCEL_KB as any);
  }
);

addShortsScene.action('shorts:confirm', async (ctx) => {
  const data = getState(ctx as Scenes.WizardContext);

  if (!data.movieId || !data.videoFileId) {
    await ctx.editMessageText('❌ Ma\'lumotlar yetishmayapti. Iltimos, qaytadan boshlang.');
    await ctx.scene.leave();
    await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
    return;
  }

  try {
    const short = await shortsService.addShort({
      movieId: data.movieId,
      videoFileId: data.videoFileId,
      channelMessageId: data.channelMessageId,
      title: data.title,
      duration: data.duration,
    });

    await ctx.editMessageText(
      `✅ Short saqlandi! ID: <b>${short.id}</b>\n🎬 Kino: ${data.movieId}`,
      { parse_mode: 'HTML' }
    );
  } catch (err) {
    logger.error('Save short error:', err);
    await ctx.editMessageText('❌ Shortni saqlashda xatolik yuz berdi.');
  }

  await ctx.scene.leave();
  await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery();
});

addShortsScene.action('shorts:cancel', async (ctx) => {
  await ctx.deleteMessage().catch(() => {});
  await ctx.scene.leave();
  await ctx.reply('❌ Bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery().catch(() => {});
});

addShortsScene.hears(['/cancel', 'cancel', 'bekor qilish', 'orqaga', '/start', '🔙 Asosiy menyu'], async (ctx) => {
  await ctx.reply('❌ Bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.scene.leave();
});
