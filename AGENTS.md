# matuku: context for agents

Read the [Strandkip conventions](https://github.com/strandkip/conventions)
first. This file covers what is specific to matuku. The design is in
[docs/decisions/0002-design.md](docs/decisions/0002-design.md); read it
before changing behaviour.

## What it is for

A record, with evidence, of which DS algorithms and digest types each
TLD's registry accepts. The maintainer works on DNS for a living, and
the claims will be cited: get the DNS exactly right, and never claim more
than the evidence shows.

## Layout

- `container/`: the collector. `collect` reads zones one at a time with
  curl and gzip, or kdig, and `ds-report.py` counts each and posts a report.
  Registries run `ds-report.py` too (decision 0007), from its address on
  `main`: do not move it. `Dockerfile` makes the image.
- `reporters.json`: the registries that report on their own zones, and
  `src/reporters.ts`, which reads it. `src/receive.ts`: POST /report.
- `transfers.json`: the zones read by zone transfer, and `src/transfers.ts`,
  which reads it (decision 0004).
- `statements.json`: what registries say they accept, and
  `src/statements.ts`, which reads and checks it (decision 0005).
- `zones.json`: zones below a TLD in which names are registered, and
  `src/below.ts`, which reads it (decision 0006).
- `examples.json`: single domains that we look up every day, and
  `src/examples.ts`, which reads and checks it (decision 0008). `look()` in
  `src/proof.ts` asks, and `watch()` in `src/run.ts` says when.
- `src/czds.ts`: CZDS's token and list of zones.
- `src/offers.ts`: which zones CZDS has offered, and when.
- `src/report.ts`: reading and checking a report, and whether its zone was
  read whole.
- `src/run.ts`: what to do each hour and each minute, and with a report,
  with the network,
  storage, clock and Container passed in.
- `src/iana.ts`: IANA's registries, what the draft would accept and
  deny by them, and which RIR has which addresses. `src/xml.ts`, from whekau, reads the XML.
- `src/proof.ts`: looking up a DS in the DNS, and validating it from the
  root zone. `src/dns/`: korimako's DNS code, copied unchanged; fix
  things there first. `test/dns/world.ts`: its fake DNS.
- `src/store.ts`: D1 and R2. `migrations/`: D1's schema, applied by CI
  before each deploy.
- `src/collector.ts`: the Durable Object that gives it the real ones,
  the only file that imports `cloudflare:workers`; the tests do not load
  it. `src/index.ts`: the Worker.
- `src/tlds.ts`: which TLDs are ccTLDs where the name does not say,
  copied unchanged from rootchanges, header and all: the `tools/tlds.ts`
  and `make tlds` that it names are there, not here.
- `src/cache.ts`: what a page is kept under in Cloudflare's cache. A page that
  comes to depend on its query has to be added to `keyOf()`: PR 11's sorting
  passed its tests and did nothing on the live site, for want of that.
- `src/status.ts`: what `/status` says: which zones we should have data for,
  and which have stopped or never worked.
- `src/site.ts`: the site at tldparams.org: what is at each address.
  `src/data.ts` reads what a page needs from D1. `src/html.ts` and
  `src/text.ts` make the pages, and their text and JSON versions, with
  the phrases that both use in `src/words.ts`. `src/style.ts` is the
  style sheet.
- `art/matuku.svg`: the site's gull, drawn in strandkip/private
  (`graphics/avatars/`) and copied here. `make icons` makes the site's icons
  from it, beside it: the head alone for a browser's tab, all of it for a
  phone's home screen. `make art` builds `src/art.data.ts` from them all, and
  `src/icons.ts` serves them. They are not under the ISC licence, but
  `LICENCE.artwork`.
- `test/`: tests of the TypeScript, on plain Node.js. `tests/`: tests of
  the collector, POSIX sh, TAP, with stand-ins for curl, kdig and the site.

## Rules learnt so far

- The site is tldparams.org, and matuku is the software. The maintainer
  may add other parameters of TLDs later (25 December 2026), so pages
  about DS records should leave room for them in their addresses.
- Nothing from a zone is kept but totals (decision 0003). CZDS says where
  to look; the DNS is the proof. A few names for each pair pass from the
  Container to `src/proof.ts` in memory. Only the one that proves the pair
  is stored, and none is ever logged, not even in an error's message.
- Ask a TLD's server for a name's SOA and take the DS from the referral;
  not every server does well with QTYPE=DS (Joe, 25 December 2026).
  nic.cz is a real name whose TLD's servers have its zone too, and give
  no referral.
  Proofs made before this have the DS in the answer section.
- A TSIG key's secret is a Worker secret, and `transfers.json` has only its
  name (Joe, 25 December 2026). List only zones that their registry says
  it offers, not servers that merely answer.
- The root zone is included (Joe, 25 December 2026), as `.`, but it is not
  a TLD: `load()` in `src/data.ts` keeps it apart, so no count of TLDs has
  it. The front page's table sorts it with the rest, and counts "zones" when
  it is there.
- In `${x%%"|"*}` the bar has to be quoted: OpenBSD's sh takes a bare one
  as part of the pattern's syntax.
- kdig's `-k` file is not BIND's format, but `ALGORITHM:NAME:SECRET`. It
  exits with 1 if a transfer is refused, fails its TSIG or is cut short
  (tried with Knot 3.3.4, 25 December 2026). Without `-q`, it takes a zone
  called `ch` for the class CHAOS, asks for nothing, and exits with 0.
- A proof is kept only if it validates here from IANA's trust anchors. An
  algorithm that Workers cannot check gives the verdict "unsupported".
- Every check-in begins with a new token and the full list of zones,
  before anything is downloaded (Joe, 25 December 2026). A zone that is
  not offered, one that could not be read, and one that was read and
  lacks a pair are three different things: never confuse them.
- One download of a zone each day (UTC), failed or not. CZDS's "once per
  24-hour period" is taken to mean that, with no timing of each zone, until
  we learn otherwise (Joe, 25 December 2026). `src/run.ts` saves
  that it is about to start before it starts, so that a crash cannot
  lead to a second. A zone new to `transfers.json`, or whose secret has just
  been entered, is read by the next hour's cron after the day's run.
- The dashboard exists to show the rules proposed in
  draft-jabley-regext-allowable-dnssec-parameters (Joe, 25 December 2026):
  a value is accepted or denied by its section 5.2 exactly, with no
  classification of our own. IANA's requirement levels are shown beside
  it as facts. The revision followed is named in `src/iana.ts`; when a
  new one appears, compare it and change both.
- The site calls the draft "the proposed rules", with a link to it (Joe,
  25 December 2026).
- The front page explains the gull, in Joe's own words (25 December
  2026). The site follows the mock-up he approved that day.
- In a grid of pairs, a heading leads to its value and a cell to its pair, with
  the proofs (Joe, 26 December 2026). On a TLD's page a cell leads to the proof.
- Everything the draft would accept is always shown, however rare. The
  post-quantum algorithms are the most interesting: never fold them away
  (Joe, 25 December 2026).
- What the draft would deny is shown too, wherever it is seen: as a last group
  of rows and columns, in amber, headed "Would be denied" (Joe, 26 December
  2026). It is not called deprecated: SHA-1 is not, for validation, and some of
  the values were never assigned. One that is not seen says so, as any other
  does: left blank, it looked like a mistake. The digest types for private use,
  253 and 254, are always there, seen or not. Prefer a clear visualisation to a folded section, but not a
  wall of numbers.
- Do not clutter any page with text if it can be avoided (Joe, 26 December
  2026). Folded sections are clutter too: the front page has none, and its
  footer leads to the Method page, which explains everything once.
- Cloudflare will not start a Container with an environment variable of
  more than 16,000 octets, so the zones go in several.
- The credentials stay in the Worker, and the Container gets only the
  token and the keys for transfers. None of them, nor what CZDS answers,
  may reach a log or an error message; the tests check.
- What a registry says never changes a total, a share or a proof. Check a
  statement against the original before adding it, and quote it exactly. It
  marks algorithms and digest types, never pairs that we work out. Nothing
  from private e-mail goes in without its sender's agreement, nor any
  person's name (Joe, 25 December 2026).
- Zones below a TLD (Joe, 25 December 2026, decision 0006): com.br, co.uk
  and net.nz are zones of their own, but co.jp is not: its names are in jp,
  as state.mn.us is in us. `load()` in `src/data.ts` adds a TLD's zones up:
  `tlds` and `sightings` are by TLD, `zones` and `byZone` by zone. Count TLDs
  from the first two, or a TLD counts more than once.
- Every collector, ours or a registry's, runs the same script and posts the
  same report (Joe, 28 December 2026, decision 0007). Registries read the
  script before they run it: keep it short, and Python 3.6 with nothing to
  install. What it feeds on says that it failed with a line "; failed: WHY".
- A Durable Object with no timer set can be hibernated after ten quiet
  seconds, and forgets what it holds in memory. The names waiting to be
  looked up were lost so whenever a big zone took longer than that to read
  (111 zones on 29 December 2026), and nothing was logged. So `receive()`
  calls `stay()`, which sets a timer, and `again()` in `src/run.ts`, once
  the day's run is over, looks up whatever still has no proof from that day,
  by the names that proved it before, and logs an error that says which.
- Reports arrive at any time, so in `src/run.ts` read the state and save it
  with no other wait in between, or one of them is lost.
- A pair that only a watched domain shows is a `Sighting` with `watched` set:
  its `delegations` counts those domains, and never the zone's. `byZone` has
  none of them, and `seenInWatched` has only them (decision 0008).
- Reverse zones in `examples.json` (Joe, 30 December 2026, decision 0009) are in
  no count of TLDs: `inTlds()` in `src/data.ts` leaves them out, and
  `seenInReverse` has only them. `reverse()` in `src/proof.ts` finds the zone in
  the DNS, and `rirOf()` in `src/iana.ts` says who runs it. A `Watched` zone is
  null until one has been found.
- Put no domain in `examples.json` whose owner has not made it public for this
  or agreed, and nothing there that came by private e-mail (Joe, 29 December
  2026). Tests use made-up names. An `owner` in it stops at `watchedFrom()` in
  `src/data.ts`: only the name, and only with `credit`, goes any further. An
  entry's `notes` are in the JSON, and on no page for now (Joe, 30 December
  2026).
- The Container's run is over when it stops by itself, not when every zone has
  been reported on: a zone with two servers may be reported on twice.
- `/status` works out what is broken from what was last read, each time it is
  asked, so nothing has to run to notice that nothing ran (Joe, 28 December
  2026). Numbers first, then the problems, the oldest last. Telling someone, by
  e-mail or a feed, is for later. What a registry's own machine says of a
  failure is not shown there.
- "Not observed", never "not supported". We look only for signs that a
  pair is accepted.
- The format of CZDS's files comes from older registry agreements: one
  record a line, every field present, the SOA first and again last. The
  trial (25 December 2026) found museum and com both so, so a zone
  without its second SOA has not been read whole. .gov's failed so on its
  first two days, so a zone that does now says how it ends: the type of its
  last record, and how many SOAs it has.
- The trial's measurements: CZDS offered 1,035 zones. com was 5.3 GB
  compressed and 28.1 GB unpacked, 455 million lines, and took 24
  minutes and 374 seconds of CPU on a `basic` instance: the quarter of a
  vCPU was the limit, not the network. museum took under a second.
- com's DS records had 18 algorithm numbers, obsolete, post-quantum and
  private-use ones among them, and digest types 1, 2, 3, 4 and 6: 51
  pairs. Pages cannot assume a short list of either.
- Stopping the Container can fail with "Network connection lost." (seen
  30 seconds after the trial finished). Save first, then stop it. If it
  will not stop, leave it alone for longer than its inactivity timeout:
  an alarm each minute would keep it alive.
- The tests run under plain Node.js with type stripping: erasable
  TypeScript only (no enums, namespaces or parameter properties), and
  imports name the `.ts` file. No runtime dependencies; development ones
  are pinned exactly.
- The repository's git objects are named by SHA-256, unlike the other
  Strandkip repositories': commit IDs are 64 digits, and older tools,
  such as actions/checkout before v6.0.3, cannot read it.
- Cloud sessions cannot reach czds.icann.org, nor Debian's package
  servers from a Docker build, so the image, which needs kdig, can be
  built only in CI. `npx wrangler dev --test-scheduled` runs the whole thing
  with Docker, given a stand-in for CZDS.

- `tlds` in D1 is worked out from `readings`, and holds the newest one of
  each TLD, so that a page need not read every day there has been.
- No JavaScript in any page. Only proofs name a domain: they carry the
  notice against marketing in place of CC BY 4.0, and are not indexed.
- Shares are of all the TLDs there are, and not of those we have read (Joe,
  25 December 2026). IANA's daily list of TLDs, in `root_tlds`, says
  which those are. We take the names from there and not from the root
  zone, since no name from a zone is kept (decision 0003).
- Pages load themselves again (a meta refresh; Joe, 25 December 2026) when
  their next zone is likely to have been read, by the last week's
  average for each zone: `freshIn()` in `src/data.ts`.
- The front page's table has every TLD, with zone data or without, sorted
  by any heading and 25 to a page (Joe, 25 December 2026). The headings
  are links and the Worker sorts, since there is no JavaScript.
- The style sheet is inside each page, and the Content-Security-Policy allows
  it by its hash. As `/style.css` it could come from the old Worker just after
  a deploy, and Joe's phone then showed the new page unstyled (25 December
  2026). `/style.css` remains for pages from before that, and can go in 2027.
- In the table's filter a ticked box means "show me these", and all are
  ticked at first (Joe, 25 December 2026), so every TLD needs a box in each
  group: hence Special (arpa and the root zone, and IANA's test TLDs if they
  ever came back) and No information.
- A TLD for which we have no zone data invites its registry to send some,
  by e-mail to Joe (his choice of address, 25 December 2026).

## Build and test

    make test      # Node.js 22.13 or later, sh and Python 3
    make lint      # shellcheck
    npm ci && make check    # types and build too; needs Docker

Run the shell tests under dash, bash --posix and joksh as well; CI does. When adding tests, break the code
on purpose and check that they notice.

## Review

`.github/workflows/review.yml` has Lumo review each pull request once,
when it is opened or marked ready, as strandkip/conventions decision
0011 describes. Check each finding against the code and answer it by
number before changing anything; add the label `review` to ask again.
Once every finding is answered, add the label `answered`: Lumo then
checks the answers against the code, once, and labels the pull
request `consensus` or `no-consensus` (decision 0012).
