#
# Copyright (c) 2026 Joe Abley
#
# Permission to use, copy, modify, and distribute this software for any
# purpose with or without fee is hereby granted, provided that the above
# copyright notice and this permission notice appear in all copies.
#
# THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
# WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
# MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
# ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
# WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
# ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
# OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
#
# Where any part of this software is not protected by copyright, the
# author claims no rights in it, and anyone may use, copy, modify and
# distribute it for any purpose without restriction. The disclaimer
# above applies to it too.
#
# POSIX make. `make test` needs only Node.js 22.6 or later, a POSIX
# shell and awk, no packages, so that it runs on OpenBSD as well as
# Linux. The other targets need `npm ci` first, which installs wrangler
# and TypeScript; `make build` needs Docker too, for the Container.

.POSIX:

NODE =		node
SH =		sh
TESTFLAGS =	--experimental-strip-types --no-warnings --test \
		--test-timeout=60000

all: test

test:
	$(NODE) $(TESTFLAGS) test/*.test.ts
	SH=$(SH) $(SH) tests/run-tests.sh
	$(SH) tools/check-licence

regress: test

typecheck:
	npx tsc --noEmit

# The site's drawing, from art/ into the Worker.
art:
	$(NODE) --experimental-strip-types --no-warnings tools/art.ts

lint:
	shellcheck -S warning container/collect container/results \
	    tests/run-tests.sh tests/stubs/curl tests/stubs/kdig

# Bundles the Worker and builds the Container's image as a deploy would,
# without deploying them.
build:
	npx wrangler deploy --dry-run --outdir .wrangler/dry-run

check: test typecheck build

.PHONY: all test regress typecheck art lint build check
