# matuku

Which DS algorithms and digest types each TLD's registry accepts, with
dated evidence that anyone can check. When it is finished, it will be
able to say, for example, that algorithm 8 with digest type 2 is
published in COM, since when, and show the signed DNS answer that
proves it.

The matuku, or Australasian bittern, is more often detected than seen.

## What it does so far

This is the trial run, and there is no site yet. Each day it asks CZDS,
ICANN's Centralized Zone Data Service, for a new token and the list of
the TLD zones the maintainer's account may download, and notes which
have arrived and which have gone. Then it reads two zones, a small one
and COM, once each, and prints counts to a log that only the maintainer
can see: delegations, signed delegations, and how many use each pair of
algorithm and digest type. That tells us how big COM is, how long it
takes, and whether the files are in the form we expect.

A Cloudflare Worker keeps the time and holds the CZDS credentials. It
starts a Container that runs `curl | gzip -dc | awk` on each zone in
turn. No zone is ever written to disk, and no name from one is kept or
printed.

The results will be at https://tldparams.org, which has nothing to show
yet.

## What comes next

1. Collecting every zone each day, a signed DNS answer as proof for each
   pair seen in each TLD, and pages: algorithms and digest types across
   the TLDs, and each TLD at a glance.
2. Statements from registry operators, such as an archived web page or
   an e-mail, added to this repository by pull request.
3. Charts over time.
4. Other kinds of evidence, such as DNSSEC practice statements and
   tests over EPP.

The design and its reasons are in
[docs/decisions/0002-design.md](docs/decisions/0002-design.md).

## Problems and suggestions

Open an [issue](https://github.com/strandkip/matuku/issues) or a pull
request.

## What is kept, and for how long

The Worker's log is kept by Cloudflare for seven days. The Worker itself
keeps two things until the first release replaces them: the last counts
for each zone in the trial, each overwriting the one before; and, for
each zone CZDS offers, the first and last day of each time it was on the
list, which grows only when a zone leaves and comes back. Nothing else
is kept
([decision 0003](docs/decisions/0003-what-we-take-from-czds.md)).

## Building and testing

`make test` runs the tests, which need Node.js 22.6 or later, a POSIX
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

This repository follows the
[Strandkip conventions](https://github.com/strandkip/conventions),
except where [docs/decisions](docs/decisions/) says otherwise.
