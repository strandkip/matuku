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
import { BELOW, belowVariable, wrongBelow } from "../src/below.ts";
import { MAX_VARIABLE } from "../src/run.ts";

test("every zone in zones.json can be used, and is there once", () => {
	for (const b of BELOW)
		assert.equal(wrongBelow(b), null, b.tld);
	const tlds = BELOW.map((b) => b.tld);
	assert.deepEqual(tlds, [...new Set(tlds)].sort());
	const zones = BELOW.flatMap((b) => b.zones);
	assert.equal(new Set(zones).size, zones.length);
	assert.ok(belowVariable().length < MAX_VARIABLE);
});

test("a zone that is not directly below its TLD is refused", () => {
	const good = { tld: "ee", zones: ["org.ee", "lib.ee"], by: "Someone" };
	assert.equal(belowVariable([good]), "org.ee lib.ee");
	for (const bad of [{ zones: [] }, { zones: ["org.uk"] }, { by: "" },
	    { zones: ["ee"] }, { zones: ["a.org.ee"] }, { zones: ["o g.ee"] },
	    { zones: ["org.ee", ".ee"] }, { tld: "" }, { tld: "e" }]) {
		assert.notEqual(wrongBelow({ ...good, ...bad }), null,
		    JSON.stringify(bad));
		assert.equal(belowVariable([{ ...good, ...bad }]), "");
	}
});
