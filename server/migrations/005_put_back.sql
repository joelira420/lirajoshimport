-- A visit can now also end with "put_back": closed without being sent on.
ALTER TABLE visits DROP CONSTRAINT visits_outcome_check;
ALTER TABLE visits ADD CONSTRAINT visits_outcome_check
  CHECK (outcome IN ('pass', 'fail', 'put_back'));
  