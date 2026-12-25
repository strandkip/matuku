# 0004. Zones that we transfer

- **Status:** Accepted (Joe, 25 December 2026)
- **Recorded:** 25 December 2026

## Decision

Where a registry offers its zone by zone transfer (AXFR), we read it that
way, once a day, after the zones that CZDS offers. The Container does it
with kdig, from Knot DNS, and counts it with the same `zone.awk`. We
write no AXFR client of our own.

`transfers.json` lists the zones: the servers, the page where the
registry offers the transfer, whose it is and its licence, and the TSIG
key's name and algorithm if there is one. The key's secret is never in
the repository. It is a Worker secret in Cloudflare, whose name begins
with `TSIG_`, and the list has the name. A zone whose secret has not been
entered is left out, and the log says so; the others are read. Secrets
that the registry publishes, as Switch does for CH and LI, are kept in the
same way, so that the way is in use before a private one needs it.

A zone new to the list, or whose secret has just been entered, does not
wait for the next day: the next hourly cron after that day's run reads it.
None is transferred twice in a day.

The root zone is one of them. It is a registry's zone with secure
delegations, like any other here, and its proofs come from the root
servers. It is not a TLD, so it has a page of its own, `/ds/root`, and is
not counted among the TLDs.

What decision 0003 says of a zone from CZDS holds for these too: only
totals are kept, and no zone is written to disk.

We list only zones that their registry offers. Some TLDs' name servers
allow transfers to anyone without any page that says so, and that may be
a mistake. Those are left out for now; it is the maintainer's to decide.

## Reason

Most country-code TLDs are not in CZDS. A few publish their zones, and
AXFR is the one way that several of them share.

The secret has to reach the Container, unlike CZDS's password, because
kdig signs the queries there. It arrives in the environment, which
`collect` clears before it starts anything else, and passes to kdig in a
file that only `collect`'s user can read, deleted after each zone. If the
Container is stopped during a transfer, the file goes with its disk.

Transfers wait for a check-in with CZDS, so on a day when CZDS cannot be
asked at all there are none. It is simpler, and it can change if it
matters.

Transfers without a TSIG key are not signed, so a total could be altered
on the way to us. A proof could not: it is a fresh answer, validated by
DNSSEC.
