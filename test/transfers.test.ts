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
import { TRANSFERS, variable, wrong, type Transfer } from
    "../src/transfers.ts";

const open: Transfer = { zone: "ee", servers: ["a.example", "192.0.2.1"],
    offered: "https://example.org/", by: "Someone" };
const keyed: Transfer = { ...open, zone: "ch", key: { name: "a-key",
    algorithm: "hmac-sha512", secret: "TSIG_CH" } };

test("every zone in transfers.json can be used, and is there once", () => {
	for (const t of TRANSFERS)
		assert.equal(wrong(t), null, t.zone);
	const zones = TRANSFERS.map((t) => t.zone);
	assert.deepEqual(zones, [...new Set(zones)].sort());
	// Room for them all, with their secrets, in one variable.
	assert.equal(variable(TRANSFERS, () => "A".repeat(88)).value.length <
	    10_000, true);
});

test("an entry that could do harm is noticed", () => {
	assert.equal(wrong(open), null);
	assert.equal(wrong(keyed), null);
	assert.equal(wrong({ ...open, zone: "." }), null);
	for (const bad of [{ zone: "co.uk" }, { zone: "a|b" }, { servers: [] },
	    { servers: ["a b"] }, { servers: ["a,b"] }, { offered: "x" },
	    { by: "" }])
		assert.notEqual(wrong({ ...open, ...bad }), null,
		    JSON.stringify(bad));
	for (const bad of [{ name: "a:b" }, { algorithm: "md5" },
	    { secret: "CZDS_PASSWORD" }, { secret: "c2VjcmV0" }])
		assert.notEqual(wrong({ ...keyed, key: { ...keyed.key!, ...bad } }),
		    null, JSON.stringify(bad));
});

test("a zone whose secret is missing or wrong waits, and no other", () => {
	assert.deepEqual(variable([open, keyed], (n) => n === "TSIG_CH" ?
	    " c2VjcmV0\n" : undefined), { value: "ee|a.example,192.0.2.1| " +
	    "ch|a.example,192.0.2.1|hmac-sha512:a-key:c2VjcmV0",
	    zones: ["ee", "ch"], waiting: [], refused: [] });
	for (const secret of [undefined, "", "not base64", "c2Vj|cmV0"]) {
		const v = variable([keyed, open], () => secret);
		assert.deepEqual(v, { value: "ee|a.example,192.0.2.1|",
		    zones: ["ee"], waiting: ["TSIG_CH"], refused: [] });
	}
});

test("an entry that cannot be used is left out, and said to be", () => {
	const v = variable([{ ...open, zone: "co.uk" }, open], () => undefined);
	assert.deepEqual([v.zones, v.value], [["ee"], "ee|a.example,192.0.2.1|"]);
	assert.deepEqual(v.refused, [{ zone: "co.uk",
	    why: "the zone is not a TLD or the root" }]);
});
