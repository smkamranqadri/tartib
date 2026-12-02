-- Slice 35's provenance contract: MCP is a capture source, separate from the client name.
-- SQLite cannot widen captures.source's CHECK in place. Rebuild it with foreign keys temporarily
-- disabled; preserve every capture field, then restore the indexes and immutable-text trigger.
PRAGMA foreign_keys = OFF;
BEGIN;

CREATE TABLE captures_new (
  id            INTEGER PRIMARY KEY,
  raw_text      TEXT NOT NULL,
  source        TEXT NOT NULL DEFAULT 'api'
                CHECK (source IN ('web', 'api', 'migrated', 'mcp')),
  created_at    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'error')),
  error         TEXT,
  answer_json   TEXT,
  classified_at TEXT,
  client_id     TEXT,
  attempts      INTEGER NOT NULL DEFAULT 0,
  direct        INTEGER NOT NULL DEFAULT 0,
  client        TEXT
);

INSERT INTO captures_new (
  id, raw_text, source, created_at, status, error, answer_json, classified_at,
  client_id, attempts, direct, client
)
SELECT
  id, raw_text, source, created_at, status, error, answer_json, classified_at,
  client_id, attempts, direct, client
FROM captures;

DROP TRIGGER captures_raw_text_immutable;
DROP TABLE captures;
ALTER TABLE captures_new RENAME TO captures;

CREATE INDEX captures_status ON captures (status);
CREATE INDEX captures_created_at ON captures (created_at);
CREATE UNIQUE INDEX captures_client_id ON captures (client_id);
CREATE TRIGGER captures_raw_text_immutable BEFORE UPDATE OF raw_text ON captures
BEGIN
  SELECT RAISE(ABORT, 'raw_text is immutable');
END;

COMMIT;
PRAGMA foreign_keys = ON;
