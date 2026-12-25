-- IANA's list of every TLD in the root zone: the first and last days on
-- which each was in it. Those with the newest last day are there now.
CREATE TABLE root_tlds (
	tld TEXT PRIMARY KEY,
	first TEXT NOT NULL,
	last TEXT NOT NULL
) WITHOUT ROWID;
