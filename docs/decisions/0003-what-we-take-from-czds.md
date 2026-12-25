# 0003. What we take from CZDS

- **Status:** Accepted (Joe, 25 December 2026)
- **Recorded:** 25 December 2026

## Decision

From each zone we keep only totals: delegations, signed delegations, and
delegations using each pair of algorithm and digest type, with the
file's size, date and serial. No zone is written to disk. No name, record
or fingerprint of one is kept, logged or published. A few names may pass
from the Container to the Worker, to be looked up in the DNS, and are
then forgotten (decision 0002).

Each zone is downloaded at most once a day, by UTC. A download that fails
is not tried again until the next, and that day is a gap.

Once there is a site, its visualisations, analysis and totals will be
under CC BY 4.0, as on rootchanges. Anything that mentions a specific
domain name, such as a proof, is not: it will carry a notice forbidding
the uses that CZDS's terms forbid, marketing among them.

The CZDS username and password are Worker secrets that the maintainer
enters. They are used only to get CZDS's 24-hour token, and only the
token goes into the Container.

## Reason

CZDS's terms, as they stood on 25 December 2026, allow data to be
published as part of a service that adds value and from which a
substantial portion of the data cannot be extracted, provided that those
who receive it are forbidden the uses that we are forbidden. They ask for
the data to be protected, for no more than one download of a zone in 24
hours, and that only the account's holder use it.

We take that limit to mean one download each day, and do not time each
zone from its last one: a run each day, at about the same hour, is what
it asks for in all but the letter. The maintainer decided so on 25
December 2026, until we learn otherwise.

CC BY 4.0 allows any use, marketing included. That does no harm to a
total or a chart, from which no record of a zone can be recovered; a
domain name is the one thing here that a marketer could use. The code is
under the ISC licence as usual.

## In the trial

The Worker's log, which Cloudflare keeps for seven days and only the
maintainer can read, holds the totals. The Worker's own storage holds
the last totals for the trial's zones, and the days on which each zone
was offered.
