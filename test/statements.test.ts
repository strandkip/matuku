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
import { stands, STATEMENTS, wrong, type Statement }
    from "../src/statements.ts";

const GOOD: Statement = { tlds: ["nl"], by: "A registry",
    kind: "documentation", title: "Rules", url: "https://registry.example/",
    checked: "2026-12-25", accepts: { algorithms: [13], digests: [2] },
    refuses: { algorithms: [5], digests: [1] }, quotation: "We take 13." };

test("the list of statements is as it should be", () => {
	assert.ok(STATEMENTS.length > 0);
	for (const s of STATEMENTS)
		assert.equal(wrong(s), null, s.tlds.join());
	// One that replaces another has to take its place.
	const tlds = STATEMENTS.flatMap((s) => s.tlds);
	assert.equal(new Set(tlds).size, tlds.length);
});

test("a statement that is wrong is noticed", () => {
	assert.equal(wrong(GOOD), null);
	assert.equal(wrong({ ...GOOD, tlds: [".", "arpa"] }), null);
	const bad: Partial<Statement>[] = [
		{ tlds: [] }, { tlds: [".nl"] }, { tlds: ["NL"] },
		{ kind: "rumour" as any }, { url: "http://registry.example/" },
		{ by: "" }, { quotation: "" }, { checked: "today" },
		{ dated: "2026" }, { dated: "2026-13-01" },
		{ dated: "2026-02-30" }, { dated: "2026-00-10" }, { lang: "ja" }, { translation: "Yes" },
		{ accepts: { algorithms: [256], digests: [] } },
		{ accepts: { algorithms: [5], digests: [] } },
		{ accepts: { algorithms: [], digests: [] } },
		{ refuses: { algorithms: [], digests: [], since: "2021" } },
	];
	for (const change of bad)
		assert.notEqual(wrong({ ...GOOD, ...change }), null,
		    JSON.stringify(change));
});

test("the first statement to mention a value counts", () => {
	const later = { ...GOOD, refuses: undefined,
	    accepts: { algorithms: [5, 8], digests: [] } };
	assert.deepEqual(Object.fromEntries(stands([GOOD, later]).get("nl")!),
	    { algorithms13: "accepts", digests2: "accepts",
	    algorithms5: "refuses", digests1: "refuses",
	    algorithms8: "accepts" });
});
