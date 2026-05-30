// src/services/genre.service.ts
import { prisma } from './database.service';
import type { Genre } from '@prisma/client';
import { cache } from './cache.service';
import { config } from '../config';

class GenreService {
  async getAllGenres(): Promise<Genre[]> {
    const cacheKey = 'genres:all';
    const cached = await cache.get<Genre[]>(cacheKey);
    if (cached) return cached;

    const genres = await prisma.genre.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });

    await cache.set(cacheKey, genres, config.cache.ttlGenre);
    return genres;
  }

  async createGenre(name: string, nameRu?: string, nameUz?: string): Promise<Genre> {
    const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    const genre = await prisma.genre.create({
      data: { name, nameRu, nameUz, slug },
    });
    await cache.del('genres:all');
    return genre;
  }

  async updateGenre(id: number, data: Partial<Genre>): Promise<Genre> {
    const genre = await prisma.genre.update({
      where: { id },
      data,
    });
    await cache.del('genres:all');
    return genre;
  }

  async toggleGenre(id: number): Promise<Genre> {
    const genre = await prisma.genre.findUnique({ where: { id } });
    return this.updateGenre(id, { isActive: !genre?.isActive });
  }

  async seedDefaultGenres(): Promise<void> {
    const defaults = [
      { name: 'Action', nameRu: 'Боевик', nameUz: 'Jangovar', slug: 'action' },
      { name: 'Comedy', nameRu: 'Комедия', nameUz: 'Komediya', slug: 'comedy' },
      { name: 'Horror', nameRu: 'Ужасы', nameUz: "Qo'rqinch", slug: 'horror' },
      { name: 'Thriller', nameRu: 'Триллер', nameUz: 'Triller', slug: 'thriller' },
      { name: 'Sci-Fi', nameRu: 'Фантастика', nameUz: 'Fantastika', slug: 'sci-fi' },
      { name: 'Anime', nameRu: 'Аниме', nameUz: 'Anime', slug: 'anime' },
      { name: 'Fantasy', nameRu: 'Фэнтези', nameUz: 'Fantaziya', slug: 'fantasy' },
      { name: 'Crime', nameRu: 'Криминал', nameUz: 'Jinoyat', slug: 'crime' },
      { name: 'Documentary', nameRu: 'Документальный', nameUz: 'Hujjatli', slug: 'documentary' },
      { name: 'Drama', nameRu: 'Драма', nameUz: 'Drama', slug: 'drama' },
      { name: 'Adventure', nameRu: 'Приключения', nameUz: 'Sarguzasht', slug: 'adventure' },
      { name: 'Romance', nameRu: 'Романтика', nameUz: 'Romantik', slug: 'romance' },
    ];

    for (const genre of defaults) {
      await prisma.genre.upsert({
        where: { slug: genre.slug },
        create: genre,
        update: {},
      });
    }
    await cache.del('genres:all');
  }
}

export const genreService = new GenreService();
