// src/services/movie.service.ts
import { prisma } from './database.service';
import { cache } from './cache.service';
import { config } from '../config';
import { MovieWithGenres, SearchResult, UploadMovieData } from '../types';
import { logger } from '../utils/logger';
import { analyticsService } from './analytics.service';

class MovieService {
  // ─── Fetch ───────────────────────────────────────────────────────────────

  async getMovieById(id: number): Promise<MovieWithGenres | null> {
    const cacheKey = `movie:${id}`;
    const cached = await cache.get<MovieWithGenres>(cacheKey);
    if (cached) return cached;

    const movie = await prisma.movie.findFirst({
      where: { id, isActive: true },
      include: {
        genres: { include: { genre: true } },
      },
    });

    if (movie) {
      await cache.set(cacheKey, movie, config.cache.ttlMovie);
    }
    return movie as MovieWithGenres | null;
  }

  async getTrending(limit = 20): Promise<MovieWithGenres[]> {
    const cacheKey = 'trending:list';
    const cached = await cache.get<MovieWithGenres[]>(cacheKey);
    if (cached) return cached;

    const movies = await prisma.movie.findMany({
      where: { isPublished: true, isActive: true },
      orderBy: { trendScore: 'desc' },
      take: limit,
      include: { genres: { include: { genre: true } } },
    });

    await cache.set(cacheKey, movies, config.cache.ttlTrending);
    return movies as MovieWithGenres[];
  }

  async getLatest(page = 0, limit = 10): Promise<MovieWithGenres[]> {
    const cacheKey = `latest:${page}`;
    const cached = await cache.get<MovieWithGenres[]>(cacheKey);
    if (cached) return cached;

    const movies = await prisma.movie.findMany({
      where: { isPublished: true, isActive: true },
      orderBy: { publishedAt: 'desc' },
      skip: page * limit,
      take: limit,
      include: { genres: { include: { genre: true } } },
    });

    await cache.set(cacheKey, movies, 120); // 2 min cache
    return movies as MovieWithGenres[];
  }

  async getMostViewed(page = 0, limit = 10): Promise<MovieWithGenres[]> {
    const cacheKey = `most_viewed:${page}`;
    const cached = await cache.get<MovieWithGenres[]>(cacheKey);
    if (cached) return cached;

    const movies = await prisma.movie.findMany({
      where: { isPublished: true, isActive: true },
      orderBy: { views: 'desc' },
      skip: page * limit,
      take: limit,
      include: { genres: { include: { genre: true } } },
    });

    await cache.set(cacheKey, movies, 300);
    return movies as MovieWithGenres[];
  }

  // Use pre-seeded random IDs approach instead of ORDER BY RANDOM()
  async getRandomMovie(excludeId?: number): Promise<MovieWithGenres | null> {
    const where = {
      isPublished: true,
      isActive: true,
      ...(excludeId && { id: { not: excludeId } }),
    };
    const cacheKey = excludeId ? `movies:count:exclude:${excludeId}` : 'movies:count';
    const count = await cache.get<number>(cacheKey);
    
    let totalCount = count;
    if (!totalCount) {
      totalCount = await prisma.movie.count({ where });
      await cache.set(cacheKey, totalCount, 300);
    }

    if (!totalCount || totalCount === 0) return null;

    const skip = Math.floor(Math.random() * totalCount);

    const movie = await prisma.movie.findFirst({
      where,
      skip,
      include: { genres: { include: { genre: true } } },
    });

    return (movie as MovieWithGenres | null) || null;
  }

  async getByGenre(genreId: number, page = 0, limit = 10): Promise<MovieWithGenres[]> {
    const cacheKey = `genre:${genreId}:${page}`;
    const cached = await cache.get<MovieWithGenres[]>(cacheKey);
    if (cached) return cached;

    const movies = await prisma.movie.findMany({
      where: {
        isPublished: true,
        isActive: true,
        genres: { some: { genreId } },
      },
      orderBy: { trendScore: 'desc' },
      skip: page * limit,
      take: limit,
      include: { genres: { include: { genre: true } } },
    });

    await cache.set(cacheKey, movies, 300);
    return movies as MovieWithGenres[];
  }

  // ─── Search ───────────────────────────────────────────────────────────────

async search(query: string, page = 0, limit = 10): Promise<SearchResult> {
  const cacheKey = `search:${query.toLowerCase()}:${page}`;
  const cached = await cache.get<SearchResult>(cacheKey);
  if (cached) return cached;

  const normalizedQuery = this.normalizeQuery(query);
  const searchPattern = `%${query}%`;

  // pg_trgm o'rnatilmagan — oddiy ILIKE + full-text search ishlatamiz
  const movies = await prisma.movie.findMany({
    where: {
      isPublished: true,
      isActive: true,
      OR: [
        { title: { contains: query, mode: 'insensitive' } },
        { originalTitle: { contains: query, mode: 'insensitive' } },
        { description: { contains: query, mode: 'insensitive' } },
        { tags: { hasSome: [query.toLowerCase()] } },
      ],
    },
    orderBy: { trendScore: 'desc' },
    skip: page * limit,
    take: limit,
    include: { genres: { include: { genre: true } } },
  });

  const total = await prisma.movie.count({
    where: {
      isPublished: true,
      isActive: true,
      OR: [
        { title: { contains: query, mode: 'insensitive' } },
        { originalTitle: { contains: query, mode: 'insensitive' } },
        { description: { contains: query, mode: 'insensitive' } },
        { tags: { hasSome: [query.toLowerCase()] } },
      ],
    },
  });

  const result: SearchResult = {
    movies: movies as MovieWithGenres[],
    total,
    page,
    hasMore: total > (page + 1) * limit,
  };

  await cache.set(cacheKey, result, 60);
  return result;
}

  private normalizeQuery(query: string): string {
    // Transliteration map: Cyrillic → Latin
    const map: Record<string, string> = {
      'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd',
      'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i',
      'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n',
      'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't',
      'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch',
      'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '',
      'э': 'e', 'ю': 'yu', 'я': 'ya',
    };
    return query.toLowerCase().replace(/[а-яё]/g, (ch) => map[ch] || ch);
  }

  // ─── CRUD ─────────────────────────────────────────────────────────────────

  async createMovie(data: UploadMovieData): Promise<MovieWithGenres> {
    const movie = await prisma.movie.create({
      data: {
        title: data.title!,
        originalTitle: data.originalTitle,
        year: data.year,
        duration: data.duration,
        country: data.country,
        description: data.description,
        posterFileId: data.posterFileId,
        videoFileId: data.videoFileId,
        channelMessageId: data.channelMessageId,
        tags: data.tags || [],
        isPublished: false,
      },
      include: { genres: { include: { genre: true } } },
    });

    if (data.genres && data.genres.length > 0) {
      await prisma.movieGenre.createMany({
        data: data.genres.map((genreId) => ({ movieId: movie.id, genreId })),
      });
    }

    // Invalidate caches
    await this.invalidateCaches();

    return this.getMovieById(movie.id) as Promise<MovieWithGenres>;
  }

  async publishMovie(movieId: number): Promise<void> {
    await prisma.movie.update({
      where: { id: movieId },
      data: {
        isPublished: true,
        publishedAt: new Date(),
      },
    });

    await cache.del(`movie:${movieId}`);
    await this.invalidateCaches();
  }

  async deleteMovie(movieId: number): Promise<void> {
    await prisma.movie.update({
      where: { id: movieId },
      data: { isActive: false },
    });

    await cache.del(`movie:${movieId}`);
    await this.invalidateCaches();
  }

  async incrementViews(movieId: number, userId: bigint): Promise<void> {
    // Async increment — don't await
    prisma.movie.update({
      where: { id: movieId },
      data: { views: { increment: 1 } },
    }).catch((err) => logger.error('View increment failed:', err));

    // Track in Redis for trending calculation
    const today = new Date().toISOString().split('T')[0];
    await cache.zincrby(`views:daily:${today}`, 1, movieId.toString());
    await cache.zincrby('views:weekly', 1, movieId.toString());

    // Record in analytics queue (fire-and-forget)
    analyticsService.track(userId, movieId, 'view').catch(() => {});
  }

  async incrementSaves(movieId: number): Promise<void> {
    await prisma.movie.update({
      where: { id: movieId },
      data: { saves: { increment: 1 } },
    });
    await cache.del(`movie:${movieId}`);
  }

  async decrementSaves(movieId: number): Promise<void> {
    await prisma.movie.update({
      where: { id: movieId },
      data: { saves: { decrement: 1 } },
    });
    await cache.del(`movie:${movieId}`);
  }

  // ─── Recommendations ──────────────────────────────────────────────────────

  async getSimilarMovies(movieId: number, limit = 5): Promise<MovieWithGenres[]> {
    const cacheKey = `similar:${movieId}`;
    const cached = await cache.get<MovieWithGenres[]>(cacheKey);
    if (cached) return cached;

    const movie = await this.getMovieById(movieId);
    if (!movie) return [];

    const genreIds = movie.genres.map((g) => g.genre.id);
    const tagList = movie.tags;

    const similar = await prisma.movie.findMany({
      where: {
        id: { not: movieId },
        isPublished: true,
        isActive: true,
        OR: [
          { genres: { some: { genreId: { in: genreIds } } } },
          { tags: { hasSome: tagList } },
        ],
      },
      orderBy: { trendScore: 'desc' },
      take: limit,
      include: { genres: { include: { genre: true } } },
    });

    await cache.set(cacheKey, similar, 1800);
    return similar as MovieWithGenres[];
  }

  async getPersonalRecommendations(userId: bigint, limit = 10): Promise<MovieWithGenres[]> {
    const cacheKey = `recs:${userId}`;
    const cached = await cache.get<MovieWithGenres[]>(cacheKey);
    if (cached) return cached;

    // Get user's watch history genres
    const history = await prisma.userHistory.findMany({
      where: { userId },
      include: {
        movie: {
          include: { genres: { include: { genre: true } } },
        },
      },
      orderBy: { watchedAt: 'desc' },
      take: 20,
    });

    const watchedIds = history.map((h) => h.movieId);
    const genreFreq = new Map<number, number>();

    history.forEach((h) => {
      h.movie.genres.forEach((mg) => {
        const gid = mg.genre.id;
        genreFreq.set(gid, (genreFreq.get(gid) || 0) + 1);
      });
    });

    const topGenres = [...genreFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id]) => id);

    const recs = await prisma.movie.findMany({
      where: {
        id: { notIn: watchedIds },
        isPublished: true,
        isActive: true,
        genres: topGenres.length > 0
          ? { some: { genreId: { in: topGenres } } }
          : undefined,
      },
      orderBy: { trendScore: 'desc' },
      take: limit,
      include: { genres: { include: { genre: true } } },
    });

    await cache.set(cacheKey, recs, 1800);
    return recs as MovieWithGenres[];
  }

  // ─── Favorites ─────────────────────────────────────────────────────────────

  async getFavorites(userId: bigint, page = 0, limit = 10): Promise<MovieWithGenres[]> {
    const favorites = await prisma.favorite.findMany({
      where: { userId },
      include: {
        movie: {
          include: { genres: { include: { genre: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: page * limit,
      take: limit,
    });

    return favorites.map((f) => f.movie) as MovieWithGenres[];
  }

  async addFavorite(userId: bigint, movieId: number): Promise<void> {
    let created = false;
    try {
      await prisma.favorite.create({ data: { userId, movieId } });
      created = true;
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') {
        throw err;
      }
    }

    if (created) {
      await this.incrementSaves(movieId);
    }
    await cache.del(`recs:${userId}`);
  }

  async removeFavorite(userId: bigint, movieId: number): Promise<void> {
    let deleted = false;
    try {
      await prisma.favorite.delete({
        where: { userId_movieId: { userId, movieId } },
      });
      deleted = true;
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2025') {
        throw err;
      }
    }

    if (deleted) {
      await this.decrementSaves(movieId);
    }
    await cache.del(`recs:${userId}`);
  }

  async isFavorite(userId: bigint, movieId: number): Promise<boolean> {
    const fav = await prisma.favorite.findUnique({
      where: { userId_movieId: { userId, movieId } },
    });
    return !!fav;
  }

  // ─── History ──────────────────────────────────────────────────────────────

  async addToHistory(userId: bigint, movieId: number): Promise<void> {
    await prisma.userHistory.create({
      data: { userId, movieId },
    });
    await cache.del(`recs:${userId}`);
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async invalidateCaches(): Promise<void> {
    await Promise.all([
      cache.del('trending:list'),
      cache.del('movies:count'),
      cache.delPattern('movies:count:exclude:*'),
      cache.delPattern('latest:*'),
      cache.delPattern('most_viewed:*'),
      cache.delPattern('genre:*'),
    ]);
  }

  formatMovieCaption(movie: MovieWithGenres): string {
    const genres = movie.genres.map((g) => g.genre.name).join(', ');
    const year = movie.year || 'N/A';
    const duration = movie.duration ? `${movie.duration} daqiqa` : 'N/A';
    const views = movie.views.toLocaleString();
    const rating = movie.rating ? `⭐ ${movie.rating.toFixed(1)}` : '';

    return (
      `🎬 <b>${movie.title}</b>` +
      (movie.originalTitle ? ` (${movie.originalTitle})` : '') +
      `\n\n` +
      `📅 ${year}  ⏱ ${duration}  🌍 ${movie.country || 'N/A'}\n` +
      `🎭 ${genres}\n` +
      (rating ? `${rating}\n` : '') +
      `👁 ${views} marta ko'rilgan\n\n` +
      (movie.description ? `📝 ${movie.description.slice(0, 300)}${movie.description.length > 300 ? '...' : ''}` : '')

    );
  }
}

export const movieService = new MovieService();
