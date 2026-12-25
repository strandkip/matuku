-- The first proof and the latest of each pair in each TLD. The answers
-- themselves are in R2 (src/store.ts). Each names a domain, so what is
-- made from this table carries decision 0003's notice.
CREATE TABLE proofs (
	tld TEXT NOT NULL,
	algorithm INTEGER NOT NULL,
	digest_type INTEGER NOT NULL,
	first_at INTEGER NOT NULL,
	first_name TEXT NOT NULL,
	first_server TEXT NOT NULL,
	first_verdict TEXT NOT NULL,
	last_at INTEGER NOT NULL,
	last_name TEXT NOT NULL,
	last_server TEXT NOT NULL,
	last_verdict TEXT NOT NULL,
	PRIMARY KEY (tld, algorithm, digest_type)
) WITHOUT ROWID;
