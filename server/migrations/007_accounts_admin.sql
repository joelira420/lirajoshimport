-- The assembler names an FTC / Repair account is linked to (as written in the
-- TRAY WIP sheet). One person can have more than one spelling.
ALTER TABLE users ADD COLUMN assembler_names TEXT[] NOT NULL DEFAULT '{}';

-- Test accounts that may test any assembler's units. Not editable from the
-- Accounts page; new accounts are always restricted to their own assembler.
ALTER TABLE users ADD COLUMN can_test_any_assembler BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE users SET can_test_any_assembler = TRUE WHERE username IN ('ftc1', 'ftc2', 'ftc3', 'ftc4');