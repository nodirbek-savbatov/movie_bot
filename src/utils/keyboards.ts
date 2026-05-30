// src/utils/keyboards.ts
import { Markup } from 'telegraf';
import { MovieWithGenres } from '../types';
import { Genre } from '@prisma/client';

export const Keyboards = {
  // ─── Asosiy menyu ─────────────────────────────────────────────────────────
  mainMenu() {
    return Markup.keyboard([
      ['🔍 Kino qidirish', '🔥 Trendlar'],
      ['🎲 Tasodifiy kino', '🎬 Janrlar'],
      ['🎞 Shorts', '📈 Ko\'p ko\'rilgan'],
      ['🕓 Yangi qo\'shilgan', '❤️ Sevimlilar'],
    ]).resize();
  },

  adminMenu() {
    return Markup.keyboard([
      ['➕ Kino qo\'shish', '📺 Seriallar boshqaruvi'],
      ['🎬 Kinolar ro\'yxati', '✏️ Kinoni tahrirlash'],
      ['🗑 Kinoni o\'chirish'],
      ['📊 Statistika', '🎬 Janrlarni boshqarish'],
      ['🎞 Short qo\'shish', '📢 Xabar yuborish'],
      ['👑 Admin qo\'shish', '📝 Majburiy obuna'],
      ['🔄 Trend yangilash'],
      ['🔙 Asosiy menyu'],
    ]).resize();
  },

  // ─── Kino sahifasi ────────────────────────────────────────────────────────
  movieActions(movieId: number, isFavorite: boolean) {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback('▶️ Kinoni ko\'rish', `watch:${movieId}`),
        Markup.button.callback(isFavorite ? '💔 Sevimlilardan chiqarish' : '❤️ Saqlash', `${isFavorite ? 'unsave' : 'save'}:${movieId}`),
      ],
      [
        Markup.button.callback('🎲 O\'xshash tasodifiy', `random_similar:${movieId}`),
        Markup.button.callback('🎬 O\'xshash kinolar', `similar:${movieId}`),
      ],
      [
        Markup.button.callback('🔥 Trendlar', 'trending'),
        Markup.button.callback('🔙 Orqaga', 'main_menu'),
      ],
    ]);
  },

  // ─── Kanal posti (BOT ga o'tadi, telegram.org EMS) ────────────────────────
  channelPost(movieId: number, botUsername: string) {
    const cleanUsername = botUsername.replace('@', '');
    return Markup.inlineKeyboard([
      [
        Markup.button.url('▶️ Kinoni ko\'rish', `https://t.me/${cleanUsername}?start=movie_${movieId}`),
        Markup.button.url('🔥 Trendlar', `https://t.me/${cleanUsername}?start=trending`),
      ],
      [
        Markup.button.url('🎲 Tasodifiy', `https://t.me/${cleanUsername}?start=random`),
        Markup.button.url('🎞 Shorts', `https://t.me/${cleanUsername}?start=shorts`),
      ],
    ]);
  },

  publicMoviePost(movieId: number, botUsername: string) {
    const cleanUsername = botUsername.replace('@', '');
    return Markup.inlineKeyboard([
      [Markup.button.url('Tomosha qilish', `https://t.me/${cleanUsername}?start=movie_${movieId}`)],
    ]);
  },

  adminMovieManage(movieId: number) {
    return Markup.inlineKeyboard([
      [Markup.button.callback('Asosiy kanalga yuborish', `admin:send_main:${movieId}`)],
      [
        Markup.button.callback('Tahrirlash', `admin:edit_movie:${movieId}`),
        Markup.button.callback('O\'chirish', `admin:delete:${movieId}`),
      ],
      [Markup.button.callback('Bekor qilish', 'admin:cancel')],
    ]);
  },

  // ─── Shorts ───────────────────────────────────────────────────────────────
  shorts(shortId: number, movieId: number) {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback('⬅️ Oldingi', `short:prev:${shortId}`),
        Markup.button.callback('🎬 To\'liq kino', `short:movie:${movieId}`),
        Markup.button.callback('➡️ Keyingi', `short:next:${shortId}`),
      ],
      [
        Markup.button.callback('❤️ Layk', `short:like:${shortId}`),
        Markup.button.callback('🔥 Trendlar', 'trending'),
        Markup.button.callback('🎲 Tasodifiy', 'random'),
      ],
    ]);
  },

  // ─── Janrlar ──────────────────────────────────────────────────────────────
  genreList(genres: Genre[], page = 0, columns = 2) {
    const rows: ReturnType<typeof Markup.button.callback>[][] = [];
    for (let i = 0; i < genres.length; i += columns) {
      const row = genres.slice(i, i + columns).map((g) =>
        Markup.button.callback(g.name, `genre:${g.id}:0`)
      );
      rows.push(row);
    }
    rows.push([Markup.button.callback('🔙 Orqaga', 'main_menu')]);
    return Markup.inlineKeyboard(rows);
  },

  // ─── Kino ro'yxati ────────────────────────────────────────────────────────
  movieList(movies: MovieWithGenres[], prefix: string, page = 0, hasMore = false) {
    const rows = movies.map((m) => [
      Markup.button.callback(`🎬 ${m.title} (${m.year || '?'})`, `movie:${m.id}`),
    ]);
    const nav: ReturnType<typeof Markup.button.callback>[] = [];
    if (page > 0) nav.push(Markup.button.callback('◀️ Oldingi', `${prefix}:${page - 1}`));
    if (hasMore) nav.push(Markup.button.callback('Keyingi ▶️', `${prefix}:${page + 1}`));
    if (nav.length > 0) rows.push(nav);
    rows.push([Markup.button.callback('🔙 Orqaga', 'main_menu')]);
    return Markup.inlineKeyboard(rows);
  },

  // ─── Admin kino amallar ───────────────────────────────────────────────────
  adminMovieActions(movieId: number) {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback('✅ Nashr etish', `admin:publish:${movieId}`),
        Markup.button.callback('🗑 O\'chirish', `admin:delete:${movieId}`),
      ],
      [Markup.button.callback('🔙 Bekor qilish', 'admin:cancel')],
    ]);
  },

  // ─── Janr tanlash (multi-select) ──────────────────────────────────────────
  genreSelector(genres: Genre[], selected: number[]) {
    const rows = [];
    for (let i = 0; i < genres.length; i += 2) {
      const row = genres.slice(i, i + 2).map((g) => {
        const isSelected = selected.includes(g.id);
        return Markup.button.callback(
          `${isSelected ? '✅' : '○'} ${g.name}`,
          `select_genre:${g.id}`
        );
      });
      rows.push(row);
    }
    rows.push([Markup.button.callback('✅ Tayyor', 'genres_done')]);
    return Markup.inlineKeyboard(rows);
  },

  // ─── Kanaldan chiqib ketganlarga ──────────────────────────────────────────
  reEngageLeft(movieId: number, botUsername: string) {
    const cleanUsername = botUsername.replace('@', '');
    return Markup.inlineKeyboard([
      [Markup.button.url('▶️ Kinoni ko\'rish', `https://t.me/${cleanUsername}?start=movie_${movieId}`)],
      [Markup.button.url('🎬 Botga o\'tish', `https://t.me/${cleanUsername}`)],
    ]);
  },

  // ─── Admin-user chat tugmasi ──────────────────────────────────────────────
  adminUserChat(userId: bigint) {
    return Markup.inlineKeyboard([
      [Markup.button.url('💬 Foydalanuvchi bilan chat', `tg://user?id=${userId}`)],
    ]);
  },

  // ─── Broadcast jarayon ────────────────────────────────────────────────────
  broadcastProgress(sent: number, total: number, failed: number) {
    const percent = Math.round((sent / total) * 100);
    const bar = '█'.repeat(Math.floor(percent / 10)) + '░'.repeat(10 - Math.floor(percent / 10));
    return `📢 <b>Xabar yuborish jarayoni</b>\n\n${bar} ${percent}%\n\n✅ Yuborildi: ${sent}\n❌ Xato: ${failed}\n📊 Jami: ${total}`;
  },

  // ─── Seriallar boshqaruvi menyusi ──────────────────────────────────────────
  serialManagementMenu() {
    return Markup.inlineKeyboard([
      [Markup.button.callback('➕ Yangi serial yaratish', 'admin_serials:add_new')],
      [Markup.button.callback('📚 Seriallar ro\'yxati', 'admin_serials:list:0')],
      [Markup.button.callback('🔙 Admin panelga qaytish', 'admin:back')],
    ]);
  },

  // ─── Admin seriallar ro'yxati (Pagenation bilan, chalkashmaslik uchun prefiks: admin_serials:list) ─────────────────
  adminSerialList(serials: any[], page = 0, hasMore = false) {
    const rows = serials.map((s) => [
      Markup.button.callback(`📺 ${s.title} (${s.totalEpisodes} qism)`, `admin_serials:details:${s.id}`),
    ]);
    const nav = [];
    if (page > 0) nav.push(Markup.button.callback('◀️ Oldingi', `admin_serials:list:${page - 1}`));
    if (hasMore) nav.push(Markup.button.callback('Keyingi ▶️', `admin_serials:list:${page + 1}`));
    if (nav.length > 0) rows.push(nav);
    rows.push([Markup.button.callback('🔙 Orqaga', 'admin_serials:menu')]);
    return Markup.inlineKeyboard(rows);
  },

  // ─── Admin serial detallari ────────────────────────────────────────────────
  adminSerialDetails(serialId: number) {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback('➕ Qism qo\'shish', `add_episode:${serialId}`),
        Markup.button.callback('✏️ Tahrirlash', `admin_serials:edit:${serialId}`),
      ],
      [Markup.button.callback('🗑 Serialni o\'chirish', `admin_serials:delete:${serialId}`)],
      [Markup.button.callback('🔙 Seriallar ro\'yxatiga qaytish', 'admin_serials:list:0')],
    ]);
  },
};
