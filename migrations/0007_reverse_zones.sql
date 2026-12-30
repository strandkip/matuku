-- For a reverse zone among the domains that we watch (decision 0009): the zone
-- that its DS records are in, and the RIR that runs that zone. NULL for the
-- rest.
ALTER TABLE watched ADD COLUMN zone TEXT;
ALTER TABLE watched ADD COLUMN run_by TEXT;
