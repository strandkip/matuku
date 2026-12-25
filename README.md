# matuku

Which DS algorithms and digest types each TLD's registry accepts, with
dated evidence that anyone can check. It can say, for example, that
algorithm 8 with digest type 2 is published in COM, since when, and show
the signed DNS answer that proves it. The results are at
https://tldparams.org.

The matuku, or Australasian bittern, is more often detected than seen.

## What it does so far

Each day it fetches IANA's registries of DNSSEC algorithms and digest
types, and its list of TLDs. Then it asks CZDS, ICANN's Centralized Zone Data Service, for a new
token and the list of the TLD zones the maintainer's account may download,
and notes which have arrived and which have gone. Then it reads every one
of them, and keeps totals: delegations, signed delegations, and how many
use each pair of algorithm and digest type. Then it does the same for the
zones that their registries offer by zone transfer, the root zone among
them, which [transfers.json](transfers.json) lists.

For each pair found in a TLD, it then asks one of the TLD's own servers
for the SOA of one name that has it, and gets a referral with the signed
DS records. It keeps that answer, with those needed to validate it from
the root zone's keys. That is the proof, and anyone can check it without
trusting this site or CZDS. One name is
kept for each pair, and changes only when its DS goes.

A Cloudflare Worker keeps the time and holds the CZDS credentials. It
starts a Container that runs `curl | gzip -dc | awk`, or `kdig | awk`, on
each zone in turn. No zone is ever written to disk. For each pair, up to eight names
pass to the Worker to be looked up, and all but the one that proves the
pair are forgotten.

The site shows the algorithms and digest types across the TLDs, each TLD
at a glance, and each proof. It judges what it finds by the rules proposed
in
[draft-jabley-regext-allowable-dnssec-parameters](https://datatracker.ietf.org/doc/draft-jabley-regext-allowable-dnssec-parameters/),
applied to IANA's registries as they are that day. Every page has a text
version at the same address with `.txt`, and most have `.json`; the front
page's are https://tldparams.org/ds.txt and https://tldparams.org/ds.json.

What registries say they accept is in [statements.json](statements.json),
each with its source, and the site shows it apart from what has been seen.
If you run a registry and have published such a list, please tell us.

## What comes next

1. Charts over time.
2. Zones that are not TLDs, such as com.br and co.uk.
3. Other kinds of evidence, such as DNSSEC practice statements and
   tests over EPP.

The design and its reasons are in
[docs/decisions/0002-design.md](docs/decisions/0002-design.md).

## Problems and suggestions

Open an [issue](https://github.com/strandkip/matuku/issues) or a pull
request.

## What is kept, and for how long

The Worker's log, which holds only counts, errors and the names of TLDs,
is kept by Cloudflare for seven days. These are kept for good, since the
history is what the site is for: the days on which each zone was offered;
for each zone and day, whether it was read, its totals, and its file's
size, date and serial; the first proof of each pair in each TLD, and the
latest; each version of IANA's two registries; and the first and last days
on which IANA listed each TLD. All of
it together grows by about 10,000 short rows a day
([decision 0003](docs/decisions/0003-what-we-take-from-czds.md)).

## Building and testing

`make test` runs the tests, which need Node.js 22.13 or later, a POSIX
shell and awk, and nothing from the network. `npm ci && make check` also
checks the types and builds the Worker and the Container's image, which
needs Docker. [docs/setup.md](docs/setup.md) describes how to deploy it.
Every push to `main` that passes the tests is deployed.

## Licence

ISC; see [LICENCE](LICENCE). The code was written mostly with an AI
model (Claude, by Anthropic), and it is not settled whether copyright
applies to such code. Where it does, these are the terms, and where it
does not, nothing restricts its use: the end of LICENCE says so.

The gull is not covered by it, and all rights in the drawing are
reserved; see [LICENCE.artwork](LICENCE.artwork).

What the site publishes is not covered by it either. Its visualisations,
analysis and totals are under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its proofs name
domains, and may not be used for marketing or solicitation.

This repository follows the
[Strandkip conventions](https://github.com/strandkip/conventions),
except where [docs/decisions](docs/decisions/) says otherwise.
