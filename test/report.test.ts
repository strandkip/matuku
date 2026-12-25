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
import { parseResults, unread } from "../src/report.ts";
import { DONE, report } from "./helpers.ts";

test("results are read, pairs in order", () => {
	const { reports, cpu, done } = parseResults(report("museum") +
	    report("com") + DONE);
	assert.equal(done, true);
	assert.equal(cpu, "0m1.500000s 0m0.250000s");
	assert.deepEqual(reports.map((r) => r.zone), ["museum", "com"]);
	assert.equal(reports[1]!.numbers.delegations, 4);
	assert.equal(reports[1]!.numbers.seconds, 1.5);
	assert.equal(reports[1]!.modified, "Fri, 25 Dec 2026 00:10:00 GMT");
	assert.deepEqual(reports[1]!.pairs, [
	    { algorithm: 8, digestType: 2, delegations: 1 },
	    { algorithm: 13, digestType: 2, delegations: 2 }]);
});

test("a report cut short is left out", () => {
	const text = report("museum") + report("com");
	const { reports, done } = parseResults(
	    text.slice(0, text.lastIndexOf("end")));
	assert.deepEqual(reports.map((r) => r.zone), ["museum"]);
	assert.equal(done, false);
	// The next results begin after the last whole report.
	assert.equal(parseResults(text.slice(0, text.lastIndexOf("end")))
	    .lines, report("museum").split("\n").length - 1);
	// One zone's end does not finish another's report.
	assert.deepEqual(parseResults(report("com").replace("end\tcom",
	    "end\torg")).reports, []);
	assert.deepEqual(parseResults(""),
	    { reports: [], cpu: null, done: false, lines: 0 });
});

test("a zone counts as read only if all of it was", () => {
	const why = (changes: Record<string, string>) =>
	    unread(parseResults(report("com", changes)).reports[0]!);
	assert.equal(why({}), null);
	assert.match(why({ last_soa: "0" })!, /does not end/);
	assert.match(why({ curl: "22", http: "404" })!, /curl 22, HTTP 404/);
	assert.match(why({ gzip: "1" })!, /did not unpack/);
	assert.match(why({ awk: "2" })!, /could not be counted/);
	assert.match(why({ first_soa: "0" })!, /does not begin/);
	assert.match(why({ curl: "" })!, /failed/);
});
