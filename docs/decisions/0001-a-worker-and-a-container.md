# 0001. A Worker in TypeScript, and a Container of sh and awk

- **Status:** Accepted (Joe, 25 December 2026)
- **Recorded:** 25 December 2026

## Decision

matuku runs on Cloudflare Workers, on the maintainer's Workers Paid
account, and its Worker is written in TypeScript. Zones are read by a
Cloudflare Container that the Worker starts, with curl, gzip and awk
under POSIX sh. GitHub holds the code, runs its tests and deploys it,
and does no collecting.

## Reason

COM is perhaps 5.5 GB compressed and 22 GB unpacked. A Worker could just
about parse it within its CPU limit, but the whole download would have
to fit in the 15 minutes a cron may run. A Container has no such limit,
and a pipeline of curl, gzip and awk reads a zone in 13 MB of memory
without storing it.

GitHub Actions has the room as well, but its terms rule out work
unrelated to a repository's own software, on free and paid plans alike,
and the maintainer does not want to risk the account.

A Container costs between nothing and about $1.25 a month, for up to
four hours a day on the `basic` size. Left running all month it would
cost about $20, so the Worker stops it after four hours.

As with rootchanges and korimako, the tests of the TypeScript run on
plain Node.js, so it keeps to erasable syntax and has no runtime
dependencies.

## Details

- Containers' `durable_object` scheduling policy is a public beta, but
  the older policy is deprecated (Cloudflare's documentation, December
  2026).
- The Container opens no port and has no address. The Worker runs a
  command in it once a minute to read its results, so there is no way in
  for anyone else.
- The image is a Docker official image, pinned by its digest, with our
  scripts added, so that building it fetches no packages.
