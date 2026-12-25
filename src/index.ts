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
 * The Worker. Its cron collects the zones' totals each day, and the rest is
 * the site.
 */

import type { Env } from "./collector.ts";
import { answer } from "./site.ts";

export { Collector } from "./collector.ts";

export default {
	// Pages are made from the database at most once in five minutes in
	// each of Cloudflare's data centres, however many people ask.
	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		if (request.method !== "GET" || url.pathname === "/ds/lookup")
			return answer(request, env);
		// Nothing after a ? changes a page.
		const key = new URL(url.pathname, url.origin).href;
		const kept = await caches.default.match(key);
		if (kept !== undefined)
			return kept;
		const response = await answer(request, env);
		if (response.status === 200)
			ctx.waitUntil(caches.default.put(key, response.clone()));
		return response;
	},
	async scheduled(_controller, env) {
		await env.COLLECTOR.getByName("czds").hour();
	},
} satisfies ExportedHandler<Env>;
