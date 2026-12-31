-- Source file metadata. R2 remains the source of truth for the original bytes.
CREATE TABLE IF NOT EXISTS source_files (
	id TEXT PRIMARY KEY,
	r2_key TEXT NOT NULL UNIQUE,
	name TEXT NOT NULL,
	content_type TEXT NOT NULL,
	size INTEGER NOT NULL,
	content_hash TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'indexed', 'unsupported', 'error')),
	error TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	indexed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_source_files_updated
	ON source_files (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_source_files_hash
	ON source_files (content_hash);

-- Bounded text chunks make keyword retrieval possible without reading every R2 object.
CREATE TABLE IF NOT EXISTS source_chunks (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	file_id TEXT NOT NULL REFERENCES source_files(id) ON DELETE CASCADE,
	chunk_index INTEGER NOT NULL,
	content TEXT NOT NULL,
	UNIQUE(file_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_source_chunks_file
	ON source_chunks (file_id, chunk_index);

-- FTS5 provides indexed keyword search. The rowid mirrors source_chunks.id.
CREATE VIRTUAL TABLE IF NOT EXISTS source_file_fts USING fts5(
	file_id UNINDEXED,
	file_name,
	chunk_index UNINDEXED,
	content,
	tokenize = 'unicode61'
);

CREATE TRIGGER IF NOT EXISTS source_chunks_after_insert
AFTER INSERT ON source_chunks
BEGIN
	INSERT INTO source_file_fts(rowid, file_id, file_name, chunk_index, content)
	SELECT new.id, new.file_id, name, new.chunk_index, new.content
	FROM source_files WHERE id = new.file_id;
END;

CREATE TRIGGER IF NOT EXISTS source_chunks_after_delete
AFTER DELETE ON source_chunks
BEGIN
	DELETE FROM source_file_fts WHERE rowid = old.id;
END;

CREATE TRIGGER IF NOT EXISTS source_chunks_after_update
AFTER UPDATE OF file_id, chunk_index, content ON source_chunks
BEGIN
	DELETE FROM source_file_fts WHERE rowid = old.id;
	INSERT INTO source_file_fts(rowid, file_id, file_name, chunk_index, content)
	SELECT new.id, new.file_id, name, new.chunk_index, new.content
	FROM source_files WHERE id = new.file_id;
END;
