# 0005. What registries say they accept

- **Status:** Accepted (Joe, 25 December 2026)
- **Recorded:** 25 December 2026

## Decision

A registry's own statement of the algorithms and digest types that it
accepts is evidence of a second kind, "stated". It is always shown apart
from what we have seen, and never changes a total or a share.

**What counts.** A statement is the registry's own: its documentation, or
a message from someone who speaks for it. A registrar's list, or a
software maker's, is only a clue to where to look, and is not shown.

**What is recorded.** Only what was said. Most statements name algorithms
and digest types separately, and some registries make the DS themselves
from a key, so a statement marks an algorithm or a digest type. It marks
a pair only if it names the pair. For each value it is one of:

- accepted;
- no longer accepted for new keys, with the date if there is one.

Anything else is "not mentioned", and we read nothing into that. "No
longer accepted" is the registry's word and is shown as such. We still say
"not observed", and never "not supported", of what we have looked for
ourselves.

**What is shown.** In the front page's table a ring means that the
registry says so, a dot that we have seen it, and a dot in a ring both.
A ring struck through means that the registry says it no longer accepts
the value; if we have seen it too, there is only the dot. Where there is
none of these and we have not read the zone, the table says "no
information", which would be untrue of a value that the registry has
spoken of. The TLD's page has a section called "What the registry says",
which has for each statement:

- the values, in the groups above;
- whether it is documentation or a message, and whose;
- a link, a short quotation, and a translation if it needs one, marked as
  ours;
- its date, and the day on which we last checked it.

**Private mail.** Nothing that came by private e-mail is in the repository
or on the site, not even that it came, unless its sender agrees. With
their agreement it is shown as "the registry told us by e-mail", with its
date and no name. Without it, it can only lead us to something public.

**Copies.** Decision 0002 put a copy of each document in the repository.
That changes: the pages are other people's, and messages to lists have
people's names and addresses in them. The repository has the link and the quotation. No person is
named, in the repository or on the site. Copies are to go in R2, which is
not public, with their SHA-256 published; the Worker does not do that yet,
and until it does the site does not say that there are any.

The statements are in `statements.json`, and are added by pull request.
When a page changes, its statement is replaced, and the old one stays in
the repository's history.

## Reason

What a registry says and what its zone shows answer different questions,
and the two disagree in ways worth seeing: values that a registry says it
accepts and nobody uses, and old ones still in the zone that it would no
longer take. Mixing them would hide that.

Keeping the axes apart matters because multiplying them would invent
claims. A registry that lists algorithm 16 and digest type 4 has not said
that it accepts 16 with 4, though it probably does.
