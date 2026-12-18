-- Add 'assembler' role alongside existing roles.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('ftc_repair', 'clearing', 'packaging', 'supervisor', 'rmtc', 'assembler'));

-- One row per Flight Simulator build (1..PO_QTY) for a PO + full-set product code.
CREATE TABLE IF NOT EXISTS ffs_sets (
  id           serial PRIMARY KEY,
  po           text NOT NULL,
  product_code text NOT NULL,
  sim_number   integer NOT NULL CHECK (sim_number > 0),
  status       text NOT NULL DEFAULT 'Building'
               CHECK (status IN ('Building', 'In Testing', 'Needs Replacement', 'Passed')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (po, product_code, sim_number)
);

-- Tracks which physical unit is assigned/installed in which Flight Sim slot.
-- ffs_set_id / sim_number are NULL when all sims 1..N are already filled (Spare).
CREATE TABLE IF NOT EXISTS ffs_assignments (
  id           serial PRIMARY KEY,
  ffs_set_id   integer REFERENCES ffs_sets (id) ON DELETE CASCADE,
  po           text NOT NULL,
  product_code text NOT NULL,
  sim_number   integer,
  slot_key     text NOT NULL,
  unit_id      integer NOT NULL REFERENCES units (id),
  state        text NOT NULL DEFAULT 'assigned'
               CHECK (state IN ('assigned', 'installed', 'replace_requested', 'replaced')),
  assigned_at  timestamptz NOT NULL DEFAULT now(),
  installed_at timestamptz,
  installed_by integer REFERENCES users (id),
  replaced_at  timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_ffs_unit
  ON ffs_assignments (unit_id) WHERE state <> 'replaced';

CREATE UNIQUE INDEX IF NOT EXISTS one_active_ffs_slot
  ON ffs_assignments (ffs_set_id, slot_key)
  WHERE ffs_set_id IS NOT NULL AND state <> 'replaced';

-- Persistent per-component FFS testing progress (survives Back / days / weeks).
CREATE TABLE IF NOT EXISTS ffs_component_results (
  id             serial PRIMARY KEY,
  ffs_set_id     integer NOT NULL REFERENCES ffs_sets (id) ON DELETE CASCADE,
  slot_key       text NOT NULL,
  unit_id        integer REFERENCES units (id),
  verdict        text CHECK (verdict IN ('pass', 'replace')),
  remarks        text NOT NULL DEFAULT '',
  checklist      jsonb NOT NULL DEFAULT '{}',
  rx_verdict     text CHECK (rx_verdict IN ('pass', 'fail')),
  tested_by      integer REFERENCES users (id),
  tested_by_name text,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ffs_set_id, slot_key)
);
