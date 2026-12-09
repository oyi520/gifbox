CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  blurb TEXT NOT NULL DEFAULT '',
  sensitive INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE gifs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('remote', 'upload')),
  provider TEXT,
  provider_id TEXT,
  remote_url TEXT,
  preview_url TEXT,
  poster_url TEXT,
  page_url TEXT,
  width INTEGER,
  height INTEGER,
  bytes INTEGER,
  rating TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES categories (id)
);

CREATE UNIQUE INDEX idx_gifs_provider_item ON gifs (provider, provider_id);
CREATE INDEX idx_gifs_created ON gifs (created_at DESC);
CREATE INDEX idx_gifs_category ON gifs (category_id, created_at DESC);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO categories (id, slug, name, blurb, sensitive, sort_order) VALUES
  ('cat_anime', 'anime', '动漫', '番剧、角色和名场面。', 0, 1),
  ('cat_game', 'game', '游戏', '实机、角色和高光。', 0, 2),
  ('cat_mood', 'mood', '性质', '表情、情绪和反应。这个名字可以在管理页改。', 0, 3),
  ('cat_mild', 'mild', '轻度色情', '只收轻度擦边，例如泳装和性感造型。禁止露骨色情。', 1, 4);

INSERT INTO settings (key, value) VALUES ('allow_guest_save', '0');
