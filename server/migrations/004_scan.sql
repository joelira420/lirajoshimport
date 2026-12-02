-- A "visit" is one time a unit is open at a station.
-- It stays open while closed_at is empty. The Pass/Fail marks are saved on the
-- visit as they are clicked, so they survive a refresh or a change of PC.
CREATE TABLE visits (
  id                serial PRIMARY KEY,
  unit_id           integer NOT NULL REFERENCES units (id),
  station           text    NOT NULL,
  user_id           integer NOT NULL REFERENCES users (id),
  wip_code          text    NOT NULL,
  checklist_version integer NOT NULL,
  results           jsonb   NOT NULL DEFAULT '{}',
  opened_at         timestamptz NOT NULL DEFAULT now(),
  closed_at         timestamptz,
  outcome           text CHECK (outcome IN ('pass', 'fail'))
);
 
-- The lock, enforced by the database itself:
-- a unit can be open in only one place, and an account can hold only one unit.
CREATE UNIQUE INDEX one_open_visit_per_unit ON visits (unit_id) WHERE closed_at IS NULL;
CREATE UNIQUE INDEX one_open_visit_per_user ON visits (user_id) WHERE closed_at IS NULL;
 
-- The event log: one row for each thing that happened. Never changed, never deleted.
-- It keeps a copy of the username, so the record stays readable even if an
-- account is deactivated later.
CREATE TABLE events (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  type        text    NOT NULL,
  station     text,
  user_id     integer,
  username    text,
  unit_id     integer REFERENCES units (id),
  po          text,
  wip_code    text,
  unit_number integer,
  details     jsonb   NOT NULL DEFAULT '{}'
);
 
CREATE FUNCTION events_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'events is append-only: rows cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;
 
CREATE TRIGGER events_no_update_delete
  BEFORE UPDATE OR DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION events_append_only();