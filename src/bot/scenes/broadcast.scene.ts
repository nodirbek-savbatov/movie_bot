// src/bot/scenes/broadcast.scene.ts
import { Scenes, Markup } from 'telegraf';
import { scheduleBroadcast } from '../../workers/broadcast.worker';
import { Keyboards } from '../../utils/keyboards';
import { logger } from '../../utils/logger';
import Bull from 'bull';

let broadcastQueue: Bull.Queue | null = null;
export function setBroadcastQueue(q: Bull.Queue) { broadcastQueue = q; }

export const broadcastScene = new Scenes.WizardScene(
  'broadcast',

  // Step 0: Xabar so'rash
  async (ctx: any) => {
    ctx.wizard.state.bc = {};
    await ctx.reply(
      '📢 <b>Xabar yuborish</b>\n\nYubormoqchi bo\'lgan xabaringizni yozing.\nRasm yoki video ham yuborishingiz mumkin.\n\n<i>Barcha foydalanuvchilarga yuboriladi</i>',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'bc:cancel')]]),
      }
    );
    return ctx.wizard.next();
  },

  // Step 1: Xabarni qabul qilish
  async (ctx: any) => {
    const msg = ctx.message;
    if (!msg) return;

    if ('text' in msg) {
      ctx.wizard.state.bc = { message: msg.text };
    } else if ('photo' in msg) {
      ctx.wizard.state.bc = {
        message: msg.caption || '',
        mediaFileId: msg.photo[msg.photo.length - 1].file_id,
        mediaType: 'photo',
      };
    } else if ('video' in msg) {
      ctx.wizard.state.bc = {
        message: msg.caption || '',
        mediaFileId: msg.video.file_id,
        mediaType: 'video',
      };
    } else {
      await ctx.reply('❌ Matn, rasm yoki video yuboring.');
      return;
    }

    const data = ctx.wizard.state.bc;
    const preview =
      `📋 <b>Ko'rib chiqish</b>\n\n` +
      `📝 Xabar: ${data.message?.slice(0, 200) || '(yo\'q)'}\n` +
      (data.mediaType ? `🖼 Media: ${data.mediaType}\n` : '') +
      `\n⚠️ Barcha foydalanuvchilarga yuboriladi. Tasdiqlaysizmi?`;

    await ctx.reply(preview, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Yuborish', 'bc:confirm'),
          Markup.button.callback('❌ Bekor qilish', 'bc:cancel'),
        ],
      ]),
    });
    return ctx.wizard.next();
  },

  async (ctx: any) => {
    await ctx.reply('👆 Iltimos, yuqoridagi tugmalardan birini bosing.');
  }
);

broadcastScene.action('bc:confirm', async (ctx: any) => {
  const data = ctx.wizard.state.bc;
  if (!data?.message && !data?.mediaFileId) {
    await ctx.editMessageText('❌ Yuborish uchun matn yo\'q.');
    await ctx.scene.leave();
    return;
  }
  if (!broadcastQueue) {
    await ctx.editMessageText('❌ Broadcast tizimi ishlamayapti.');
    await ctx.scene.leave();
    return;
  }

  try {
    await ctx.editMessageText('⏳ Yuborish boshlanmoqda...');
    const result = await scheduleBroadcast(broadcastQueue, data, ctx.chat.id);
    logger.info(`Broadcast started: ${result.queued} users`);
  } catch (err) {
    logger.error('Broadcast error:', err);
    await ctx.reply('❌ Xabar yuborishda xato yuz berdi.');
  }

  await ctx.scene.leave();
  await ctx.reply('👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery();
});

broadcastScene.action('bc:cancel', async (ctx: any) => {
  await ctx.deleteMessage().catch(() => {});
  await ctx.scene.leave();
  await ctx.reply('❌ Bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.answerCbQuery().catch(() => {});
});

broadcastScene.hears(['/cancel', 'cancel', 'bekor qilish', 'orqaga', '/start', '🔙 Asosiy menyu'], async (ctx: any) => {
  await ctx.reply('❌ Bekor qilindi.\n\n👑 Admin Panel', Keyboards.adminMenu());
  await ctx.scene.leave();
});
