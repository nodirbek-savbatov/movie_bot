// src/bot/middlewares/rate-limit.middleware.ts
import { BotContext } from '../../types';
import { cache } from '../../services/cache.service';

export function createRateLimiter(limit: number, windowSec: number) {
  return async function rateLimitMiddleware(ctx: BotContext, next: () => Promise<void>) {
    if (!ctx.from) return next();

    const key = `rl:${ctx.from.id}`;
    const allowed = await cache.checkRateLimit(key, limit, windowSec);

    if (!allowed) {
      await ctx.answerCbQuery?.('⏳ Please slow down!').catch(() => {});
      return;
    }

    await next();
  };
}
