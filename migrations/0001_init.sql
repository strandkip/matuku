-- What was read, and what it held. Days are YYYY-MM-DD, UTC; times are in
-- milliseconds. No name from a zone is ever here (docs/decisions/0003).

-- The check-ins with CZDS that got a list of zones.
CREATE TABLE days (
	day TEXT PRIMARY KEY,
	asked_at INTEGER NOT NULL,
	offered INTEGER NOT NULL
) WITHOUT ROWID;

-- The spans of days on which each zone was offered to us.
CREATE TABLE offers (
	tld TEXT NOT NULL,
	first TEXT NOT NULL,
	last TEXT NOT NULL,
	PRIMARY KEY (tld, first)
) WITHOUT ROWID;

-- Each attempt to read a zone. If it was not read whole, why says so, and
-- totals has nothing for it.
CREATE TABLE readings (
	tld TEXT NOT NULL,
	day TEXT NOT NULL,
	started INTEGER NOT NULL,
	why TEXT,
	serial INTEGER,
	modified TEXT,
	fetched INTEGER,
	bytes INTEGER,
	lines INTEGER,
	seconds REAL,
	odd_lines INTEGER,
	odd_ds INTEGER,
	delegations INTEGER,
	signed INTEGER,
	PRIMARY KEY (tld, day)
) WITHOUT ROWID;
CREATE INDEX readings_by_day ON readings (day);

-- Delegations with a DS of each pair, in each zone read whole.
CREATE TABLE totals (
	tld TEXT NOT NULL,
	day TEXT NOT NULL,
	algorithm INTEGER NOT NULL,
	digest_type INTEGER NOT NULL,
	delegations INTEGER NOT NULL,
	PRIMARY KEY (tld, day, algorithm, digest_type)
) WITHOUT ROWID;
CREATE INDEX totals_by_day ON totals (day);

-- The first and last days on which each pair was in a TLD's zone, and how
-- many delegations had it on the last. Worked out from totals.
CREATE TABLE sightings (
	tld TEXT NOT NULL,
	algorithm INTEGER NOT NULL,
	digest_type INTEGER NOT NULL,
	first TEXT NOT NULL,
	last TEXT NOT NULL,
	delegations INTEGER NOT NULL,
	PRIMARY KEY (tld, algorithm, digest_type)
) WITHOUT ROWID;

-- Each version of IANA's two registries. The XML as received is in R2, as
-- object; parsed is src/iana.ts's reading of it, in JSON.
CREATE TABLE registries (
	name TEXT NOT NULL,
	sha256 TEXT NOT NULL,
	updated TEXT NOT NULL,
	first_seen INTEGER NOT NULL,
	last_seen INTEGER NOT NULL,
	object TEXT NOT NULL,
	parsed TEXT NOT NULL,
	PRIMARY KEY (name, sha256)
) WITHOUT ROWID;
