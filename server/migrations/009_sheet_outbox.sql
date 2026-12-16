-- Sheet writes waiting to be sent to the "PUF DTB 2 MAIN" Google Sheet.
-- One row is added every time a unit is sent on. The worker rewrites the
-- sheet row for that TRF + station from the database, then marks it done.
CREATE TABLE IF NOT EXISTS sheet_outbox (
  id         bigserial PRIMARY KEY,
  trf        text        NOT NULL,
  station    text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  attempts   integer     NOT NULL DEFAULT 0,
  last_error text,
  done_at    timestamptz
);

CREATE INDEX IF NOT EXISTS sheet_outbox_pending
  ON sheet_outbox (id) WHERE done_at IS NULL;