#!/bin/bash
# scripts/setup.sh — Initial project setup

set -e

echo "🎬 Telegram Movie Bot — Setup"
echo "============================="

# Check .env
if [ ! -f .env ]; then
  cp .env.example .env
  echo "✅ Created .env from .env.example"
  echo "⚠️  Edit .env with your BOT_TOKEN, ADMIN_IDS, and STORAGE_CHANNEL_ID before continuing."
  exit 1
fi

echo "📦 Installing dependencies..."
npm install

echo "🐳 Starting Docker services (Postgres + Redis)..."
docker-compose up -d postgres redis

echo "⏳ Waiting for Postgres to be ready..."
sleep 5

echo "🗄️  Running Prisma migrations..."
npx prisma migrate deploy

echo "🔧 Running search extensions setup..."
docker-compose exec -T postgres psql -U postgres -d moviebot -f /docker-entrypoint-initdb.d/001_setup.sql 2>/dev/null || true

echo "⚡ Generating Prisma client..."
npx prisma generate

echo ""
echo "✅ Setup complete!"
echo ""
echo "Start the bot with:"
echo "  npm run dev       (development)"
echo "  npm run build && npm start  (production)"
echo "  docker-compose up  (full Docker)"
