// src/services/database.service.ts
import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';

class DatabaseService {
  public client: PrismaClient;

  constructor() {
    this.client = new PrismaClient({
      log: process.env.NODE_ENV === 'development' 
        ? ['query', 'error', 'warn'] 
        : ['error'],
    });
  }

  async connect() {
    try {
      await this.client.$connect();
      logger.info('✅ Database connected');
    } catch (err) {
      logger.error('❌ Database connection error:', err);
      throw err;
    }
  }

  async disconnect() {
    await this.client.$disconnect();
  }
}

export const db = new DatabaseService();
export const prisma = db.client;
