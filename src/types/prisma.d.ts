// src/types/prisma.d.ts
// Manual type stubs for Prisma models (used when prisma generate can't run locally)
// These match prisma/schema.prisma exactly.

declare module '@prisma/client' {
  export interface User {
    id: bigint;
    username: string | null;
    firstName: string;
    lastName: string | null;
    languageCode: string | null;
    isAdmin: boolean;
    isBanned: boolean;
    createdAt: Date;
    updatedAt: Date;
  }

  export interface Genre {
    id: number;
    name: string;
    nameRu: string | null;
    nameUz: string | null;
    slug: string;
    isActive: boolean;
    createdAt: Date;
  }

  export interface Movie {
    id: number;
    title: string;
    originalTitle: string | null;
    year: number | null;
    duration: number | null;
    country: string | null;
    description: string | null;
    posterFileId: string | null;
    videoFileId: string | null;
    channelMessageId: number | null;
    views: number;
    saves: number;
    shares: number;
    trendScore: number;
    rating: number | null;
    tags: string[];
    isPublished: boolean;
    isActive: boolean;
    language: string;
    views24h: number;
    views7d: number;
    createdAt: Date;
    updatedAt: Date;
    publishedAt: Date | null;
  }

  export interface Short {
    id: number;
    movieId: number;
    title: string | null;
    videoFileId: string;
    channelMessageId: number | null;
    duration: number | null;
    views: number;
    likes: number;
    shares: number;
    replays: number;
    ctrToMovie: number;
    fullWatchCount: number;
    rankScore: number;
    isActive: boolean;
    createdAt: Date;
  }

  export type InteractionType = 'VIEW' | 'LIKE' | 'SHARE' | 'CTR_CLICK' | 'REPLAY';

  // Re-export everything so existing imports work
  export { PrismaClient } from '@prisma/client/index';
}
