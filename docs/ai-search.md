I don't have the earlier context for "this worker" — I'm assuming **Cloudflare Workers** (R2 + D1 + Vectorize), which is the most common match. If you meant a different worker (Node/Bun background job, Temporal, etc.), tell me and I'll adjust the storage primitives.

## Recommended layered data model

Three tiers: **raw files are the source of truth**, **relational metadata + chunks** for filtering/provenance, **vectors** for semantic search.

### 1. Object storage (R2 / S3) — source of truth
Store the original `.md` byte-for-byte. Key by content-addressed path:

```
r2_key = "docs/{repo_or_space}/{sha256}.md"
```

- Immutable blobs → safe to cache, easy rollback.
- Keep `latest` pointer in the DB, not in the key.
- Frontmatter stays in the file *and* is denormalized into D1 for querying.

### 2. Relational metadata (D1 / Postgres)

```sql
CREATE TABLE documents (
  id            TEXT PRIMARY KEY,        -- uuid
  path          TEXT NOT NULL UNIQUE,    -- canonical source path
  title         TEXT,
  r2_key        TEXT NOT NULL,
  content_hash  TEXT NOT NULL,           -- sha256 of raw md (change detection)
  size_bytes    INTEGER,
  frontmatter   TEXT,                    -- JSON
  version       INTEGER NOT NULL DEFAULT 1,
  indexed_at    TEXT,                    -- last successful embed
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE chunks (
  id            TEXT PRIMARY KEY,
  document_id   TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index   INTEGER NOT NULL,
  content       TEXT NOT NULL,           -- chunk text (post-split, with heading context)
  content_hash  TEXT NOT NULL,
  token_count   INTEGER,
  heading_path  TEXT,                    -- e.g. "Install > Docker > Linux"
  start_line    INTEGER,
  end_line      INTEGER,
  UNIQUE (document_id, chunk_index)
);

CREATE TABLE ingest_jobs (
  id            TEXT PRIMARY KEY,
  document_id   TEXT,
  status        TEXT,                    -- pending |