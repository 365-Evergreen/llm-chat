-- Private notebook pages. Markdown bytes remain in R2; D1 stores ownership metadata.
CREATE TABLE IF NOT EXISTS pages (
	id TEXT PRIMARY KEY,
	r2_key TEXT NOT NULL UNIQUE,
	title TEXT NOT NULL,
	creator_email TEXT NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pages_creator_updated
	ON pages (creator_email, updated_at DESC);
