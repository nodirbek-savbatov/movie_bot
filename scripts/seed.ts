// scripts/seed.ts
// Run: npx ts-node scripts/seed.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seed() {
  console.log('🌱 Seeding database...');

  // Seed genres
  const genres = [
    { name: 'Action', nameRu: 'Боевик', nameUz: 'Jangovar', slug: 'action' },
    { name: 'Comedy', nameRu: 'Комедия', nameUz: 'Komediya', slug: 'comedy' },
    { name: 'Drama', nameRu: 'Драма', nameUz: 'Drama', slug: 'drama' },
    { name: 'Thriller', nameRu: 'Триллер', nameUz: 'Triller', slug: 'thriller' },
    { name: 'Sci-Fi', nameRu: 'Фантастика', nameUz: 'Fantastika', slug: 'sci-fi' },
    { name: 'Horror', nameRu: 'Ужасы', nameUz: "Qo'rqinch", slug: 'horror' },
    { name: 'Romance', nameRu: 'Романтика', nameUz: 'Romantik', slug: 'romance' },
    { name: 'Anime', nameRu: 'Аниме', nameUz: 'Anime', slug: 'anime' },
    { name: 'Crime', nameRu: 'Криминал', nameUz: 'Jinoyat', slug: 'crime' },
    { name: 'Adventure', nameRu: 'Приключения', nameUz: 'Sarguzasht', slug: 'adventure' },
  ];

  for (const g of genres) {
    await prisma.genre.upsert({
      where: { slug: g.slug },
      create: g,
      update: {},
    });
  }

  console.log(`✅ Seeded ${genres.length} genres`);

  // Seed sample movies (no real video — for UI testing)
  const actionGenre = await prisma.genre.findUnique({ where: { slug: 'action' } });
  const crimeGenre = await prisma.genre.findUnique({ where: { slug: 'crime' } });

  const sampleMovies = [
    {
      title: 'John Wick',
      originalTitle: 'John Wick',
      year: 2014,
      duration: 101,
      country: 'USA',
      description: 'A retired hitman seeks vengeance for the killing of his dog.',
      tags: ['hitman', 'revenge', 'action', 'keanu reeves'],
      views: 15420,
      saves: 342,
      trendScore: 892.5,
      isPublished: true,
      publishedAt: new Date(),
    },
    {
      title: 'Inception',
      originalTitle: 'Inception',
      year: 2010,
      duration: 148,
      country: 'USA',
      description: 'A thief who steals corporate secrets through dream-sharing technology.',
      tags: ['dreams', 'thriller', 'sci-fi', 'leonardo dicaprio'],
      views: 23100,
      saves: 891,
      trendScore: 1230.0,
      isPublished: true,
      publishedAt: new Date(),
    },
    {
      title: 'The Dark Knight',
      originalTitle: 'The Dark Knight',
      year: 2008,
      duration: 152,
      country: 'USA',
      description: 'Batman faces the Joker, a criminal mastermind who plunges Gotham into chaos.',
      tags: ['batman', 'joker', 'superhero', 'dark', 'crime'],
      views: 31200,
      saves: 1204,
      trendScore: 1876.0,
      isPublished: true,
      publishedAt: new Date(),
    },
  ];

  for (const movie of sampleMovies) {
    const created = await prisma.movie.upsert({
      where: { id: sampleMovies.indexOf(movie) + 1 },
      create: movie,
      update: movie,
    }).catch(async () => {
      return prisma.movie.create({ data: movie });
    });

    // Link genres
    if (actionGenre) {
      await prisma.movieGenre.upsert({
        where: { movieId_genreId: { movieId: created.id, genreId: actionGenre.id } },
        create: { movieId: created.id, genreId: actionGenre.id },
        update: {},
      }).catch(() => {});
    }
    if (crimeGenre && movie.title === 'The Dark Knight') {
      await prisma.movieGenre.upsert({
        where: { movieId_genreId: { movieId: created.id, genreId: crimeGenre.id } },
        create: { movieId: created.id, genreId: crimeGenre.id },
        update: {},
      }).catch(() => {});
    }
  }

  console.log(`✅ Seeded ${sampleMovies.length} sample movies`);
  console.log('🎉 Seed complete!');
}

seed()
  .catch((err) => { console.error('Seed error:', err); process.exit(1); })
  .finally(() => prisma.$disconnect());
