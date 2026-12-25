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

import assert from "node:assert/strict";
import { test } from "node:test";
import { isOffered, NO_OFFERS, update } from "../src/offers.ts";

test("arrivals, departures and returns are noted by day", () => {
	let { offers, change } = update(NO_OFFERS, "2026-12-25",
	    ["org", "com"]);
	assert.deepEqual(change, { arrived: ["com", "org"], left: [] });

	({ offers, change } = update(offers, "2026-12-26", ["com", "museum"]));
	assert.deepEqual(change, { arrived: ["museum"], left: ["org"] });
	assert.equal(isOffered(offers, "org"), false);
	assert.equal(isOffered(offers, "com"), true);

	// A zone that has left leaves once, not every day.
	({ offers, change } = update(offers, "2026-12-27", ["com", "museum"]));
	assert.deepEqual(change, { arrived: [], left: [] });

	({ offers, change } = update(offers, "2026-12-28",
	    ["com", "museum", "org"]));
	assert.deepEqual(change, { arrived: ["org"], left: [] });
	assert.deepEqual(offers.zones, {
		com: [{ from: "2026-12-25", last: "2026-12-28" }],
		museum: [{ from: "2026-12-26", last: "2026-12-28" }],
		org: [{ from: "2026-12-25", last: "2026-12-25" },
		    { from: "2026-12-28", last: "2026-12-28" }],
	});
});

test("days on which CZDS could not be asked end nothing", () => {
	const { offers } = update(NO_OFFERS, "2026-12-25", ["com"]);
	const later = update(offers, "2026-12-29", ["com"]);
	assert.deepEqual(later.change, { arrived: [], left: [] });
	assert.deepEqual(later.offers.zones.com,
	    [{ from: "2026-12-25", last: "2026-12-29" }]);
});

test("a zone never seen is not offered", () => {
	assert.equal(isOffered(NO_OFFERS, "com"), false);
});
