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
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { answerKept, keyOf, type Kept } from "../src/cache.ts";
import { typeOf } from "../src/data.ts";
import { parseRegistry, type Entry, type Registry } from "../src/iana.ts";
import { NO_OFFERS, update } from "../src/offers.ts";
import { parseResults } from "../src/report.ts";
import { FIRST_HOUR } from "../src/run.ts";
import { answer } from "../src/site.ts";
import type { Statement } from "../src/statements.ts";
import { CloudStore } from "../src/store.ts";
import { rough, RULES, SEEN, share, SOURCES, STATED, TERMS } from "../src/words.ts";
import { FILE, render } from "../tools/art.ts";
import { manyTlds, database, iana, MemoryBucket, report } from "./helpers.ts";

// Made-up registries: algorithms 5, 8, 13, 18, 19 and 253 are to be accepted, and
// digest types 2 and 4: not 253 and 254, which are for private use.
function registry(accept: Record<number, string>, denied: string): Registry {
	const entry = (n: number): Entry => ({ from: n, to: n,
	    description: accept[n] ?? "Unassigned",
	    mnemonic: accept[n] === undefined ? null : `N<${n}>`,
	    use: n === 5 ? "MUST NOT" : "MAY", validate: "MAY",
	    deny: accept[n] === undefined ? [denied as any] : [],
	    references: [] });
	return { updated: "2026-12-03",
	    entries: Array.from({ length: 256 }, (_, n) => entry(n)) };
}

const DAYS = ["2026-12-26", "2026-12-27"];

// COM read on both days, with 13/2, 8/2 on the first alone, and 18/2 and 1/1
// on the second; MUSEUM only on the first, and then not offered; ORG never.
// A statement, for one TLD.
const says = (tld: string, accepts: number[], refuses: number[]):
    Statement => ({ tlds: [tld], by: "R & Co", kind: "documentation",
    title: "Rules", url: "https://registry.example/?a&b",
    checked: "2026-12-25",
    accepts: { algorithms: accepts, digests: [2] },
    refuses: { algorithms: refuses, digests: [], since: "2021-08-22" },
    quotation: "\u3042 <b>", lang: "ja", translation: "Yes & no" });

async function make(options: { empty?: boolean; unread?: boolean;
    statements?: Statement[] } = {}) {
	const { db, d1 } = await database();
	const bucket = new MemoryBucket();
	const store = new CloudStore(d1, bucket as unknown as R2Bucket);
	const site = { DB: d1, BUCKET: bucket as unknown as R2Bucket,
	    statements: options.statements ?? [] };
	const ask = (path: string, method = "GET", now?: number) => answer(
	    new Request(`https://tldparams.org${path}`, { method }), site, now);
	const get = async (path: string, now?: number) =>
	    (await ask(path, "GET", now)).text();
	const made = { ask, get, site, store, bucket, db };
	if (options.empty)
		return made;
	const xml = iana("algorithms");
	// An older version of the registry, to be passed over.
	await store.registry("algorithms", xml, parseRegistry("algorithms", xml),
	    1);
	await store.registry("algorithms", "new", registry({ 5: "Five",
	    8: "Eight", 13: "Thirteen", 18: "Eighteen", 19: "Nineteen",
	    253: "Private", 254: "Private too" },
	    "must-not-validate"), 2);
	await store.registry("digests", "new", { ...registry({ 2: "Two", 4: "Four" },
	    "must-not-delegate"), entries: registry({ 2: "Two", 4: "Four" },
	    "must-not-delegate").entries.map((e) => e.from !== 253 &&
		e.from !== 254 ? e : { ...e,
		description: "Reserved for Private Use" }) }, 2);
	if (options.unread)
		return made;
	const only = (zone: string, pairs: string, changes = {}) =>
	    report(zone, changes).replace(/(pair.*\n)+/, pairs);
	let offers = NO_OFFERS;
	for (const [day, zones, text] of [
	    [DAYS[0], ["com", "museum", "org"], only("com", "pair\t13\t2\t2000\n" +
		"pair\t8\t2\t7\n") + only("museum", "pair\t13\t2\t1\n") +
		only("org", "", { gzip: "1" })],
	    [DAYS[1], ["com", "org"], only("com", "pair\t13\t2\t2100\n" +
		"pair\t18\t2\t1\npair\t1\t1\t3\n") +
		only("org", "", { gzip: "1" })]] as [string, string[], string][]) {
		offers = update(offers, day, zones).offers;
		await store.offered(day, 1, offers);
		await store.readings(day, parseResults(text).reports);
	}
	return made;
}

// The response to "one.com. IN DS", with one DS.
const RESPONSE = Uint8Array.from([0, 0, 0x84, 0, 0, 1, 0, 1, 0, 0, 0, 0,
    3, 111, 110, 101, 3, 99, 111, 109, 0, 0, 43, 0, 1,
    0xc0, 12, 0, 43, 0, 1, 0, 0, 14, 16, 0, 6, 0, 1, 13, 2, 0xab, 0xcd]);

// The referral for "one.com. IN SOA": a name server, and the same DS.
const REFERRAL = Uint8Array.from([0, 0, 0x80, 0, 0, 1, 0, 0, 0, 2, 0, 0,
    3, 111, 110, 101, 3, 99, 111, 109, 0, 0, 6, 0, 1,
    0xc0, 12, 0, 2, 0, 1, 0, 0, 14, 16, 0, 5, 2, 110, 115, 0xc0, 12,
    0xc0, 12, 0, 43, 0, 1, 0, 0, 14, 16, 0, 6, 0, 1, 13, 2, 0xab, 0xcd]);

const proof = (at: number, server = "192.0.2.1", verdict = "valid") => ({
	tld: "com", algorithm: 13, digestType: 2, name: "one.com",
	verdict: verdict as "valid", answers: [{ question: "one.com. IN DS",
	server, at, response: RESPONSE }] });

const rowOf = (page: string, start: string): string =>
    page.split("<tr").find((r) => r.includes(start)) ?? "";

test("the front page has every value the draft accepts, however rare",
    async () => {
	const { get } = await make();
	const page = await get("/");
	const heads = [...page.matchAll(
	    /class="alg" href="\/ds\/algorithm\/(\d+)"/g)].map((m) => m[1]);
	// The post-quantum ones first.
	// What would be denied comes last, and only what has been seen.
	assert.deepEqual(heads, ["18", "19", "5", "8", "13", "253", "254", "1"]);
	assert.match(page, /colspan="6">Post-Quantum Algorithms<[^]*algorithm\/19"[^]*colspan="6">Traditional Algorithms<[^]*algorithm\/13"[^]*colspan="6">Private-Use Algorithms<[^]*algorithm\/253"/);
	const cells = (n: number) => [...rowOf(page,
	    `class="alg" href="/ds/algorithm/${n}"`)
	    .matchAll(/<td><(?:a|div)[^>]*>(.*?)<\/(?:a|div)><\/td>/gs)]
	    .map((m) => m[1]);
	assert.deepEqual(cells(13), ["100%<small>2</small>", "none",
	    "none", "none", "none"]);
	assert.deepEqual(cells(18), ["50%<small>1</small>", "none",
	    "none", "none", "none"]);
	assert.deepEqual(cells(19), ["none", "none", "none", "none", "none"]);
	// One fold at the foot of the page has the rest.
	assert.deepEqual([...page.matchAll(/<summary>([^<]*)/g)]
	    .map((m) => m[1]), ["More Information"]);
	assert.deepEqual([...page.slice(page.indexOf("<details>"))
	    .matchAll(/<h3>([^<]*)<\/h3><p>[^<]/g)].map((m) => m[1]),
	    [SEEN, STATED, RULES, SOURCES, TERMS].map(([title]) => title));
	// The grid says all this, so no list says it again.
	assert.ok(!page.includes("<h2>Post-quantum algorithms</h2>"));
	assert.match(page, /signing <b class="warn">MUST NOT<\/b>/);
});

test("what the draft would deny is there, marked, where it is seen",
    async () => {
	const { get, store } = await make();
	const front = await get("/");
	const grid = front.slice(front.indexOf('<table class="grid'),
	    front.indexOf("</table>"));
	assert.match(grid, /colspan="2" class="over">Would be accepted<[^]*colspan="3" class="over denied">Would be denied</);
	assert.deepEqual([...grid.slice(0, grid.indexOf("</thead>"))
	    .matchAll(/href="\/ds\/digest\/(\d+)"/g)].map((m) => m[1]),
	    ["2", "4", "1", "253", "254"]);
	assert.match(grid, /<strong>254<\/strong><br>Private Use</);
	const row = (page: string, n: number) => rowOf(page.slice(
	    page.indexOf('<table class="grid')), `href="/ds/algorithm/${n}"`);
	// Its own row and column, amber; the pairs not seen say so.
	assert.match(row(front, 1), /none<\/div><\/td><td>[^]*none<\/div><\/td><td><a class="cell denied s4"[^>]*>50%<small>1</);
	assert.match(row(front, 13), /(<td><div class="cell none">none<\/div><\/td>){4}<\/tr>/);
	assert.doesNotMatch(grid, /<td><\/td>/);
	assert.doesNotMatch(row(front, 13), /denied/);
	assert.match(front, /would have\s+registries deny these/);
	// None of it is folded away.
	assert.doesNotMatch(front, /<summary>Seen, but/);

	const com = await get("/ds/tld/com");
	assert.doesNotMatch(com, /<td><\/td>/);
	assert.match(row(com, 1), /<a class="cell denied s6"[^>]*>Seen<small>3</);
	// One that has none has only those for private use.
	const museum = await get("/ds/tld/museum");
	assert.deepEqual([...museum.matchAll(
	    /<th scope="col"><a href="\/ds\/digest\/(\d+)"/g)].map((m) => m[1]),
	    ["2", "4", "253", "254"]);
	// Without its zone there is no information on these either.
	assert.match(row(await get("/ds/tld/org"), 13),
	    /(<td><span class="gap"[^>]*><\/span><\/td>){4}<\/tr>/);

	const { table } = await listed(get, "/");
	assert.match(table, /<tr class="over"><td><td><th\s+scope="colgroup" colspan="9">Would be accepted<[^]*colspan="4" class="denied">Would be denied</);
	assert.match(table, /id="by-a1"[^]*id="by-d1"[^]*id="by-d253"[^>]*><a [^>]*>253<[^]*id="by-d254"/);
	assert.match(rowOf(table, ">com<"), /<td class="denied"><i>seen<\/i><td class="denied"><i>seen<\/i>(<td class="denied"><b>not observed<\/b>){2}<\/tr>/);
	assert.match(rowOf(table, ">museum<"), /(<td class="denied"><b>not observed<\/b>){4}<\/tr>/);
	assert.match(rowOf(table, ">org<"), /<td class="denied"><span class="gap"/);
	// An accepted algorithm with a denied digest type is denied too.
	await store.readings("2026-12-27", parseResults(report("museum", {})
	    .replace(/(pair.*\n)+/, "pair\t13\t1\t5\n")).reports);
	assert.match(row(await get("/"), 13), /class="cell denied s4"/);
	assert.match(await get("/ds/algorithm/1"), /would have registries deny it/);
});

test("a TLD's page keeps apart seen, seen before and not observed",
    async () => {
	const { get } = await make();
	const com = await get("/ds/tld/com");
	const cell = (n: number) => rowOf(com, `href="/ds/algorithm/${n}"`);
	assert.match(cell(13), /class="cell s6"[^>]*>Seen<small>2\.1 k</);
	assert.match(cell(8), /class="cell old"[^>]*>Seen<small class="full">until 26 December 2026</);
	assert.match(cell(19), /Not observed/);
	assert.match(com, /4 algorithms and 2 digest types seen\. Zone last read on 27 December 2026\./);
	assert.doesNotMatch(com, /could not be read|has not offered/);
	// Nothing is folded away here but the terms.
	assert.deepEqual([...com.matchAll(/<summary>([^<]*)/g)]
	    .map((m) => m[1]), ["Terms"]);
	assert.match(rowOf(com, "1 Unassigned with Unassigned"), /2026/);
});

test("each pair has a page, with where it is seen and the proofs", async () => {
	const { get, ask, store } = await make();
	const at = Date.parse("2026-12-27T08:00Z");
	await store.proofs([proof(at), { ...proof(at), tld: "." },
	    { ...proof(at), tld: "museum", digestType: 4 }]);
	// The root zone has the pair too, and is not a TLD. BIG has the most.
	await store.readings("2026-12-27", parseResults([".", "big"].map((z) =>
	    report(z, { delegations: "9000" }).replace(/(pair.*\n)+/,
		`pair\t13\t2\t${z === "big" ? 5000 : 3}\n`)).join("")).reports);
	const front = await get("/");
	// A cell leads to its pair, and a heading to its value.
	assert.match(front, /<a class="cell [^"]*" href="\/ds\/pair\/13-2"/);
	assert.match(front, /<a class="cell denied [^"]*" href="\/ds\/pair\/1-1"/);
	assert.doesNotMatch(front, /<a class="cell [^"]*" href="\/ds\/algorithm/);

	const page = await get("/ds/pair/13-2");
	assert.match(page, /Algorithm 13 with digest type 2<\/h1>\s+<p>Seen in 3 of the 3 TLDs read, and in the root zone\. The <a [^>]*>proposed rules<\/a> would have registries accept it\./);
	assert.deepEqual([...page.matchAll(
	    /<th scope="row"><a href="([^"]+)"/g)].map((m) => m[1]),
	    ["/ds/tld/big", "/ds/tld/com", "/ds/root", "/ds/tld/museum"]);
	assert.match(rowOf(page, ">com<"), /26 December 2026<\/td><td>27 December 2026<\/td><td class="num">2,100<\/td><td><a href="\/ds\/proof\/com\/13-2">Proof<\/a> of 27 December 2026</);
	assert.match(rowOf(page, ">Root zone<"),
	    /<a href="\/ds\/root\/proof\/13-2">Proof</);
	// A proof of another pair is none of this one.
	for (const none of ["big", "museum"])
		assert.match(rowOf(page, `>${none}<`), /No proof yet/);
	assert.match(page, /href="\/ds\/algorithm\/13">Algorithm 13, N&#60;13&#62;<[^]*href="\/ds\/digest\/2">Digest type 2, /);
	// It names no domain, so CC BY 4.0 covers it.
	assert.doesNotMatch(page, /one\.com|may not be used for marketing/);
	assert.match(await get("/ds/pair/1-1"), /would have registries deny it: algorithm 1 MUST NOT be used for validation; digest type 1 MUST NOT/);

	const text = await get("/ds/pair/13-2.txt");
	assert.match(text, /Seen in 3 of the 3 TLDs read, and in the root\s+zone\./);
	assert.match(text, /^com +2,100 +2026-12-26 +2026-12-27 +https:\/\/tldparams\.org\/ds\/proof\/com\/13-2\.txt$/m);
	const json = JSON.parse(await get("/ds/pair/13-2.json"));
	assert.equal(json.proposed, "accept");
	assert.deepEqual(json.seen.map((x: any) => [x.tld, x.proof?.latest]),
	    [["big", undefined], ["com", "2026-12-27T08:00:00.000Z"],
	    [".", "2026-12-27T08:00:00.000Z"], ["museum", undefined]]);

	// One not seen says so, and what cannot be is not there.
	assert.match(await get("/ds/pair/19-4"), /<p>Not observed\. The /);
	assert.doesNotMatch(await get("/ds/pair/19-4"), /Where it is seen/);
	assert.match(await get("/ds/pair/19-4.txt"), /^Not observed\. /m);
	for (const bad of ["13", "13-256", "256-2", "013-2", "13-2-2"])
		assert.equal((await ask(`/ds/pair/${bad}`)).status, 404, bad);
	// The pages about it lead to it too.
	assert.match(await get("/ds/algorithm/13"),
	    /<th scope="col"><a href="\/ds\/pair\/13-2">With 2 /);
	assert.match(await get("/ds/digest/2"),
	    /<th scope="col"><a href="\/ds\/pair\/13-2">With algorithm 13 /);
	assert.match(await get("/ds/tld/com"),
	    /<th scope="row"><a href="\/ds\/pair\/13-2">13 N/);
});

test("a TLD not offered, not read and unknown are three things", async () => {
	const { get, ask } = await make();
	const museum = await get("/ds/tld/museum");
	assert.match(museum, /Zone last read on 26 December 2026\. CZDS has not offered it to us since 26 December 2026\./);
	const org = await get("/ds/tld/org");
	assert.match(org, /has not been read yet\. On 27 December 2026 it could not be read\./);
	assert.match(org, /aria-label="no information"/);
	assert.doesNotMatch(org, /class="cell none"/);
	// Its registry's words are information, so no table says there is none.
	const { get: told } = await make({ statements: [says("org", [13], [5])] });
	const words = await told("/ds/tld/org");
	assert.match(words, /What the registry says/);
	assert.doesNotMatch(words, /aria-label="no information"/);
	assert.match(rowOf(await get("/"), ">org<"),
	    /aria-label="no information"/);
	for (const form of ["", ".txt", ".json"]) {
		const lost = await ask(`/ds/tld/nl${form}`);
		assert.equal(lost.status, 404);
		assert.match(await lost.text(), /CZDS has never offered us/);
	}
});

// The TLDs in the front page's table, in order, and the rest of it.
async function listed(get: (path: string) => Promise<string>, path: string) {
	const page = await get(path);
	const table = page.slice(page.indexOf("<table class=\"lines dots"),
	    page.indexOf("</nav>"));
	return { table, tlds: [...table.matchAll(/href="\/ds\/tld\/([^"]+)"/g)]
	    .map((m) => m[1]) };
}

test("the table of TLDs is sorted by any heading, either way", async () => {
	const { get, ask, store } = await make();
	const some = (zone: string, delegations: number, pairs: string) =>
	    report(zone, { delegations: String(delegations) })
	    .replace(/(pair.*\n)+/, pairs);
	await store.readings("2026-12-27", parseResults(
	    some("big", 1234567, "pair\t8\t2\t5\n") +
	    some("aa", 40, "pair\t13\t2\t5\n") +
	    some("zz", 30, "pair\t13\t1\t5\npair\t1\t2\t5\n")).reports);
	const order = async (sort: string) =>
	    (await listed(get, `/?by=${sort}`)).tlds.join(" ");
	const largest = "big aa zz com museum org";
	for (const sort of ["domains", "", "nonsense", "a999", "-a999",
	    "<b>", "denied"]) {
		const { table, tlds } = await listed(get, `/?by=${sort}`);
		assert.equal(tlds.join(" "), largest, sort);
		assert.match(table, /id="by-domains" aria-sort="desc/, sort);
	}
	assert.equal((await listed(get, "/")).tlds.join(" "), largest);
	// ORG has never been read, and so is last whichever way it is,
	// except in order of name.
	assert.equal(await order("-domains"), "com museum zz aa big org");
	assert.equal(await order("tld"), "aa big com museum org zz");
	assert.equal(await order("-tld"), "zz org museum com big aa");
	assert.equal(await order("a13"), "aa zz com museum big org");
	assert.equal(await order("-a13"), "big aa zz com museum org");
	assert.equal(await order("d2"), largest);
	// Those that would be denied have columns too.
	assert.equal(await order("a1"), "zz com big aa museum org");
	assert.equal(await order("d1"), "zz com big aa museum org");

	const { table } = await listed(get, "/");
	assert.match(rowOf(table, ">big<"), /<td class="n">1,234,567</);
	// The heading that it is sorted by turns it round; the others do not.
	assert.match(table, /id="by-domains" aria-sort="descending"><a href="\/\?by=-domains#by-domains"/);
	assert.match(table, /id="by-tld"><a href="\/\?by=tld#by-tld"/);
	const names = (await listed(get, "/?by=tld")).table;
	assert.match(names, /id="by-tld" aria-sort="ascending"><a href="\/\?by=-tld#by-tld"/);
	assert.match(names, /id="by-domains"><a href="\/\?by=domains#by-domains"/);
	assert.match((await listed(get, "/?by=-a13")).table,
	    /id="by-a13" aria-sort="ascending"[^>]*><a href="\/\?by=a13#by-a13"/);

	const old = await ask("/ds/tlds");
	assert.deepEqual([old.status, old.headers.get("Location")],
	    [301, "/?by=tld#by-tld"]);
});

test("what a registry says is shown apart from what is seen", async () => {
	const statements = [says("com", [13, 253], [8, 5]),
	    says("nl", [13, 19], [5])];
	const said = await make({ statements });
	const plain = await make();
	for (const { store } of [said, plain])
		await store.everyTld("2026-12-27", manyTlds("com", "nl", "org"));

	const cells = async (path: string, tld: string) => {
		const { table } = await listed(said.get, path);
		const heads = [...table.matchAll(/id="by-([ad]\d+)"/g)]
		    .map((m) => m[1]);
		const marks = rowOf(table, `>${tld}<`).split("<td>").slice(1);
		return Object.fromEntries(heads.map((h, i) => [h, marks[i]]));
	};
	const com = await cells("/", "com");
	assert.match(com.a13!, /^<u><i>seen, and the registry says so</);
	assert.match(com.a253!, /^<u>the registry says so</);
	assert.match(com.a18!, /^<i>/);
	assert.match(com.a5!, /^<s>the registry says no longer</);
	// Seen is seen, but the registry says otherwise now.
	assert.match(com.a8!, /^<s><i>seen, but the registry says no longer</);
	assert.match(com.a19!, /^<b>/);
	const nl = await cells("/?by=a19", "nl");
	assert.match(nl.a19!, /^<u>the/);
	assert.match(nl.a5!, /^<s>/);
	assert.match(nl.a18!, /aria-label="no information"/);

	// Seen first, then said; and one we know something of is not last.
	const order = async (by: string) =>
	    (await listed(said.get, `/?by=${by}`)).tlds.slice(0, 3).join(" ");
	assert.equal(await order("a13"), "com museum nl");
	assert.equal(await order("a19"), "nl com museum");
	assert.match(await order("-domains"), /^museum com |^com museum /);

	// No total or share is any different.
	const shares = (page: string) => page.slice(0, page.indexOf(
	    "<table class=\"lines dots"));
	assert.equal(shares(await said.get("/")), shares(await plain.get("/")));

	const page = await said.get("/ds/tld/nl");
	const section = page.slice(page.indexOf("<h2>What the registry says"),
	    page.indexOf("Do you run"));
	assert.match(section, /Accepted for new keys<[^]*No longer accepted for new keys, since 22 August 2021<[^]*Not mentioned<[^]*Source</);
	assert.match(section, /<a href="https:\/\/registry\.example\/\?a&#38;b">Rules/);
	assert.match(section, /<p lang="ja">\u3042 &#60;b>?/);
	assert.match(section, /Yes &#38; no \(Our translation\.\)/);
	// There is nothing in a grid of pairs that we know nothing of.
	assert.doesNotMatch(page, /class="gap"/);
	assert.match(await said.get("/ds/tld/com"),
	    /class="cell[^]*What the registry says/);
	assert.doesNotMatch(await said.get("/ds/tld/org"),
	    /What the registry says/);
	assert.match(await said.get("/ds/tld/nl.txt"),
	    /What the registry says[^]*algorithm 19 [^]*Our translation: Yes & no/);
	const json = JSON.parse(await said.get("/ds/tld/nl.json"));
	assert.deepEqual(json.statements, [statements[1]]);
	assert.deepEqual(JSON.parse(await said.get("/ds.json")).statements,
	    statements);
	assert.match(await said.get("/ds/algorithm/19"),
	    /say they accept it: <a href="\/ds\/tld\/nl"/);
	assert.match(await said.get("/ds/algorithm/5"),
	    /no longer accept it for new keys: .*com.*nl/);
	assert.match(await said.get("/ds/algorithm/19.txt"),
	    /say they accept it: nl\./);
});

test("IANA's words are the root zone's registry's", async () => {
	const { get, store } = await make({ statements: [
	    { ...says(".", [13, 19], [5]), tlds: [".", "int"] }] });
	await store.readings("2026-12-27", parseResults(report(".")).reports);
	assert.match(await get("/ds/root"), /What the registry says/);
	assert.match(await get("/ds/root.txt"), /What the registry says/);
	assert.match(rowOf(await get("/"), "Root zone"),
	    /<i>seen, and the registry says so</);
	assert.match(await get("/?info=registry"), />Root zone</);
	assert.match(await get("/ds/algorithm/19"),
	    /say they accept it: <a href="\/ds\/root">Root zone</);
	assert.match(await get("/ds/algorithm/19.txt"),
	    /say they accept it: the root zone, int\./);
});

test("the table can be cut down to some of the TLDs", async () => {
	const statements: Statement[] = [{ tlds: ["nl", "com"], by: "R",
	    kind: "documentation", title: "T", url: "https://registry.example/",
	    checked: "2026-12-25", quotation: "Q",
	    accepts: { algorithms: [13], digests: [] } }];
	const { get, store } = await make({ statements });
	await store.everyTld("2026-12-27", manyTlds("com", "nl", "org", "arpa",
	    "co", "xn--p1ai", "xn--ses554g"));
	await store.readings("2026-12-27", parseResults(report(".")).reports);
	const show = async (query: string) => {
		const { table, tlds } = await listed(get, `/?by=tld&${query}`);
		return [...(rowOf(table, "Root zone") === "" ? [] : ["."]),
		    ...tlds.filter((t) => !/^t\d/.test(t!))].join(" ");
	};
	assert.equal(await show("type=cc"), "co nl xn--p1ai");
	assert.equal(await show("name=co"), "co com");
	assert.equal(await show("name=co&type=g"), "com");
	assert.equal(await show("name=co&type=g&type=cc&type="), "co com");
	assert.equal(await show("name=.COM"), "com");
	assert.equal(await show("name=%D1%80%D1%84"), "xn--p1ai");
	assert.equal(await show("name=ses554&type=g"), "xn--ses554g");
	// ARPA and the root zone are the special ones, as a test TLD would be.
	assert.equal(typeOf("xn--0zwm56d"), "special");
	assert.equal(await show("type=special"), ". arpa");
	assert.equal(await show("type=special&info=none"), "arpa");
	assert.equal(await show("name=arpa"), "arpa");
	assert.equal(await show("name=arpa&type=g&type=cc"), "");
	// A box shows what has it, whatever else it has.
	assert.equal(await show("info=zone"), ". com museum");
	assert.equal(await show("info=registry"), "com nl");
	assert.equal(await show("info=registry&info=zone"), ". com museum nl");
	assert.equal(await show("info=none&name=o"), "co org");
	assert.equal(await show("info=none&type=cc"), "co xn--p1ai");
	// Nothing ticked is nothing shown.
	assert.equal(await show("type="), "");
	assert.equal(await show("info="), "");
	for (const none of ["type=", "info=", "type=&info=", "info=&name=nl"])
		assert.match(await get(`/?${none}`),
		    /<p>Nothing matched the filter\.<\/p>/);
	assert.match(await get("/?type=special&info=zone"), /<p>1 to 1 of 1 zone<\/p>/);
	assert.match(await get("/?type=special"), /<p>1 to 2 of 2 zones<\/p>/);
	assert.match(await get("/?name=arpa"), /<p>1 to 1 of 1 TLD<\/p>/);

	// The choice and the order each keep the other, page by page.
	const boxes = (html: string) => [...html.matchAll(
	    /type="checkbox" name="(\w+)" value="(\w+)"( checked)?>/g)]
	    .map((m) => `${m[1]} ${m[2]}${m[3] ?? ""}`).join(", ");
	const page = await get("/?by=-tld&type=g&name=t");
	assert.match(page, /name="by" value="-tld"/);
	assert.equal(boxes(page), "type cc, type g checked, type special, " +
	    "info zone checked, info registry checked, info none checked");
	assert.match(page, /name="name" value="t"/);
	assert.match(page, /href="\/\?by=domains&#38;type=g&#38;name=t#by-domains"/);
	assert.match(page, /href="\/\?by=-tld&#38;type=g&#38;name=t&#38;page=2#by-tld" rel="next"/);
	assert.match(page, /class="button" href="\/\?by=-tld#tlds">Reset</);
	const plain = await get("/");
	assert.equal(boxes(plain).match(/ checked/g)?.length, 6);
	assert.equal(boxes(await get("/?type=")).match(/ checked/g)?.length, 3);
	// So that a form with nothing ticked is not taken for no form at all.
	assert.match(plain, /type="hidden" name="type" value="">[^]*type="hidden" name="info" value="">/);
	assert.match(plain, /<button type="reset">Reset</);
	assert.doesNotMatch(plain, /class="button"/);
	assert.match(plain, /Every TLD, whether/);
	assert.match(page, /Only some of the TLDs/);
	// Part of a name in its own script is no part of its A-label.
	assert.match(await get("/?name=%D1%84"),
	    /Nothing matched the filter\. A name in its own\nscript has to be the whole/);

	const none = await get("/?name=%22%3E%3Cb%3E%20%3F%C3%A9");
	assert.match(none, /Nothing matched the filter/);
	assert.doesNotMatch(none, /"><b>/);
});

test("the cache tells apart what the front page tells apart", () => {
	const key = (query: string) => keyOf(
	    new URL(`https://tldparams.org/?${query}`));
	const all = ["", "by=tld", "by=-tld", "page=2", "type=cc", "type=g",
	    "type=cc&type=g", "type=", "info=zone", "info=", "name=co"];
	assert.equal(new Set(all.map(key)).size, all.length);
	for (const same of ["type=special&type=&type=cc&type=g", "name=", "x=1",
	    "by=no", "page=1", "name=.",
	    "info=zone&info=none&info=registry&type=g&type=cc&type=special"])
		assert.equal(key(same), key(""), same);
	assert.equal(key("name=CO&type=cc"), key("type=cc&type=cc&name=co."));
});

test("a TLD has a row and a page even if we have no zone data", async () => {
	const { get, ask, store } = await make();
	await store.everyTld("2026-12-26", manyTlds("com", "gone", "nl", "org"));
	await store.everyTld("2026-12-27", manyTlds("com", "nl", "org"));
	assert.equal((await ask("/ds/tld/gone")).status, 404);
	// Those, and MUSEUM, which was offered once.
	const { table, tlds } = await listed(get, "/?by=tld&page=1");
	assert.match(table, / of 1,004 TLDs<\/p>/);
	assert.deepEqual(tlds.slice(0, 4), ["com", "museum", "nl", "org"]);
	assert.match(rowOf(table, ">nl<"),
	    /<td class="n"><td><span class="gap"[^]*no information/);
	// The shares are of all that there are, whether read or not.
	assert.match(await get("/"), /all 1,003 TLDs/);
	const json = JSON.parse(await get("/ds.json"));
	assert.deepEqual([json.tldsInRootZone, json.tldsRead], [1003, 2]);
	assert.match(await get("/ds/tlds.txt"), /^nl +never +- +- +- +-$/m);

	const nl = await get("/ds/tld/nl");
	assert.match(nl, /We have no zone data for it: CZDS has never offered us its zone/);
	assert.match(nl, /<h2>Do you run \.nl\?<\/h2>\n<p>If you run \.nl, please help/);
	assert.match(nl, /href="mailto:[^"?]+\?subject=Zone%20data%20for%20\.nl">/);
	assert.match(await get("/ds/tld/nl.txt"), /^If you run \.nl, please help/m);
	assert.equal(JSON.parse(await get("/ds/tld/nl.json")).lastRead, null);
	// ORG is offered, and COM is read.
	for (const tld of ["org", "com", "museum"])
		assert.doesNotMatch(await get(`/ds/tld/${tld}`), /Do you run/);
	assert.doesNotMatch(await get("/ds/tld/com.txt"), /If you run/);
});

test("the table of TLDs comes a page at a time", async () => {
	const { get, store } = await make();
	const more = Array.from({ length: 57 }, (_, i) =>
	    `t${String(i).padStart(2, "0")}`);
	await store.readings("2026-12-27", parseResults(more.map((z) =>
	    report(z)).join("")).reports);
	// Those 57, COM, MUSEUM and ORG.
	const all: string[] = [];
	for (const [page, words] of [[1, "1 to 25"], [2, "26 to 50"],
	    [3, "51 to 60"]] as const) {
		const { table, tlds } = await listed(get,
		    `/?by=tld&page=${page}`);
		assert.match(table, new RegExp(`<p>${words} of 60 TLDs</p>`));
		all.push(...tlds as string[]);
	}
	assert.deepEqual(all, ["com", "museum", "org", ...more]);
	const first = (await listed(get, "/")).table;
	assert.match(first, /<span>First<\/span><span>Previous<\/span>/);
	assert.match(first, /href="\/\?by=domains&#38;page=2#by-domains" rel="next">Next<\/a><a href="\/\?by=domains&#38;page=3#by-domains">Last</);
	const last = (await listed(get, "/?by=-tld&page=3")).table;
	assert.match(last, /href="\/\?by=-tld#by-tld">First<\/a><a href="\/\?by=-tld&#38;page=2#by-tld" rel="prev">Previous</);
	assert.match(last, /<span>Next<\/span><span>Last<\/span>/);
	// Another heading begins again at the first page.
	assert.match(last, /href="\/\?by=a13#by-a13"/);
	for (const page of ["0", "-1", "x", "1e1"])
		assert.match((await listed(get, `/?page=${page}`)).table, /<p>1 to 25 /);
	assert.match((await listed(get, "/?page=99999")).table, /<p>51 to 60 /);
});

test("text and JSON say the same", async () => {
	const { get, ask } = await make();
	const front = await get("/ds.txt");
	assert.match(front, /^13 +N<13> +2 +N<2> +2 +2026-12-26 +accept$/m);
	assert.match(front, /^1 .* 1 +2026-12-27 +deny: algorithm 1 /m);
	assert.match(front, /not observed anywhere:\n  algorithm 5 N<5>\n  algorithm 19 N<19>\n  algorithm 253 N<253>\n  algorithm 254 N<254>\n  digest type 4/);
	const json = JSON.parse(await get("/ds.json"));
	assert.equal(json.tldsRead, 2);
	assert.deepEqual(json.digestTypes.map((d: any) => d.value),
	    [1, 2, 4, 253, 254]);
	assert.deepEqual(json.pairs.find((p: any) => p.algorithm === 1),
	    { algorithm: 1, digestType: 1, tlds: 1, first: DAYS[1],
	    proposed: "deny" });
	assert.equal(json.algorithms.find((a: any) => a.value === 19).proposed,
	    "accept");
	assert.equal((await ask("/ds.json")).headers
	    .get("Access-Control-Allow-Origin"), "*");
	const com = JSON.parse(await get("/ds/tld/com.json"));
	assert.equal(com.lastRead, DAYS[1]);
	assert.deepEqual(com.pairs.map((p: any) => [p.algorithm, p.last,
	    p.delegations]), [[1, DAYS[1], 3], [8, DAYS[0], 7],
	    [13, DAYS[1], 2100], [18, DAYS[1], 1]]);
	assert.match(await get("/ds/tld/com.txt"), /^8 .* 7 +2026-12-26 +2026-12-26 +- +accept$/m);
	assert.match(await get("/ds/tlds.txt"), /^com +2026-12-27 +4 +3 +1,8,13,18 +1,2$/m);
	assert.match(await get("/ds/digest/2.txt"), /^museum +13 /m);
	assert.equal(JSON.parse(await get("/ds/algorithm/13.json")).seen.length,
	    2);
	assert.match(await get("/method.txt"), /not\s+be\s+used\s+for\s+marketing/);
	for (const text of [front, await get("/ds/tld/com.txt")])
		assert.doesNotMatch(text, / $/m);
});

test("a proof names its domain, with the notice and no licence", async () => {
	const { get, ask, store } = await make();
	const at = Date.parse("2026-12-26T07:44:00Z");
	await store.proofs([proof(at)]);
	let page = await get("/ds/proof/com/13-2");
	assert.match(page, /<h2>Proof: 26 December 2026, 07:44 UTC</);
	assert.doesNotMatch(page, /First proof/);
	await store.proofs([proof(at + 86_400_000,
	    "https://cloudflare-dns.com/dns-query", "unsupported")]);
	page = await get("/ds/proof/com/13-2");
	assert.match(page, /Latest proof: 27 December[^]*public resolver[^]*cannot\ncheck[^]*First proof: 26 December[^]*own server at 192\.0\.2\.1[^]*validated/);
	assert.match(page, /one\.com\. 3600 IN DS 1 13 2 ABCD/i);
	const text = await get("/ds/proof/com/13-2.txt");
	for (const body of [page, text]) {
		assert.match(body, /marketing/);
		assert.doesNotMatch(body, /creativecommons/);
	}
	for (const path of ["", ".txt", "/first.json", "/latest.json"])
		assert.equal((await ask(`/ds/proof/com/13-2${path}`)).headers
		    .get("X-Robots-Tag"), "noindex");
	assert.equal(JSON.parse(await get("/ds/proof/com/13-2/first.json")).name,
	    "one.com");
	// No other page names it.
	for (const path of ["/", "/ds.txt", "/ds.json", "/ds/tld/com",
	    "/ds/tld/com.txt", "/ds/tld/com.json", "/ds/tlds.txt", "/ds/algorithm/13"])
		assert.doesNotMatch(await get(path), /one\.com/);
	assert.match(await get("/ds/tld/com"), /href="\/ds\/proof\/com\/13-2"[^>]*>Seen/);
	for (const path of ["8-2", "13-2.json", "999-2", "013-2", "8-2/first.json"])
		assert.equal((await ask(`/ds/proof/com/${path}`)).status, 404);
});

test("a proof from a referral shows the DS, and not the rest", async () => {
	const { get, store } = await make();
	const p = proof(Date.parse("2026-12-26T07:44:00Z"));
	p.answers[0]!.response = REFERRAL;
	await store.proofs([p]);
	const page = await get("/ds/proof/com/13-2");
	assert.match(page, /<pre>one\.com\. 3600 IN DS 1 13 2 ABCD<\/pre>/i);
});

test("zones we transfer have pages, and the root zone is not a TLD",
    async () => {
	const { get, ask, store } = await make();
	const before = await get("/");
	const axfr = (zone: string) => report(zone, { kdig: "0",
	    ...(zone === "." ? { delegations: "1435" } : {}) })
	    .replace(/(curl|gzip)\t0\n/g, "");
	await store.readings("2026-12-27", parseResults(axfr(".") +
	    axfr("se")).reports);
	const se = await get("/ds/tld/se");
	assert.match(se, /We read it by a zone transfer, which <a href="https:[^"]+">the Swedish Internet Foundation<\/a> offers, under CC BY 4\.0\./);
	assert.doesNotMatch(se, /CZDS has not/);
	assert.match(await get("/ds/tld/se.txt"),
	    /We read it by a zone transfer[^]*https:/);
	assert.equal(JSON.parse(await get("/ds/tld/se.json")).source, "axfr");
	assert.doesNotMatch(await get("/ds/tld/com"), /zone transfer, which/);

	const root = await get("/ds/root");
	assert.match(root, /<h1>The root zone<\/h1>/);
	assert.match(root, /which <a [^>]+>ICANN<\/a> offers\./);
	assert.equal((await ask("/ds/tld/root")).status, 404);
	// Shares are of the TLDs that the root zone has.
	await store.everyTld("2026-12-27", manyTlds("com", "museum", "se",
	    ...Array.from({ length: 432 }, (_, i) => `u${i}`)));
	assert.match(before, /The share of the 2 TLDs whose\s+zones we have read/);
	const all = await get("/");
	assert.match(all, /The share of all 1,435 TLDs in which we have seen[^]*read the zones of 3 of\s+them/);
	assert.match(rowOf(all, `class="alg" href="/ds/algorithm/13"`),
	    />&#60;1%<small>3<\/small><\/a>/);
	assert.match(await get("/ds/algorithm/13"),
	    /Seen in 3 of the 1,435 TLDs, of which we\s+have read 3\./);
	assert.match(await get("/ds.txt"), /The 3 TLDs whose zones we have read, of\s1,435,/);
	// COM, MUSEUM and SE have been read, and the root zone is no TLD.
	const front = JSON.parse(await get("/ds.json"));
	assert.equal(front.tldsRead, 3);
	assert.equal(front.tldsInRootZone, 1435);
	assert.equal(front.tlds.some((t: any) => t.tld === "."), false);
	assert.equal(front.pairs.find((p: any) => p.algorithm === 13).tlds, 3);
	// It is sorted with the others all the same, by whatever they are.
	const rows = (html: string) => [...html.matchAll(
	    /<th scope="row"><a href="\/ds\/(?:root|tld\/[^"]+)">([^<]+)</g)]
	    .map((m) => m[1]);
	for (const [query, first] of [["", "Root zone"], ["by=-domains", "com"],
	    ["by=tld", "Root zone"]]) {
		const page = await get(`/?${query}`);
		assert.equal(rows(page)[0], first, query);
		assert.match(page, / of 1,437 zones<\/p>/);
	}
	assert.match(rowOf(await get("/"), "Root zone"),
	    /href="\/ds\/root"[^]*<i>seen<\/i>/);
	assert.equal(rows(await get("/?by=-domains")).indexOf("Root zone"), 3);
	assert.equal(rowOf(await get("/?by=tld&page=9"), "Root zone"), "");
	assert.equal(rows(await get("/?by=-tld&page=99")).at(-1), "Root zone");
	assert.match(await get("/ds/tlds.txt"), /^\. +2026-12-27 /m);

	await store.proofs([{ ...proof(Date.parse("2026-12-27T08:00:00Z")),
	    tld: "." }]);
	assert.equal(rowOf(await get("/?type=g"), "Root zone"), "");
	assert.match(await get("/ds/root"), /href="\/ds\/root\/proof\/13-2"/);
	assert.match(await get("/ds/root/proof/13-2"),
	    /href="\/ds\/root\/proof\/13-2\/latest\.json"/);
	assert.equal(JSON.parse(await get("/ds/root/proof/13-2/latest.json"))
	    .tld, ".");
	assert.match(await get("/ds/root/proof/13-2.txt"), /^The root zone: 13/);
	assert.equal((await ask("/ds/proof/root/13-2")).status, 404);

	// Were CZDS to offer it one day, it would be read from there.
	await store.readings("2026-12-28", parseResults(report("se")).reports);
	assert.doesNotMatch(await get("/ds/tld/se"), /zone transfer, which/);
});

test("looking up what someone typed", async () => {
	const { ask } = await make({ empty: true });
	const to = async (typed: string) => (await ask("/ds/lookup?tld=" +
	    encodeURIComponent(typed))).headers.get("Location");
	for (const typed of ["com", " .COM ", "com.", "www.example.com"])
		assert.equal(await to(typed), "/ds/tld/com");
	assert.equal(await to("\u0440\u0444"), "/ds/tld/xn--p1ai");
	for (const typed of ["", ".", "a/b", "a@b", "a:1", "<b>", "a b", "\\", "-"])
		assert.equal(await to(typed), null, typed);
	assert.equal((await ask("/ds/lookup")).status, 404);
});

test("before there is anything to show", async () => {
	const nothing = await make({ empty: true });
	for (const path of ["/", "/ds.json", "/ds/tld/com", "/ds/tlds.txt"])
		assert.equal((await nothing.ask(path)).status, 503);
	const { get } = await make({ unread: true });
	assert.match(await get("/"), /No zone has been read yet/);
	assert.equal(JSON.parse(await get("/ds.json")).tldsRead, 0);
});

test("words that are not ours are escaped, and there is no JavaScript",
    async () => {
	const { get, ask } = await make();
	for (const path of ["/", "/?by=-d2", "/ds/tld/com", "/ds/algorithm/13",
	    "/ds/digest/2", "/method", "/ds/tld/nl", "/nowhere"]) {
		const page = await ask(path);
		const policy = page.headers.get("Content-Security-Policy")!;
		assert.match(policy, /^default-src 'none'/);
		const text = await page.text();
		// The style sheet comes with the page, and is allowed by its hash.
		assert.doesNotMatch(text, /<link rel="stylesheet"| style="/);
		const [, style] = /<style>([^]*?)<\/style>/.exec(text)!;
		assert.ok(policy.includes(`style-src 'sha256-${createHash("sha256")
		    .update(style!).digest("base64")}';`), path);
		assert.doesNotMatch(text, /<script|N<\d|undefined|null|NaN/, path);
	}
	assert.match(await get("/"), /N&#60;13&#62;/);
});

test("the front page explains the strandkip", async () => {
	const { get, ask } = await make();
	assert.match(await get("/"), /This <a href="https:\/\/strandkip\.nl\/">strandkip<\/a> is\sdressed as a matuku/);
	const gull = await ask("/gull.svg");
	assert.equal(gull.headers.get("Content-Type"), "image/svg+xml");
	assert.match(await gull.text(), /^<svg [^]*<\/svg>\n$/);
	assert.equal(readFileSync(FILE, "utf8"), render(), "run make art");
	assert.match((await ask("/style.css")).headers.get("Content-Type")!,
	    /^text\/css/);
});

test("other methods and addresses", async () => {
	const { ask } = await make();
	const head = await ask("/", "HEAD");
	assert.equal(head.status, 200);
	assert.equal(await head.text(), "");
	const post = await ask("/", "POST");
	assert.equal(post.status, 405);
	assert.equal(post.headers.get("Allow"), "GET, HEAD");
	assert.equal((await ask("/ds")).headers.get("Location"), "/");
	for (const path of ["/ds/algorithm/256", "/ds/algorithm/013", "/ds/tld/COM",
	    "/ds/tld/a.b", "/method.json", "/ds/tlds.json", "/ds/"])
		assert.equal((await ask(path)).status, 404, path);
});

test("shares and short numbers do not round to nothing or to all", () => {
	assert.deepEqual([share(1, 1035), share(10, 1035), share(11, 1035),
	    share(1034, 1035), share(1035, 1035)],
	    ["<1%", "<1%", "1%", "99%", "100%"]);
	assert.deepEqual([1, 999, 1000, 9949, 9950, 48_123, 999_499, 999_500,
	    2_123_456, 170_991_895].map(rough), ["1", "999", "1.0 k", "9.9 k",
	    "10 k", "48 k", "999 k", "1.0 M", "2.1 M", "171 M"]);
});

test("the newest reading of each TLD is kept, and the old ones make it too",
    async () => {
	const { db, store } = await make();
	// COM fails on the third day, and ORG is read at last.
	await store.readings("2026-12-28", parseResults(report("com",
	    { gzip: "1" }) + report("org")).reports);
	const all = () => JSON.stringify(
	    db.prepare("SELECT * FROM tlds ORDER BY tld").all());
	const kept = all();
	assert.match(kept, /"tld":"com","first_read":"2026-12-26","last_read":"2026-12-27","delegations":4,"signed":3,"last_tried":"2026-12-28","why":"[^"]+","source":"czds"}/);
	assert.match(kept, /"tld":"org","first_read":"2026-12-28","last_read":"2026-12-28","delegations":4,"signed":3,"last_tried":"2026-12-28","why":null/);
	db.exec("DROP TABLE tlds");
	db.exec(readFileSync("migrations/0003_tlds.sql", "utf8"));
	db.exec("ALTER TABLE tlds ADD COLUMN source TEXT DEFAULT 'czds'");
	assert.equal(all(), kept);
});

test("a page is loaded again when it should have something new", async () => {
	const { get, store } = await make({ unread: true });
	const at = (time: string, day = 27) =>
	    Date.parse(`2026-12-${day}T${time}Z`);
	const fresh = async (path: string, time: string, day = 27) => {
		const m = /<meta http-equiv="refresh" content="(\d+)">/.exec(
		    await get(path, at(time, day)));
		return m === null ? null : Number(m[1]);
	};
	const read = (zone: string, minutes: number, day: number) =>
	    store.readings(`2026-12-${day}`, parseResults(report(zone, {
		started: String(at("07:17:00", day) / 1000 + 60),
		seconds: String(60 * minutes - 60) })).reports);
	const soonest = 305;
	const minutes = (n: number) => 60 * n;

	// com took 26 minutes the first day and 30 the second, and org 40
	// both times; museum was offered only on the first.
	let offers = NO_OFFERS;
	const offer = async (day: number, zones: string[]) => {
		offers = update(offers, `2026-12-${day}`, zones).offers;
		await store.offered(`2026-12-${day}`, at("07:17:00", day), offers);
	};
	await offer(25, ["com", "museum", "org"]);
	assert.equal(await fresh("/", "07:18:00", 25), soonest);
	await read("com", 26, 25);
	await read("museum", 3, 25);
	await read("org", 40, 25);
	await offer(26, ["com", "org"]);
	await read("com", 30, 26);
	await read("org", 40, 26);

	// Before the check-in, and after it was due.
	assert.equal(await fresh("/", "07:07:00"), minutes(10 + 28 + 2));
	assert.equal(await fresh("/", "07:20:00"), minutes(60));

	await offer(27, ["com", "org"]);
	assert.equal(await fresh("/", "07:18:00"), minutes(29));
	assert.equal(await fresh("/ds/tld/org", "07:18:00"), minutes(41));
	assert.equal(await fresh("/ds/tld/org", "08:18:00"), soonest);
	await read("com", 28, 27);
	for (const path of ["/", "/?by=tld", "/ds/algorithm/13", "/ds/tld/org"])
		assert.equal(await fresh(path, "07:47:00"), minutes(12), path);

	// Nothing more until the next day.
	assert.equal(await fresh("/ds/tld/com", "07:47:00"), minutes(24 * 60));
	// No run is as long as this.
	assert.equal(await fresh("/", "15:47:00"), minutes(16 * 60));
	await read("org", 40, 27);
	assert.equal(await fresh("/", "07:57:00"), minutes(24 * 60 - 10));
	assert.equal(await fresh("/method", "07:57:00"), null);
});

test("the first check-in is when the cron says", () => {
	const m = /"crons": \["(\d+) (\d+)-\d+ \* \* \*"\]/.exec(
	    readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"))!;
	assert.equal(FIRST_HOUR, (Number(m[2]) * 60 + Number(m[1])) * 60_000);
});

// Cloudflare's cache, which puts a max-age of its own on what it gives back.
class MemoryCache implements Kept {
	readonly kept = new Map<string, Response>();
	async match(key: string) {
		const found = this.kept.get(key);
		if (found === undefined)
			return undefined;
		const response = new Response(found.clone().body, found);
		response.headers.set("Cache-Control", "public, max-age=14400");
		return response;
	}
	async put(key: string, response: Response) {
		this.kept.set(key, response);
	}
}

test("a page kept in the cache is the one asked for", async () => {
	const { site } = await make();
	const cache = new MemoryCache();
	const ask = async (path: string) => {
		const waiting: Promise<unknown>[] = [];
		const response = await answerKept(
		    new Request(`https://tldparams.org${path}`),
		    site, cache, (p) => waiting.push(p));
		await Promise.all(waiting);
		return response;
	};
	const paths = ["/", "/?by=tld", "/?by=-tld", "/?by=a8",
	    "/?by=-domains", "/?page=2", "/ds/tld/com", "/ds.json"];
	const first = [];
	for (const path of paths)
		first.push(await (await ask(path)).text());
	assert.equal(new Set(first.slice(0, 5)).size, 5);
	assert.equal(cache.kept.size, paths.length);
	// Each comes from the cache now, and is still itself.
	for (const [i, path] of paths.entries()) {
		const again = await ask(path);
		assert.equal(await again.text(), first[i], path);
		assert.equal(again.headers.get("Cache-Control"),
		    "public, max-age=300");
		assert.match(again.headers.get("Content-Type")!, /html|json/);
	}
	// Nonsense in the query makes no page of its own.
	for (const path of ["/?x=1", "/?by=<b>", "/?page=0&by=domains",
	    "/?by=tld&x=1", "/ds/tld/com?by=tld"])
		await ask(path);
	assert.equal(cache.kept.size, paths.length);
	// Nor is anything kept that is not a page.
	for (const path of ["/ds/tld/nl", "/ds/lookup?tld=com", "/gull.svg",
	    "/style.css"])
		await ask(path);
	assert.equal(cache.kept.size, paths.length);

	// Press every heading of the table three times, as a reader would.
	const press = async (path: string, id: string) => {
		const page = await (await ask(path)).text();
		const m = new RegExp(`id="by-${id}"[^>]*><a href="([^"#]*)#`)
		    .exec(page);
		return m![1]!.replace("&amp;", "&");
	};
	const front = await (await ask("/")).text();
	const ids = [...front.matchAll(/<th scope="col" id="by-(\w+)"/g)]
	    .map((m) => m[1]!);
	assert.ok(ids.length > 8);
	for (const id of ids) {
		let path = "/";
		const ways = [];
		for (let i = 0; i < 3; i++) {
			path = await press(path, id);
			const page = await (await ask(path)).text();
			const on = [...page.matchAll(
			    /id="by-(\w+)" aria-sort="(\w+)"/g)];
			assert.deepEqual(on.map((m) => m[1]), [id], path);
			ways.push(on[0]![2]);
		}
		const [a, b] = id === "tld" || id === "domains" ?
		    ["ascending", "descending"] : ["descending", "ascending"];
		assert.deepEqual(ways, [a, b, a], id);
	}
});
