# 0006. Zones below a TLD

- **Status:** Accepted (Joe, 25 December 2026); the first step is built
- **Recorded:** 25 December 2026

## Decision

Some registries register names in zones below their TLD: com.br, co.uk,
net.nz. A TLD's evidence can come from several zones, its own and those.

- **Evidence is kept by zone.** The TLD keeps one row on the front page. A
  dot means that the value was seen in at least one of its zones, and the
  count of domains is the sum of those that we read. It counts once in every
  share. Its page has a table with a row for each of its zones, since their
  allowlists may differ, and each zone has a page.
- **A zone run by another registry counts too**, such as one for
  universities. The row says "somewhere in this TLD", and the TLD's page
  says where.
- **The records for the zone itself are not evidence.** The DS records for
  org.ee in .ee are there for a registry's own zone, and do not show what is
  accepted from anyone else. They count in no total.
- **`zones.json` lists the zones**, once a person has checked them. A name
  that a private company sells names under, such as uk.com, stays out.

The first step is the third point, for .ee and .pro, which we read already.
The rest is built when a registry offers us the first such zone, so that it
is tried on real data. A proof will then need one more link: the root zone,
the TLD, then the zone. `src/proof.ts` goes from the root zone straight to
the zone that it reads.

## Reason

On 25 December 2026, about 1,460 names on the Public Suffix List were zones
directly below 155 TLDs, and 1,085 of those, below 94 TLDs, were signed.
Without them we would miss most of what .uk and .br accept, since that is
where most of their names are registered.

Not every such name is a zone. co.jp is not, nor is any state's code in .us,
so example.co.jp and state.mn.us are delegated by .jp and .us themselves,
and `zone.awk` counts them as it is.

For .ee we list the three that EENet's name servers have, and for .pro the
eleven that its own do. aip.ee, gov.ee and riik.ee are zones on the Public
Suffix List too, but we could not confirm that others register names in
them, so they still count as delegations.
