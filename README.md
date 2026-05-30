# 🎬 Telegram Movie Bot

A high-performance Telegram movie platform built with Node.js + TypeScript. Movies are stored in a Telegram channel — the bot never downloads or stores video files.

---

## Architecture Overview

```
User ─── Bot ─── Redis Cache ─── PostgreSQL
               │
               └── Telegram Storage Channel (CDN)
```

| Layer | Technology |
|---|---|
| Bot framework | Telegraf v4 |
| Language | TypeScript / Node.js 20 |
| Database | PostgreSQL 16 + Prisma ORM |
| Cache | Redis 7 |
| Search | PostgreSQL Full-Text Search + pg_trgm |
| Queue | Bull (Redis-backed) |
| Deployment | Docker Compose |

---

## Features

### User Features
- 🔍 **Smart Search** — full-text + fuzzy + transliteration (Uz/Ru/En)
- 🔥 **Trending** — weighted score algorithm (not just view counts)
- 🎲 **Random Movie** — fast, no `ORDER BY RANDOM()`
- 🎬 **Genres** — dynamic, admin-managed
- 🎞 **Shorts Feed** — simulated TikTok-style navigation
- 📈 **Most Viewed** — cached rankings
- 🕓 **Latest Added** — newest movies first
- ❤️ **Favorites** — per-user saved movies
- 🔗 **Inline Mode** — search directly in any chat
- 🎯 **Recommendations** — based on watch history + genres

### Admin Features
- ➕ **Upload Movie** — 11-step guided wizard (FSM)
- 📢 **Broadcast** — rate-limited mass messages via queue
- 📊 **Statistics** — real-time usage dashboard
- 🎬 **Genre Management** — add/edit/disable genres
- 🎞 **Add Shorts** — link short clips to movies
- 🔥 **Trending Reset** — manual cache invalidation

### Performance
- All movie sends use `copyMessage` — zero re-uploads
- Redis caches: trending (5min), movies (1hr), genres (24hr)
- Async view counting — never blocks responses
- pg_trgm trigram index for fuzzy search
- Bull queue for Telegram flood control
- Cron jobs update trending scores every 5 minutes

---

## Quick Start

### 1. Prerequisites

- Node.js 20+
- Docker + Docker Compose
- A Telegram bot token from [@BotFather](https://t.me/BotFather)
- A Telegram channel where the bot is admin

### 2. Setup

```bash
git clone <repo>
cd telegram-movie-bot
chmod +x scripts/setup.sh
./scripts/setup.sh
```

### 3. Configure `.env`

```env
BOT_TOKEN=your_bot_token_here
BOT_USERNAME=your_bot_username_without_@
ADMIN_IDS=your_telegram_user_id
STORAGE_CHANNEL_ID=-1001234567890
DATABASE_URL=postgresql://postgres:password@localhost:5432/moviebot
REDIS_URL=redis://localhost:6379
```

**Getting your IDs:**
- Bot token: [@BotFather](https://t.me/BotFather) → `/newbot`
- Your user ID: [@userinfobot](https://t.me/userinfobot)
- Channel ID: Forward a message from the channel to [@userinfobot](https://t.me/userinfobot)

### 4. Run

```bash
# Development (hot reload)
npm run dev

# Production (Docker)
docker-compose up -d

# Production (manual)
npm run build && npm start
```

---

## Bot Setup Checklist

1. **Create bot** via @BotFather
2. **Enable inline mode**: BotFather → `/setinline`
3. **Create storage channel** (private recommended)
4. **Add bot as admin** in channel with "Post Messages" permission
5. **Set your user ID** in `ADMIN_IDS`
6. **Start bot** and send `/admin` to access admin panel

---

## Database Schema

```
users          — Telegram users, admin flags
movies         — Movie metadata + Telegram file_ids
genres         — Dynamic genre list
movie_genres   — Many-to-many join
shorts         — Short clips linked to movies
user_history   — Watch history per user
favorites      — Saved movies per user
analytics      — Event tracking (views, searches, etc.)
trending_cache — Pre-computed trending ranks
shorts_interactions — Likes, shares, CTR
referrals      — Referral tracking
bot_states     — FSM state storage
```

---

## Trending Algorithm

```
trend_score = (views_24h × 3) + (views_7d × 2) + saves + shares
```

Updated every 5 minutes by cron. Cached in Redis for 5 minutes.

---

## Shorts Ranking

```
rank_score = (replays × 2) + (shares × 3) + (full_watch_rate × 5)
```

Updated every 15 minutes.

---

## Search Implementation

Uses PostgreSQL full-text search + trigram similarity:

1. **Primary**: `tsvector` with weighted fields (title=A, tags=B, description=C)
2. **Fallback**: `pg_trgm` similarity for fuzzy/typo matching
3. **ILIKE**: Simple substring match as final fallback
4. **Transliteration**: Cyrillic → Latin mapping for cross-script search

---

## Deep Links

| Link | Action |
|---|---|
| `?start=movie_123` | Open movie ID 123 |
| `?start=trending` | Show trending list |
| `?start=random` | Get random movie |
| `?start=shorts` | Open shorts feed |

---

## Movie Upload Flow (11 Steps)

```
1. Video file    → forwarded to storage channel (file_id saved)
2. Poster photo  → saved as file_id
3. Title         → movie name
4. Original title → optional
5. Genres        → multi-select buttons
6. Year          → release year
7. Duration      → in minutes
8. Country       → origin country
9. Description   → synopsis (optional)
10. Tags         → comma-separated
11. Preview + Confirm → published to channel
```

---

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `BOT_TOKEN` | Telegram bot token | required |
| `BOT_USERNAME` | Bot username (no @) | required |
| `ADMIN_IDS` | Comma-separated admin user IDs | required |
| `STORAGE_CHANNEL_ID` | Channel ID for video storage | required |
| `DATABASE_URL` | PostgreSQL connection URL | required |
| `REDIS_URL` | Redis connection URL | `redis://localhost:6379` |
| `CACHE_TTL_TRENDING` | Trending cache TTL (seconds) | `300` |
| `CACHE_TTL_MOVIE` | Movie cache TTL (seconds) | `3600` |
| `PAGE_SIZE` | Movies per page | `10` |
| `WEBHOOK_URL` | Webhook URL (empty = polling) | — |

---

## Project Structure

```
src/
├── index.ts                    # Entry point
├── config/index.ts             # Env config
├── types/index.ts              # TypeScript types
├── bot/
│   ├── bot.ts                  # Telegraf setup
│   ├── handlers/
│   │   ├── commands.handler.ts # /start, deep links
│   │   ├── messages.handler.ts # Text button handlers
│   │   ├── callbacks.handler.ts# Inline button handlers
│   │   └── inline.handler.ts   # Inline query search
│   ├── middlewares/
│   │   ├── auth.middleware.ts  # User auth + admin check
│   │   └── rate-limit.middleware.ts
│   └── scenes/
│       └── upload-movie.scene.ts # 11-step upload wizard
├── services/
│   ├── movie.service.ts        # Core movie logic
│   ├── shorts.service.ts       # Shorts feed logic
│   ├── genre.service.ts        # Genre management
│   ├── user.service.ts         # User management
│   ├── analytics.service.ts    # Stats + trending
│   ├── cache.service.ts        # Redis wrapper
│   └── database.service.ts     # Prisma wrapper
├── utils/
│   ├── keyboards.ts            # All inline keyboards
│   └── logger.ts               # Winston logger
└── workers/
    ├── broadcast.worker.ts     # Bull broadcast queue
    └── cron.worker.ts          # Scheduled jobs
prisma/
├── schema.prisma               # DB models
└── migrations/
    └── 001_search_setup.sql    # pg_trgm + FTS setup
docker/
└── Dockerfile
docker-compose.yml
```

---

## License

MIT
