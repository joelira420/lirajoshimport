-- An account for someone who has left. It is hidden from the Accounts page and can never log in.
-- The row stays because the history (visits, events) refers to it.
ALTER TABLE users ADD COLUMN removed_at TIMESTAMPTZ;
