CREATE TABLE IF NOT EXISTS required_channels (
  id SERIAL PRIMARY KEY,
  "chatId" TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  "inviteUrl" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS required_channels_is_active_idx
  ON required_channels("isActive");
