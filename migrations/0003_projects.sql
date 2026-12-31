-- Scaffolded project metadata. Files remain in R2 under r2_prefix.
CREATE TABLE IF NOT EXISTS projects (
	id TEXT PRIMARY KEY,
	repo TEXT NOT NULL,
	ref TEXT NOT NULL,
	r2_prefix TEXT NOT NULL,
	file_count INTEGER NOT NULL,
	created_at TEXT NOT NULL
);
