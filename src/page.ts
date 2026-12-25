/*
 * Copyright (c) 2026 Joe Abley
 *
 * Permission to use, copy, modify, and distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
 * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
 * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 *
 * Where any part of this software is not protected by copyright, the
 * author claims no rights in it, and anyone may use, copy, modify and
 * distribute it for any purpose without restriction. The disclaimer
 * above applies to it too.
 */

/*
 * What tldparams.org says until there is something to show: one page,
 * and no JavaScript.
 */

import { GULL } from "./art.data.ts";

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>tldparams</title>
<link rel="icon" type="image/svg+xml" href="/gull.svg">
<style>
body { margin: 4rem auto; max-width: 36rem; padding: 0 1.5rem;
  font: 1.125rem/1.5 system-ui, sans-serif; color: #22323f; background: #fff }
a { color: #1f4866 }
.gull { color: #526472; font-size: 1rem }
img { display: block; width: 12rem; height: 12rem; border-bottom: 3px solid #5f7a3d }
</style>
</head>
<body>
<img src="/gull.svg" width="192" height="192"
  alt="A gull dressed as a bittern, hiding badly in the reeds">
<h1>tldparams</h1>
<p>Which DNSSEC algorithms and digest types can you use in a DS record,
and in which top-level domains? This site will show the answers, with the
evidence for them. There is nothing to see yet.</p>
<p>It is being built at
<a href="https://github.com/strandkip/matuku">github.com/strandkip/matuku</a>,
which is also the place to report problems and make suggestions.</p>
<p class="gull">The gull? <i>Strandkip</i>, "beach chicken", is Dutch slang
for one, and this is a Strandkip project. This gull is dressed as a matuku,
the M&#257;ori name for the Australasian bittern: a brown, streaky bird that
stands very still among the reeds and is more often detected than seen. We find what registries
accept in much the same way, by the signs of it. The gull thinks that you
haven't noticed.</p>
</body>
</html>
`;

const HEADERS = {
	"Content-Security-Policy": "default-src 'none'; img-src 'self'; " +
	    "style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; " +
	    "frame-ancestors 'none'",
	"Referrer-Policy": "no-referrer",
	"X-Content-Type-Options": "nosniff",
	// Search engines should wait for the real thing.
	"X-Robots-Tag": "noindex",
};

export function answer(request: Request): Response {
	const head = request.method === "HEAD";

	if (request.method !== "GET" && !head)
		return new Response("Method Not Allowed\n", { status: 405,
		    headers: { ...HEADERS, "Allow": "GET, HEAD",
			"Content-Type": "text/plain; charset=utf-8" } });
	const path = new URL(request.url).pathname;
	if (path === "/gull.svg")
		return new Response(head ? null : GULL, { headers: { ...HEADERS,
		    "Cache-Control": "public, max-age=86400",
		    "Content-Type": "image/svg+xml" } });
	if (path !== "/")
		return new Response(head ? null : "Not Found\n", { status: 404,
		    headers: { ...HEADERS,
			"Content-Type": "text/plain; charset=utf-8" } });
	return new Response(head ? null : PAGE, { headers: { ...HEADERS,
	    "Cache-Control": "public, max-age=300",
	    "Content-Type": "text/html; charset=utf-8" } });
}
