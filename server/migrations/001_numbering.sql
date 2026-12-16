-- One row per PO + WIP code: the last product number handed out.
CREATE TABLE numbering_counters (
  po          text    NOT NULL,
  wip_code    text    NOT NULL,
  last_number integer NOT NULL DEFAULT 0,
  PRIMARY KEY (po, wip_code)
);

-- One row per TRF whose labels were generated.
-- UNIQUE (trf) is what stops the same TRF from being generated twice.
CREATE TABLE label_batches (
  id           serial PRIMARY KEY,
  trf          text    NOT NULL UNIQUE,
  po           text    NOT NULL,
  product_code text    NOT NULL,
  wip_code     text    NOT NULL,
  product_name text    NOT NULL,
  assembler    text    NOT NULL,
  quantity     integer NOT NULL CHECK (quantity > 0),
  first_number integer NOT NULL,
  last_number  integer NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (last_number - first_number + 1 = quantity)
);

-- One row per physical unit.
-- UNIQUE (po, wip_code, number) means the database refuses a duplicate number,
-- even if our code had a bug.
CREATE TABLE units (
  id         serial PRIMARY KEY,
  batch_id   integer NOT NULL REFERENCES label_batches (id),
  po         text    NOT NULL,
  wip_code   text    NOT NULL,
  number     integer NOT NULL,
  status     text    NOT NULL DEFAULT 'Not started',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (po, wip_code, number)
);