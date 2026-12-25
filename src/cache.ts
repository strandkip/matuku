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
 * Keeping pages in Cloudflare's cache, so that each is made from the database
 * at most once in five minutes in each of its data centres, however many
 * people ask. The cache is passed in, so that the tests can check it.
 */

import { viewOf } from "./html.ts";
import { answer, MAX_AGE, type Site } from "./site.ts";

export type Kept = {
	match(key: string): Promise<Response | undefined>;
	put(key: string, response: Response): Promise<void>;
};

// What a page is kept under. The front page depends on its query, and no other
// page does. Only the part that means something counts, so that nobody can
// have the page made again and again by adding nonsense.
export function keyOf(url: URL): string {
	const key = new URL(url.pathname, url.origin);
	if (url.pathname === "/") {
		const view = viewOf(url.searchParams);
		key.searchParams.set("sort",
		    (view.other ? "-" : "") + view.sort);
		key.searchParams.set("page", String(view.page));
	}
	return key.href;
}

export async function answerKept(request: Request, site: Site, cache: Kept,
    later: (p: Promise<unknown>) => void, now = Date.now()):
    Promise<Response> {
	const url = new URL(request.url);
	// The gull and the style sheet are not made from anything, and a lookup
	// is only a redirect.
	if (request.method !== "GET" || ["/ds/lookup", "/gull.svg",
	    "/style.css"].includes(url.pathname))
		return answer(request, site, now);
	const key = keyOf(url);
	const kept = await cache.match(key);
	if (kept !== undefined) {
		// Cloudflare puts the zone's own max-age, four hours, on what
		// comes out of its cache, and browsers would then show old pages.
		const response = new Response(kept.body, kept);
		response.headers.set("Cache-Control", MAX_AGE);
		return response;
	}
	const response = await answer(request, site, now);
	if (response.status === 200)
		later(cache.put(key, response.clone()));
	return response;
}
