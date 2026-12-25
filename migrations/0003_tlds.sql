-- The newest reading of each TLD's zone, worked out from readings, so that
-- a page need not go through every reading there has ever been.
CREATE TABLE tlds (
	tld TEXT PRIMARY KEY,
	-- The first and last days on which it was read whole, and what it
	-- held on the last. NULL if it never has been.
	first_read TEXT,
	last_read TEXT,
	delegations INTEGER,
	signed INTEGER,
	-- The last day on which it was tried, and if it was not read whole
	-- then, why.
	last_tried TEXT NOT NULL,
	why TEXT
) WITHOUT ROWID;

INSERT INTO tlds (tld, first_read, last_read, delegations, signed,
    last_tried, why)
SELECT t.tld, w.first, w.last, g.delegations, g.signed, t.day, r.why
FROM (SELECT tld, max(day) AS day FROM readings GROUP BY tld) AS t
JOIN readings AS r ON r.tld = t.tld AND r.day = t.day
LEFT JOIN (SELECT tld, min(day) AS first, max(day) AS last FROM readings
    WHERE why IS NULL GROUP BY tld) AS w ON w.tld = t.tld
LEFT JOIN readings AS g ON g.tld = w.tld AND g.day = w.last;
