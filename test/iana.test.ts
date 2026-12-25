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
import { IanaError, lookup, parseRegistry, parseTlds } from "../src/iana.ts";
import { manyTlds, tldList } from "./helpers.ts";

// Made-up registries, in the form of IANA's.
function record(value: string, description: string,
    columns: Record<string, string> = {}, more = ""): string {
	const tag = "signing" in columns ? "number" : "value";
	return `<record><${tag}>${value}</${tag}>` +
	    `<description>${description}</description>` +
	    Object.entries(columns).map(([k, v]) =>
		v === "" ? `<${k}/>` : `<${k}>${v}</${k}>`).join("") +
	    `${more}</record>\n`;
}

function alg(value: string, description: string, signing = "",
    usesigning = "", usevalid = "", more = ""): string {
	return record(value, description, { signing, usesigning, usevalid },
	    more);
}

function registry(id: string, records: string[]): string {
	return `<?xml version='1.0' encoding='UTF-8'?>\n` +
	    `<registry xmlns="http://www.iana.org/assignments" id="${id}">` +
	    `<title>T</title><updated>2026-12-03</updated>` +
	    `<registry id="${id}-1"><title>N &amp; M</title>` +
	    `<note>See <xref type="rfc" data="rfc9904"/>.</note>\n` +
	    `${records.join("")}</registry>\n` +
	    `<registry id="other"><record><value>0</value></record></registry>` +
	    `</registry>`;
}

const ALGORITHMS = [
	alg("0", "Delete DS", "N"),
	alg("1", "Old (DEPRECATED)", "N", "MUST NOT", "MUST NOT"),
	alg("2", "Not for zones", "N"),
	alg("3", "Broken", "Y", "MUST NOT", "MUST NOT"),
	alg("4", "Reserved"),
	alg("5", "Fading", "Y", "MUST NOT", "RECOMMENDED"),
	alg("6", "Good", "Y", "RECOMMENDED", "RECOMMENDED",
	    `<mnemonic>GOOD</mnemonic><xref type="rfc" data="rfc1"/>` +
	    `<xref type="text">informational</xref>` +
	    `<xref type="draft" data="draft-x-00"/>`),
	alg("7", "New", "Y", "MAY", "MAY"),
	alg("8-252", "Unassigned"),
	alg("253", "private algorithm", "Y", "MAY", "MAY"),
	alg("254-255", "Reserved"),
];

const digest = (v: string, d: string, usedeleg?: string, usevalid?: string) =>
    record(v, d, usedeleg === undefined ? {} :
	{ usedeleg, usevalid: usevalid! });

const DIGESTS = [
	digest("0", "Reserved", "MUST NOT", "MUST NOT"),
	digest("1", "Short", "MUST NOT", "RECOMMENDED"),
	digest("2", "Long", "RECOMMENDED", "RECOMMENDED"),
	digest("3", "Gone", "MUST NOT", "MUST NOT"),
	digest("4-252", "Unassigned"),
	digest("253-254", "Reserved for Private Use"),
	digest("255", "Unassigned"),
];

const NOT_ZONES = "not-for-zone-signing";
const NOT_VALIDATE = "must-not-validate";
const NOT_DELEGATE = "must-not-delegate";

test("algorithms are accepted and denied as the draft has it", () => {
	const r = parseRegistry("algorithms",
	    registry("dns-sec-alg-numbers", ALGORITHMS));
	assert.equal(r.updated, "2026-12-03");
	assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 100, 253, 255].map((n) =>
	    [n, lookup(r, n).deny]), [
	    [0, [NOT_ZONES]],
	    [1, [NOT_ZONES, NOT_VALIDATE]],
	    [2, [NOT_ZONES]],
	    [3, [NOT_VALIDATE]],
	    [4, [NOT_ZONES]],
	    // MUST NOT sign with it, but it is still validated.
	    [5, []],
	    [6, []],
	    [7, []],
	    [100, [NOT_ZONES]],
	    // Private use.
	    [253, []],
	    [255, [NOT_ZONES]],
	]);
	assert.equal(lookup(r, 5).use, "MUST NOT");
	assert.deepEqual(lookup(r, 6), { from: 6, to: 6, description: "Good",
	    mnemonic: "GOOD", use: "RECOMMENDED", validate: "RECOMMENDED",
	    deny: [], references: [
		{ type: "rfc", data: "rfc1" },
		{ type: "draft", data: "draft-x-00" }] });
});

test("digest types too, private use being denied", () => {
	const r = parseRegistry("digests", registry("ds-rr-types", DIGESTS));
	assert.deepEqual([0, 1, 2, 3, 9, 254].map((n) =>
	    [n, lookup(r, n).deny]), [
	    [0, [NOT_DELEGATE, NOT_VALIDATE]],
	    [1, [NOT_DELEGATE]],
	    [2, []],
	    [3, [NOT_DELEGATE, NOT_VALIDATE]],
	    [9, ["no-level"]],
	    [254, ["no-level"]],
	]);
	assert.throws(() => lookup(r, 256), RangeError);
});

test("a registry that is not as expected is refused", () => {
	const good = registry("ds-rr-types", DIGESTS);
	const bad = [
	    "",
	    "<html>Not found</html>",
	    good.slice(0, 400),
	    good.replace("2026-12-03", "lately"),
	    good.replace("ds-rr-types-1", "ds-rr-types-2"),
	    good.replace("<usevalid>RECOMMENDED", "<usevalid>PERHAPS"),
	    good.replace("<value>2<", "<value>two<"),
	    good.replace("<value>2<", "<value>3<"),
	    good.replace("<value>255<", "<value>256<"),
	    good.replace(digest("255", "Unassigned"), ""),
	    good.replace("<description>Long</description>", ""),
	];
	for (const xml of bad)
		assert.throws(() => parseRegistry("digests", xml), IanaError,
		    xml.slice(0, 60));
});

test("the list of TLDs is read only if it is whole", () => {
	const some = manyTlds("com", "xn--p1ai");
	assert.deepEqual(parseTlds(tldList(some)), some);
	for (const bad of ["", "<html></html>", tldList(["com"]),
	    tldList(some).slice(1), tldList([...some, "com"]),
	    tldList([...some, "co.uk"]), tldList([...some, "<b>"])])
		assert.throws(() => parseTlds(bad), IanaError);
});
