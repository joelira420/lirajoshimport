-- An account with this flag on must choose a new password before it can use the app.
ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE;