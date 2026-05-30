// src/bot/scenes/delete-movie.scene.ts
import { Scenes, Markup } from 'telegraf';
import { movieService } from '../../services/movie.service';
import { prisma } from '../../services/database.service';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

const CANCEL_KB = Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'del:cancel')]]);

export const deleteMovieScene = new Scenes.WizardScene<Scenes.WizardContext>(
  'delete_movie',

  // Bosqich 0: ID so'rash + oxirgi 10 kino ro'yxati
  async (ctx) => {
    try {
      const movies = await prisma.movie.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, title: true, year: true },
      });

      const list = movies.map(m => `ID:<code>${m.id}</code> — ${m.title} (${m.year || '?'})`).join('\n');

      await ctx.reply(
        `🗑 <b>Kinoni o'chirish</b>\n\n` +
        `<b>Oxirgi kinolar:</b>\n${list}\n\n` +
        `O'chirmoqchi bo'lgan kinoning ID sini yuboring:`,
        { parse_mode: 'HTML', ...CANCEL_KB }
      );
    } catch {
      await ctx.reply('⚠️ Kinolar ro\'yxatini yuklashda xatolik yuz berdi.', CANCEL_KB);
    }
    return ctx.wizard.next();
  },

  // Bosqich 1: Tasdiqlash
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) return;

    const movieId = parseInt(msg.text.trim());
    if (isNaN(movieId)) {
      await ctx.reply('❌ Noto\'g\'ri ID. Iltimos, raqam kiriting.', CANCEL_KB as any);
      return;
    }

    try {
      const movie = await movieService.getMovieById(movieId);
      if (!movie) {
        await ctx.reply('❌ Kino topilmadi. ID ni tekshiring.', CANCEL_KB as any);
        return;
      }

      (ctx.wizard.state as { movieId: number }).movieId = movieId;

      await ctx.reply(
        `⚠️ Quyidagi kinoni o'chirmoqchimisiz?\n\n` +
        `🎬 <b>${movie.title}</b> (${movie.year || '?'})\n` +
        `ID: <code>${movieId}</code>\n\n` +
        `⛔️ Bu amal <b>qaytarib bo'lmaydi!</b>`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback('🗑 Ha, o\'chirish', `del:confirm:${movieId}`),
              Markup.button.callback('❌ Bekor qilish', 'del:cancel'),
            ],
          ]),
        }
      );
    } catch (err) {
      logger.error('Delete movie load error:', err);
      await ctx.reply('⚠️ Kino ma\'lumotlarini yuklashda xatolik yuz berdi.', CANCEL_KB as any);
      return ctx.scene.leave();
    }
    return ctx.wizard.next();
  },

  async (ctx) => {
    await ctx.reply('👆 Iltimos, yuqoridagi tugmalardan birini bosing.', CANCEL_KB as any);
  }
);

deleteMovieScene.action(/^del:confirm:(\d+)$/, async (ctx) => {
  const movieId = parseInt(ctx.match[1]);
  try {
    await movieService.deleteMovie(movieId);
    await ctx.editMessageText(
      `✅ Kino ID <b>${movieId}</b> muvaffaqiyatli o'chirildi.`,
      { parse_mode: 'HTML' }
    );
  } catch (err) {
    logger.error('Delete movie error:', err);
    await ctx.reply('❌ Kinoni o\'chirishda xatolik yuz berdi.');
  }
  await ctx.scene.leave();
  await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery('O\'chirildi!');
});

deleteMovieScene.action('del:cancel', async (ctx) => {
  await ctx.deleteMessage().catch(() => {});
  await ctx.scene.leave();
  await ctx.reply('❌ Bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery();
});

deleteMovieScene.hears(['/cancel', 'cancel', 'bekor qilish', 'orqaga', '/start', '🔙 Asosiy menyu'], async (ctx) => {
  await ctx.reply('❌ Bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.scene.leave();
});