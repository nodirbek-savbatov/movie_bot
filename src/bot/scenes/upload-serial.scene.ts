// src/bot/scenes/upload-serial.scene.ts
import { Scenes, Markup } from 'telegraf';
import { serialService } from '../../services/serial.service';
import { logger } from '../../utils/logger';
import { Keyboards } from '../../utils/keyboards';

type WCtx = Scenes.WizardContext;

const SCENE_ID = 'upload_serial';

interface SerialData {
  posterFileId?: string;
  title?: string;
  description?: string;
}

function getData(ctx: WCtx): SerialData {
  return (ctx.wizard.state as { serialData?: SerialData }).serialData || {};
}

function setData(ctx: WCtx, data: Partial<SerialData>): void {
  const state = ctx.wizard.state as { serialData?: SerialData };
  state.serialData = { ...getData(ctx), ...data };
}

export const uploadSerialScene = new Scenes.WizardScene<WCtx>(
  SCENE_ID,

  // Step 1: Request Title
  async (ctx) => {
    (ctx.wizard.state as { serialData: SerialData }).serialData = {};
    await ctx.reply(
      '📺 <b>Serial Yuklash</b>\n\n<b>Bosqich 1/4:</b> Serial nomini kiriting.',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'cancel_upload')]]),
      }
    );
    return ctx.wizard.next();
  },

  // Step 2: Receive Title → Ask for Poster
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('text' in msg)) {
      await ctx.reply('❌ Iltimos, serial nomini matn ko\'rinishida kiriting.');
      return;
    }

    setData(ctx, { title: msg.text });
    await ctx.reply(
      `✅ Nom saqlandi: <b>${msg.text}</b>\n\n<b>Bosqich 2/4:</b> Serial uchun poster rasm yuboring.`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'cancel_upload')]]),
      }
    );
    return ctx.wizard.next();
  },

  // Step 3: Receive Poster → Ask for Description
  async (ctx) => {
    const msg = ctx.message;
    if (!msg || !('photo' in msg)) {
      await ctx.reply('❌ Iltimos, poster rasm yuboring.');
      return;
    }

    const photo = msg.photo[msg.photo.length - 1];
    setData(ctx, { posterFileId: photo.file_id });

    await ctx.reply(
      '✅ Poster saqlandi!\n\n<b>Bosqich 3/4:</b> Serial tavsifini kiriting (yoki /skip bosing).',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'cancel_upload')]]),
      }
    );
    return ctx.wizard.next();
  },

  // Step 4: Receive Description → Ask for Episode 1 Video
  async (ctx) => {
    const msg = ctx.message;
    if (msg && 'text' in msg && msg.text !== '/skip') {
      setData(ctx, { description: msg.text });
    }

    await ctx.reply(
      '✅ Tavsif saqlandi!\n\n<b>Bosqich 4/4:</b> 1-qism videosini yuboring (yoki /skip bosing).',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'cancel_upload')]]),
      }
    );
    return ctx.wizard.next();
  },

  // Step 5: Receive Episode 1 Video → Save Serial and Episode
  async (ctx) => {
    const msg = ctx.message;
    const serialData = getData(ctx);
    let videoFileId: string | undefined;
    let channelMessageId: number | undefined;
    let duration: number | undefined;

    if (msg && 'video' in msg) {
      videoFileId = msg.video.file_id;
      duration = msg.video.duration;

      // Forward video to storage channel
      try {
        const config = (await import('../../config')).config;
        const forwarded = await ctx.telegram.forwardMessage(
          config.channel.serialStorageId,
          ctx.chat!.id,
          msg.message_id
        );
        channelMessageId = forwarded.message_id;
      } catch (err) {
        logger.error('Forwarding episode 1 video failed:', err);
      }
    }

    try {
      // 1. Create Serial
      const serial = await serialService.createSerial({
        title: serialData.title,
        description: serialData.description,
        posterFileId: serialData.posterFileId,
      });

      // 2. Add first episode if video was provided
      let epMsg = '';
      if (videoFileId) {
        const episode = await serialService.addEpisode(serial.id, {
          title: '1-qism',
          videoFileId,
          channelMessageId,
          duration,
        });
        epMsg = `🎥 <b>1-qism videosi ham saqlandi!</b>\n`;
      }

      // 3. Auto-publish
      await serialService.publishSerial(serial.id);

      await ctx.reply(
        `✅ <b>Serial muvaffaqiyatli yuklandi!</b>\n\n` +
        `📺 <b>${serial.title}</b>\n` +
        `ID: <code>${serial.id}</code>\n` +
        `${epMsg}\n` +
        `Amalni tanlang:`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('➕ Yana qism qo\'shish', `add_episode:${serial.id}`)],
            [Markup.button.callback('🔙 Seriallar boshqaruvi', 'admin_serials:menu')],
          ]),
        }
      );
    } catch (err) {
      logger.error('Serial upload completion error:', err);
      await ctx.reply('❌ Xato: Serial yuklashda muammo yuz berdi.');
    }

    await ctx.scene.leave();
  }
);

uploadSerialScene.action('cancel_upload', async (ctx) => {
  try {
    await ctx.deleteMessage().catch(() => {});
    await ctx.reply('❌ Serial yuklash bekor qilindi.', Keyboards.adminMenu());
  } catch {
    await ctx.reply('❌ Serial yuklash bekor qilindi.', Keyboards.adminMenu());
  }
  await ctx.scene.leave();
  await ctx.answerCbQuery().catch(() => {});
});

uploadSerialScene.hears(['/cancel', 'cancel', 'bekor qilish', 'orqaga', '/start', '🔙 Asosiy menyu'], async (ctx) => {
  await ctx.reply('❌ Serial yuklash bekor qilindi.', Keyboards.adminMenu());
  await ctx.scene.leave();
});
