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
import { parseRegistry } from "../src/iana.ts";
import { NO_OFFERS, update } from "../src/offers.ts";
import { parseResults } from "../src/report.ts";
import { CloudStore } from "../src/store.ts";
import { database, iana, MemoryBucket, report } from "./helpers.ts";

const [ONE, TWO, THREE] = ["2026-12-26", "2026-12-27", "2026-12-28"];

async function open() {
	const { db, d1 } = await database();
	const bucket = new MemoryBucket();
	const store = new CloudStore(d1, bucket as unknown as R2Bucket);
	const rows = (sql: string) => db.prepare(sql).all().map(
	    (r: object) => Object.values(r));
	return { store, bucket, rows };
}

const reports = (text: string) => parseResults(text).reports;

test("a day's totals are kept, and a zone not read has none", async () => {
	const { store, rows } = await open();
	const day = reports(report("com") + report("org", { curl: "18" }));
	await store.readings(ONE, day);
	// Again, as after an answer that was lost.
	await store.readings(ONE, day);
	await store.readings(ONE, []);
	assert.deepEqual(rows(`SELECT tld, day, started, why, serial,
	    delegations, signed FROM readings`), [
	    ["com", ONE, 1766733420000, null, 2026122500, 4, 3],
	    ["org", ONE, 1766733420000,
		"the download failed: curl 18, HTTP 200", 2026122500, 4, 3]]);
	assert.deepEqual(rows("SELECT * FROM totals"),
	    [["com", ONE, 8, 2, 1], ["com", ONE, 13, 2, 2]]);
});

test("a transfer that failed, or was cut short, has no totals", async () => {
	const { store, rows } = await open();
	const axfr = (zone: string, changes: Record<string, string>) =>
	    report(zone, changes).replace(/(curl|gzip)\t0\n/g, "");
	await store.readings(ONE, reports(axfr("se", { kdig: "0" }) +
	    axfr("nu", { kdig: "1" }) + axfr("ee", { kdig: "0",
	    last_soa: "0" }) + report("com")));
	assert.deepEqual(rows("SELECT tld, why, source FROM readings"), [
	    ["com", null, "czds"],
	    ["ee", "the file does not end with the zone's SOA", "axfr"],
	    ["nu", "the transfer failed: kdig 1", "axfr"],
	    ["se", null, "axfr"]]);
	assert.deepEqual(rows("SELECT DISTINCT tld FROM totals"),
	    [["com"], ["se"]]);
	assert.deepEqual(rows("SELECT tld, source FROM tlds WHERE tld < 'f'"),
	    [["com", "czds"], ["ee", "axfr"]]);
});

test("a zone's report replaces an earlier one for the day", async () => {
	const { store, rows } = await open();
	await store.readings(ONE, reports(report("com") + report("org")));
	await store.readings(TWO, reports(report("com")));
	await store.readings(ONE, reports(
	    report("com").replace("pair\t8\t2\t1\n", "")));
	assert.deepEqual(rows("SELECT * FROM totals"),
	    [["com", ONE, 13, 2, 2], ["com", TWO, 8, 2, 1],
	    ["com", TWO, 13, 2, 2], ["org", ONE, 8, 2, 1],
	    ["org", ONE, 13, 2, 2]]);
	await store.readings(ONE, reports(report("org", { curl: "18" })));
	assert.deepEqual(rows(`SELECT * FROM totals WHERE tld = 'org'`), []);
});

test("a pair keeps its first day, and its last", async () => {
	const { store, rows } = await open();
	const without = report("com").replace("pair\t8\t2\t1\n", "")
	    .replace("pair\t13\t2\t2", "pair\t13\t2\t9");
	await store.readings(ONE, reports(report("com")));
	await store.readings(TWO, reports(without));
	await store.readings(THREE, reports(report("com", { gzip: "1" })));
	assert.deepEqual(rows("SELECT * FROM sightings"),
	    [["com", 8, 2, ONE, ONE, 1], ["com", 13, 2, ONE, TWO, 9]]);
});

test("spans of days on which zones were offered", async () => {
	const { store, rows } = await open();
	let offers = NO_OFFERS;
	for (const [day, zones] of [[ONE, ["com", "org"]], [TWO, ["com"]],
	    [THREE, ["com", "org"]]] as [string, string[]][]) {
		offers = update(offers, day, zones).offers;
		await store.offered(day, 1, offers);
	}
	assert.deepEqual(rows("SELECT * FROM offers"),
	    [["com", ONE, THREE], ["org", ONE, ONE], ["org", THREE, THREE]]);
	assert.deepEqual(rows("SELECT * FROM days"),
	    [[ONE, 1, 2], [TWO, 1, 1], [THREE, 1, 2]]);
});

test("the day's file holds all of the day and nothing else", async () => {
	const { store, bucket } = await open();
	await store.offered(ONE, 1, update(NO_OFFERS, ONE,
	    ["com", "org", "nl"]).offers);
	await store.readings(ONE, reports(report("com") +
	    report("org", { curl: "18" })));
	await store.readings(TWO, reports(report("nl")));
	await store.finish(ONE);
	assert.deepEqual([...bucket.objects.keys()],
	    [`totals/2026/${ONE}.json`]);
	const file = JSON.parse([...bucket.objects.values()][0]!);
	assert.equal(file.day, ONE);
	assert.deepEqual(file.offered, ["com", "nl", "org"]);
	assert.deepEqual(file.readings.map((r: any) => [r.tld, r.why]),
	    [["com", null], ["org", "the download failed: curl 18, HTTP 200"]]);
	assert.deepEqual(file.totals, [
	    { tld: "com", algorithm: 8, digest_type: 2, delegations: 1 },
	    { tld: "com", algorithm: 13, digest_type: 2, delegations: 2 }]);
});

test("each version of a registry is kept once", async () => {
	const { store, bucket, rows } = await open();
	const xml = iana("digests");
	const later = xml.replace("2026-12-03", "2027-01-04");
	for (const [x, at] of [[xml, 1], [xml, 2], [later, 3]] as const)
		await store.registry("digests", x, parseRegistry("digests", x),
		    at);
	assert.deepEqual(rows(`SELECT name, updated, first_seen, last_seen
	    FROM registries ORDER BY updated`),
	    [["digests", "2026-12-03", 1, 2], ["digests", "2027-01-04", 3, 3]]);
	assert.deepEqual([...bucket.objects.values()], [xml, later]);
	assert.deepEqual(rows("SELECT object FROM registries").flat().sort(),
	    [...bucket.objects.keys()].sort());
});
