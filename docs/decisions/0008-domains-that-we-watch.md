# 0008. Domains that we watch

- **Status:** Accepted (Joe, 29 December 2026)
- **Recorded:** 29 December 2026

## Decision

We look up a short list of single domains by name every day, whether or not
we can read the zones that they are in, and record whatever DS records the
registry has for each. The list is `examples.json`, and it is changed by
pull request, which `/contribute` invites people to send for their own
domains (Joe, 29 December 2026). An entry has the `domain`, `how` its DS
records got there (`registrar`, `cds`, `cdnskey`, `other` or `unknown`), and
either its `owner` or a `source`, a link to where the owner made it public.
An owner is a `name`, an `email` if they like, and `credit`, which is true
if they want to be thanked by name on the site. One of our own has `ours` in
place of a source.

- **The list never says what we expect to find.** The DNS says that.
- **Only names that are public for this purpose, or whose owner agrees.**
  Never one that we found by reading a zone.
- **`notes` are free text**, and may be left out. There are more ways in than
  we can name, so `other` and a note cover the rest (Joe, 30 December 2026).
  The site has them in its JSON, and does not show them for now.
- **The site never shows an owner's e-mail address**, and shows the name only
  with `credit`. The list itself is public, and `/contribute` says so. An
  address is in it only if its owner wants it there, as Joe does (Joe,
  29 December 2026).
- **The list does not say which zone a domain is in** (Joe, 29 December 2026),
  since we can work it out: the longest name above it that is in `zones.json`
  or reported on by its registry, or else the TLD. Reverse zones are
  another matter: see 0009.
- **That has to be the zone with the DS record.**
  A DS record in anybody else's zone says nothing of the TLD. The proof holds
  us to it, since that zone has to have signed the DS records, and otherwise the
  lookup fails and `/status` says so.
- **A registry's own domain counts only if it came in by a door that is open to
  everyone.**
- **A handful for each TLD, chosen by hand.** This is not a way to look up
  every name in a published list, which we do not do.
- **The proof is the same** as for any other pair: a signed answer from the
  parent's servers, validated from the root zone's keys, and kept as received.
  The domain's own zone need not validate, since we ask what the registry
  publishes.
- **It is kept by name**, with the first and last day of each pair. When a DS
  record changes, the old pair stays, with its dates. That there is no DS
  record is what the parent's servers say, and has no proof. A lookup that
  fails tells us nothing, and is not a day without one.
- **A pair counts as seen in the TLD**, in the grids and in the shares, which
  are lower bounds already. It adds nothing to the number of domains, or to
  the TLDs whose zones we have read. All else in a TLD whose zone we cannot
  read stays "no information".
- **What we saw in the zone itself comes first.** The front page's table has a
  diamond for what only a watched domain shows, and a dot for the rest.
- **Our own are looked up every hour**, so that a test can move on sooner, and
  are marked as ours. A pair that a registry refuses never reaches the DNS, so
  this cannot see it, and the site says nothing of it.
- **A name taken out of the list is not shown again**, nor are its proofs.

## Reason

It gives evidence for TLDs whose zones we shall never read, and our own test
domains will need the same thing: they change their DS records, and this
notices.

## What to be careful of

We pick unusual domains, so a TLD can show algorithm 18 and not 13. The
diamond, and "no information" beside it, say why.

If a registry takes a key from CDNSKEY and makes the DS record, the registry
chose the digest type, and not the domain's owner. The pages say so.
