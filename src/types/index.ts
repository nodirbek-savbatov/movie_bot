// src/types/index.ts
import { Scenes } from 'telegraf';
import { User, Movie, Genre, Short } from '@prisma/client';

// Use WizardContext as base — it supports both scenes and wizards
// and has full session support
export type BotContext = Scenes.WizardContext & {
  dbUser?: User;
};

export type WizardContext = BotContext;

// MovieWithGenres — Movie + genres relation
export type MovieWithGenres = Movie & {
  genres: Array<{ genre: Genre }>;
};

export interface SearchResult {
  movies: MovieWithGenres[];
  total: number;
  page: number;
  hasMore: boolean;
}

export interface UploadMovieData {
  videoFileId?: string;
  channelMessageId?: number;
  posterFileId?: string;
  title?: string;
  originalTitle?: string;
  genres?: number[];
  year?: number;
  duration?: number;
  country?: string;
  description?: string;
  tags?: string[];
}

export interface BroadcastOptions {
  message: string;
  mediaFileId?: string;
  mediaType?: 'photo' | 'video';
  targetAll?: boolean;
  targetAdmins?: boolean;
}

export interface StatsData {
  totalMovies: number;
  totalUsers: number;
  totalViews: number;
  totalShorts: number;
  todayViews: number;
  weekViews: number;
  topMovies: MovieWithGenres[];
}

export interface ShortsState {
  shorts: Short[];
  currentIndex: number;
  messageId?: number;
}

// Augment Telegraf's WizardSessionData to include our custom fields
declare module 'telegraf/typings/scenes/wizard' {
  interface WizardSessionData {
    state?: string;
    shortsMessageId?: number;
    searchQuery?: string;
    userId?: string; // bigint serialized as string
  }
}
