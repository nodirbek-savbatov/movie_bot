// src/bot/middlewares/auth.middleware.ts
import { BotContext } from '../../types';
import { userService } from '../../services/user.service';
import { requiredChannelService } from '../../services/required-channel.service';
import { logger } from '../../utils/logger';

export async function authMiddleware(ctx: BotContext, next: () => Promise<void>) {
  if (!ctx.from) {
    return next();
  }

  try {
    const user = await userService.getOrCreate(ctx.from);

    if (user.isBanned) {
      await ctx.reply('❌ Sizning akkauntingiz bloklangan.');
      return; // next() chaqirmaymiz
    }

    ctx.dbUser = user;
    if (ctx.session) {
      (ctx.session as any).userId = user.id.toString();
    }

    if (!user.isAdmin && !isSubscriptionCheck(ctx)) {
      const missingChannels = await requiredChannelService.getMissingChannels(ctx.telegram, ctx.from.id);
      if (missingChannels.length > 0) {
        await ctx.reply(
          'Botdan foydalanish uchun quyidagi kanallarga obuna bo\'ling va "Tekshirish" tugmasini bosing.',
          requiredChannelService.subscriptionKeyboard(missingChannels)
        );
        return;
      }
    }

    return next();
  } catch (err) {
    logger.error('Auth middleware error:', err);
    return next();
  }
}

export async function adminMiddleware(ctx: BotContext, next: () => Promise<void>) {
  if (!ctx.from) return;

  const isAdmin = await userService.isAdmin(BigInt(ctx.from.id));
  if (!isAdmin) {
    await ctx.reply('❌ Bu buyruq faqat adminlar uchun.');
    return;
  }

  return next();
}

function isSubscriptionCheck(ctx: BotContext): boolean {
  const callbackQuery = 'callback_query' in ctx.update ? ctx.update.callback_query : undefined;
  return !!callbackQuery && 'data' in callbackQuery && callbackQuery.data.startsWith('subscription:');
}
