// src/bot/bot.ts
import { Telegraf, Scenes, session } from 'telegraf';
import { BotContext } from '../types';
import { authMiddleware } from './middlewares/auth.middleware';
import { createRateLimiter } from './middlewares/rate-limit.middleware';
import { registerCommandHandlers } from './handlers/commands.handler';
import { registerMessageHandlers } from './handlers/messages.handler';
import { registerCallbackHandlers } from './handlers/callbacks.handler';
import { registerInlineHandler } from './handlers/inline.handler';
import { registerAdminHandlers } from './handlers/admin.handler';
import { registerChannelHandlers } from './handlers/channel.handler';
import { uploadMovieScene } from './scenes/upload-movie.scene';
import { uploadSerialScene } from './scenes/upload-serial.scene';
import { editMovieScene } from './scenes/edit-movie.scene';
import { editSerialScene } from './scenes/edit-serial.scene';
import { deleteMovieScene } from './scenes/delete-movie.scene';
import { addShortsScene } from './scenes/add-shorts.scene';
import { broadcastScene, setBroadcastQueue } from './scenes/broadcast.scene';
import { createBroadcastQueue } from '../workers/broadcast.worker';
import { logger } from '../utils/logger';
import { config } from '../config';

export function createBot(): Telegraf<BotContext> {
  const bot = new Telegraf<BotContext>(config.bot.token);

  // ─── Broadcast queue ──────────────────────────────────────────────────────
  const broadcastQueue = createBroadcastQueue(bot);
  setBroadcastQueue(broadcastQueue);

  // ─── Stage / Scenes ───────────────────────────────────────────────────────
  const stage = new Scenes.Stage<BotContext>([
    uploadMovieScene as unknown as Scenes.WizardScene<BotContext>,
    uploadSerialScene as unknown as Scenes.WizardScene<BotContext>,
    editMovieScene as unknown as Scenes.WizardScene<BotContext>,
    editSerialScene as unknown as Scenes.WizardScene<BotContext>,
    deleteMovieScene as unknown as Scenes.WizardScene<BotContext>,
    addShortsScene as unknown as Scenes.WizardScene<BotContext>,
    broadcastScene as unknown as Scenes.WizardScene<BotContext>,
  ] as unknown as Scenes.BaseScene<BotContext>[]);

  // ─── Middlewares ──────────────────────────────────────────────────────────
  bot.use(session());
  bot.use(authMiddleware);
  bot.use(createRateLimiter(30, 10)); // 30 req per 10 sec
  bot.use(stage.middleware());

  // ─── Handlers ─────────────────────────────────────────────────────────────
  registerCommandHandlers(bot);
  registerAdminHandlers(bot);
  registerMessageHandlers(bot);
  registerCallbackHandlers(bot);
  registerInlineHandler(bot);
  registerChannelHandlers(bot);

  // ─── Error handler ────────────────────────────────────────────────────────
  bot.catch((err, ctx) => {
    logger.error(`Bot error for ${ctx.updateType}:`, err);
  });

  return bot;
}
