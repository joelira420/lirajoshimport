-- FFS testing now uses Pass / Repair (no more Replace).
ALTER TABLE ffs_component_results DROP CONSTRAINT IF EXISTS ffs_component_results_verdict_check;
UPDATE ffs_component_results SET verdict = 'repair' WHERE verdict = 'replace';
ALTER TABLE ffs_component_results
  ADD CONSTRAINT ffs_component_results_verdict_check CHECK (verdict IN ('pass', 'repair'));

ALTER TABLE ffs_sets DROP CONSTRAINT IF EXISTS ffs_sets_status_check;
UPDATE ffs_sets SET status = 'Needs Repair' WHERE status = 'Needs Replacement';
ALTER TABLE ffs_sets
  ADD CONSTRAINT ffs_sets_status_check
  CHECK (status IN ('Building', 'In Testing', 'Needs Repair', 'Passed'));

-- Replacing units is gone, so nothing is waiting for a replacement any more.
UPDATE ffs_assignments SET state = 'installed' WHERE state = 'replace_requested';