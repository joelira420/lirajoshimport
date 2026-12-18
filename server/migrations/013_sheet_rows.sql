-- One row per line to be added to the PUF sheet. The worker appends them in order,
-- then marks them done. Old "rewrite the row" notes are closed so they never run again.
CREATE TABLE IF NOT EXISTS sheet_rows (
  id         bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  payload    jsonb       NOT NULL,
  attempts   integer     NOT NULL DEFAULT 0,
  last_error text,
  done_at    timestamptz
);

CREATE INDEX IF NOT EXISTS sheet_rows_pending
  ON sheet_rows (id) WHERE done_at IS NULL;

UPDATE sheet_outbox SET done_at = now() WHERE done_at IS NULL;