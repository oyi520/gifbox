ALTER TABLE gifs ADD COLUMN author_name TEXT NOT NULL DEFAULT '';
ALTER TABLE gifs ADD COLUMN submitted INTEGER NOT NULL DEFAULT 0;

CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('remote', 'upload')),
  remote_url TEXT,
  preview_url TEXT,
  poster_url TEXT,
  width INTEGER,
  height INTEGER,
  bytes INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  FOREIGN KEY (category_id) REFERENCES categories (id)
);

CREATE INDEX idx_submissions_status_created ON submissions (status, created_at DESC);
CREATE INDEX idx_submissions_ip_created ON submissions (ip_hash, created_at DESC);
