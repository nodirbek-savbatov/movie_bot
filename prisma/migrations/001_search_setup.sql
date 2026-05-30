-- Migration: 001_init
-- Enable pg_trgm for fuzzy search
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- After Prisma creates base tables, add search vector column and trigger
-- Run after: prisma migrate deploy

-- Full-text search index
CREATE INDEX IF NOT EXISTS movies_search_idx 
  ON movies USING GIN("searchVector");

-- Trigram index for fuzzy title search
CREATE INDEX IF NOT EXISTS movies_title_trgm_idx 
  ON movies USING GIN(title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS movies_tags_idx 
  ON movies USING GIN(tags);

-- Function to update search vector
CREATE OR REPLACE FUNCTION movies_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('simple', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(NEW."originalTitle", '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(array_to_string(NEW.tags, ' '), '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(NEW.description, '')), 'C');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

-- Trigger to auto-update search vector
DROP TRIGGER IF EXISTS movies_search_update ON movies;
CREATE TRIGGER movies_search_update
  BEFORE INSERT OR UPDATE ON movies
  FOR EACH ROW EXECUTE FUNCTION movies_search_vector_update();

-- Function for trending score calculation
CREATE OR REPLACE FUNCTION calculate_trend_score(
  views24h INT, views7d INT, saves INT, shares INT
) RETURNS FLOAT AS $$
BEGIN
  RETURN (views24h * 3) + (views7d * 2) + saves + shares;
END
$$ LANGUAGE plpgsql IMMUTABLE;

-- Shorts ranking function
CREATE OR REPLACE FUNCTION calculate_shorts_score(
  replays INT, shares INT, "fullWatchCount" INT, views INT
) RETURNS FLOAT AS $$
BEGIN
  IF views = 0 THEN RETURN 0; END IF;
  RETURN replays * 2 + shares * 3 + ("fullWatchCount"::FLOAT / views) * 5;
END
$$ LANGUAGE plpgsql IMMUTABLE;
