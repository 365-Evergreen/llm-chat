-- Scaffolded suggested prompts metadata. Tracks suggested prompts.
CREATE TABLE IF NOT EXISTS suggested_prompts (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	prompt TEXT NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_suggested_prompts_created_at ON suggested_prompts (created_at);

