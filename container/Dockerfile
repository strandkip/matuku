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

# The collector: sh, awk (Debian's is mawk), gzip, curl and kdig, and three
# small scripts. The Worker starts it, reads its results and stops it.
# buildpack-deps is a Docker official image: here, Debian with curl and
# the CA certificates. kdig, from Knot DNS, does the zone transfers.

FROM buildpack-deps:trixie-curl@sha256:0ef1f7985094f84de459839374fcab108f9d03dd4b324b68bdc6daf7a7905f4c

RUN apt-get update \
 && apt-get install -y --no-install-recommends knot-dnsutils \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --system --no-create-home matuku \
 && install -d -o matuku -g matuku -m 0700 /var/matuku

COPY collect results zone.awk /usr/local/libexec/matuku/

USER matuku
CMD ["/usr/local/libexec/matuku/collect"]
