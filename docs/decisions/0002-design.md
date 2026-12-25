# 0002. The design

- **Status:** Accepted (Joe, 25 December 2026)
- **Recorded:** 25 December 2026

What follows is the whole design. What has been built is in the README.

## What it is for

A citable answer to "does COM take algorithm 8 with digest type 2?", for
every TLD and every pair, and how that has changed. It also measures
the problem in
[draft-jabley-regext-allowable-dnssec-parameters](https://datatracker.ietf.org/doc/draft-jabley-regext-allowable-dnssec-parameters/):
what registries accept, against what they should.

## Claims

A DS record in a zone proves that the registry publishes it, not that
the registry would accept another today. So each observation makes one of
these claims, and the site says which:

| Claim | Evidence |
|-------|----------|
| Published | A delegation has a DS with this pair |
| Newly published | More delegations use the pair than in the zone copy before |
| Stated | The registry operator says so, with an artefact |
| Tested (later) | A DS was submitted and accepted |

We look only for signs that a pair is accepted. A falling total, or a
sighting that grows old, is shown with its dates, and nothing is read
into it. The site says "not observed", never "not supported".

A rising total is evidence, not proof: a suspended name may have come
back with its old DS.

## CZDS says where to look; the DNS is the proof

For each TLD and pair, one name found in the zone is looked up in the DNS
that day, over TCP, at the TLD's own servers (or a public resolver, and
the proof then says so). The response is stored as received, with the
time and the server, along with what is needed to validate it from the
root zone's keys. That is what is published, and anyone can check it
without trusting this site or CZDS. The first proof and the latest are
kept.

The query is for the name's SOA, with RD clear and DO set, which gets a
referral with the DS and its signature. Not every server does well with a
query for the DS itself (Joe, 25 December 2026). That is asked only of a
server that has the child zone too, and so gives no referral, and of the
public resolver.

Normally that is one query a day for each TLD and pair. If a name's DS
has gone, a handful of others that the collector offered that day are
tried, lowest SHA-256 first, and the rest are forgotten.

## No data is not the same as no evidence

TLDs join CZDS and leave it, and approvals expire. Every day begins with
a new token and the list of the zones offered to us, before anything
else. A new zone is picked up that day. For each day, a TLD is one of:

- **read**: the whole zone was read, so each pair was there or was not;
- **not read**: it was offered, but the download failed or was
  incomplete;
- **not offered**: it was not on the list.

Only a day that was read can say that a pair was absent. The others are
gaps, and are drawn as gaps. The list does not say why a zone has gone,
so neither do we.

## One record for every kind of evidence

Each observation has the TLD; the algorithm and the digest type, either
of which may be blank; the claim; the mechanism (EPP DS data, EPP key
data, CDS or CDNSKEY, or unknown); the method (CZDS, operator statement,
and others later); when it was observed, and from when it is valid; the
evidence, by SHA-256 and where it is kept; and what made it, a run and
commit or a pull request. Records are only added. A correction is a new
record that names the one it replaces. A new kind of evidence needs a
new method, not a new database.

## Statements from registry operators

Decision 0005 replaces this section.

Each is a directory added by pull request,
`evidence/TLD/DATE-NAME/`, with `observation.json` and the artefact.
Each says whether the artefact is public or private, with no default,
since git does not forget. A page on the web or a message to a public
mailing list would usually be public. The original of a private one is
kept elsewhere, and only its SHA-256 and a summary are here.

## Storage

R2 holds the daily totals, the DNS responses and the artefacts, from
which everything else can be rebuilt. D1 holds the records and totals
the pages are made from. How long they are kept will be its own
decision.

## The site

- It should look good, and answer two questions at a glance: how widely
  each algorithm and digest type is seen across the TLDs, and what is
  seen in one TLD.
- Method and commentary go on pages of their own or in folded sections,
  out of the way.
- There is a strandkip gull on it.
- Pages that name a domain are kept apart from those that do not, since
  their terms of use differ (decision 0003).
- There is no JavaScript, and each page has a text twin and JSON, as on
  rootchanges.

## Order of work

1. The trial run: a small zone, then COM, printing only counts. It
   settles whether the credentials work, COM's size and time, and whether
   files still end with a second SOA, as older registry agreements ask.
2. The first release: daily collection, proofs, pages and JSON.
3. Operators' statements.
4. New DS records and charts, once there are a few weeks of totals.
5. More methods.
