CREATE TABLE IF NOT EXISTS moments (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, created_at INTEGER NOT NULL, media TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS moments_date ON moments (date, created_at);
