// src/bot/scenes/edit-serial.scene.ts
import { Scenes, Markup } from 'telegraf';
import { serialService } from '../../services/serial.service';
import { prisma } from '../../services/database.service';
import { cache } from '../../services/cache.service';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';

type WCtx = Scenes.WizardContext;

export const editSerialScene = new Scenes.WizardScene<WCtx>(
  'edit_serial',

  // Step 1: Initial load, verify ID, show edit options
  async (ctx) => {
    const serialId = (ctx.scene.state as { serialId?: number }).serialId;
    if (!serialId) {
      await ctx.reply('❌ Serial ID topilmadi.');
      return ctx.scene.leave();
    }

    (ctx.wizard.state as any).serialId = serialId;

    try {
      const serial = await serialService.getSerialById(serialId);
      if (!serial) {
        await ctx.reply('❌ Serial topilmadi.');
        return ctx.scene.leave();
      }

      const text = `✏️ <b>Serialni tahrirlash</b>\n\n` +
        `📌 Nomi: <b>${serial.title}</b>\n` +
        `🆔 ID: <code>${serial.id}</code>\n` +
        `🎬 Qismlar: <b>${serial.totalEpisodes} ta</b>\n` +
        `📝 Tavsif: <i>${serial.description || 'Kiritilmagan'}</i>\n\n` +
        `Qaysi ma'lumotni tahrir qilmoqchisiz?`;

      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [
            Markup.button.callback('📝 Nomi', 'edit_serial_field:title'),
            Markup.button.callback('🖼 Poster', 'edit_serial_field:poster')
          ],
          [
            Markup.button.callback('📖 Tavsif', 'edit_serial_field:description'),
            Markup.button.callback('🎥 Qism videosi', 'edit_serial_field:episode_video')
          ],
          [Markup.button.callback('❌ Bekor qilish', 'edit_serial:cancel')],
        ]),
      });
      return ctx.wizard.next();
    } catch (err) {
      logger.error('Load serial for edit failed:', err);
      await ctx.reply('❌ Serialni yuklashda xatolik yuz berdi.');
      return ctx.scene.leave();
    }
  },

  // Step 2: Receive new values and update DB
  async (ctx) => {
    const state = ctx.wizard.state as {
      serialId: number;
      editField?: 'title' | 'poster' | 'description' | 'episode_number' | 'episode_video';
      episodeNumber?: number;
    };

    const msg = ctx.message;
    if (!msg) return;

    const field = state.editField;
    if (!field) {
      await ctx.reply('👆 Iltimos, yuqoridagi tugmalardan birini tanlang.');
      return;
    }

    const serialId = state.serialId;

    // 1. Poster Update
    if (field === 'poster') {
      if (!('photo' in msg)) {
        await ctx.reply('❌ Iltimos, poster rasmini yuboring.');
        return;
      }
      const photo = msg.photo[msg.photo.length - 1];
      try {
        await prisma.serial.update({
          where: { id: serialId },
          data: { posterFileId: photo.file_id },
        });
        await cache.del(`serial:${serialId}`);
        await ctx.reply('✅ Serial posteri muvaffaqiyatli yangilandi!');
      } catch (err) {
        logger.error('Update serial poster failed:', err);
        await ctx.reply('❌ Xatolik: Poster yangilanmadi.');
      }
      return ctx.scene.leave();
    }

    // 2. Episode Number Input
    if (field === 'episode_number') {
      if (!('text' in msg)) {
        await ctx.reply('❌ Iltimos, qism raqamini yuboring.');
        return;
      }
      const epNum = parseInt(msg.text.trim());
      if (isNaN(epNum)) {
        await ctx.reply('❌ Noto\'g\'ri qism raqami. Raqam kiriting.');
        return;
      }

      try {
        const episode = await prisma.serialEpisode.findUnique({
          where: { serialId_episodeNumber: { serialId, episodeNumber: epNum } }
        });

        if (!episode) {
          await ctx.reply(`❌ Ushbu serialda <b>${epNum}-qism</b> mavjud emas.`, { parse_mode: 'HTML' });
          return ctx.scene.leave();
        }

        state.episodeNumber = epNum;
        state.editField = 'episode_video';
        await ctx.reply(`🎥 Yangi video faylini yuboring (Qism: ${epNum}):`);
        return; // stay in the scene waiting for video
      } catch (err) {
        logger.error('Find episode for edit failed:', err);
        await ctx.reply('❌ Xatolik yuz berdi.');
        return ctx.scene.leave();
      }
    }

    // 3. Episode Video Update
    if (field === 'episode_video') {
      if (!('video' in msg)) {
        await ctx.reply('❌ Iltimos, qism videosini yuboring.');
        return;
      }
      const epNum = state.episodeNumber;
      if (!epNum) {
        await ctx.reply('❌ Tizim xatosi. Qism raqami topilmadi.');
        return ctx.scene.leave();
      }

      try {
        const config = (await import('../../config')).config;
        const forwarded = await ctx.telegram.forwardMessage(
          config.channel.serialStorageId,
          ctx.chat!.id,
          msg.message_id
        );

        await prisma.serialEpisode.update({
          where: { serialId_episodeNumber: { serialId, episodeNumber: epNum } },
          data: {
            videoFileId: msg.video.file_id,
            channelMessageId: forwarded.message_id,
            duration: msg.video.duration,
          }
        });

        await cache.del(`serial:${serialId}`);
        await ctx.reply(`✅ <b>${epNum}-qism videosi</b> muvaffaqiyatli o'zgartirildi!`, { parse_mode: 'HTML' });
      } catch (err) {
        logger.error('Update episode video failed:', err);
        await ctx.reply('❌ Xatolik: Video yangilanmadi.');
      }
      return ctx.scene.leave();
    }

    // 4. Text Fields Update (Title, Description)
    if ('text' in msg) {
      let dataUpdate = {};
      if (field === 'title') {
        dataUpdate = { title: msg.text };
      } else if (field === 'description') {
        dataUpdate = { description: msg.text };
      }

      if (Object.keys(dataUpdate).length > 0) {
        try {
          await prisma.serial.update({
            where: { id: serialId },
            data: dataUpdate,
          });
          await cache.del(`serial:${serialId}`);
          await cache.del('serials:all');
          await ctx.reply(`✅ Serial <b>${field === 'title' ? 'nomi' : 'tavsifi'}</b> muvaffaqiyatli yangilandi!`, { parse_mode: 'HTML' });
        } catch (err) {
          logger.error('Update serial fields failed:', err);
          await ctx.reply('❌ Xatolik: Sozlama yangilanmadi.');
        }
      }
      return ctx.scene.leave();
    }
  }
);

// Action callbacks
editSerialScene.action(/^edit_serial_field:(.+)$/, async (ctx) => {
  const field = ctx.match[1] as any;
  const state = ctx.wizard.state as { movieId: number; editField?: string };
  state.editField = field;

  if (field === 'episode_video') {
    state.editField = 'episode_number';
    await ctx.editMessageText('🎥 O\'zgartirmoqchi bo\'lgan qism raqamini kiriting (masalan: 1):');
    await ctx.answerCbQuery();
    return;
  }

  const prompts: Record<string, string> = {
    title: '📝 Yangi nomni kiriting:',
    description: '📖 Yangi tavsifni kiriting:',
    poster: '🖼 Yangi poster rasmini yuboring:',
  };

  await ctx.editMessageText(prompts[field] || 'Yangi qiymat kiriting:');
  await ctx.answerCbQuery();
});

editSerialScene.action('edit_serial:cancel', async (ctx) => {
  try {
    await ctx.deleteMessage().catch(() => {});
    await ctx.reply('❌ Tahrirlash bekor qilindi.', Keyboards.adminMenu());
  } catch {
    await ctx.reply('❌ Tahrirlash bekor qilindi.', Keyboards.adminMenu());
  }
  await ctx.scene.leave();
  await ctx.answerCbQuery().catch(() => {});
});

// Scene-level text cancel listener
editSerialScene.hears(['/cancel', 'cancel', 'bekor qilish', 'orqaga', '/start', '🔙 Asosiy menyu'], async (ctx) => {
  await ctx.reply('❌ Tahrirlash bekor qilindi.', Keyboards.adminMenu());
  await ctx.scene.leave();
});
