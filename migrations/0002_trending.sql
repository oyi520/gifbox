CREATE TABLE trending_days (
  day TEXT PRIMARY KEY,
  fetched_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'giphy'
);

CREATE TABLE trending_items (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  position INTEGER NOT NULL,
  provider TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  title TEXT NOT NULL,
  page_url TEXT,
  gif_url TEXT NOT NULL,
  preview_url TEXT,
  poster_url TEXT,
  width INTEGER,
  height INTEGER,
  rating TEXT NOT NULL,
  FOREIGN KEY (day) REFERENCES trending_days (day)
);

CREATE UNIQUE INDEX idx_trending_day_item ON trending_items (day, provider, provider_id);
CREATE INDEX idx_trending_day_position ON trending_items (day, position);
