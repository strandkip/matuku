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
 * Reverse zones among the domains that we watch (decision 0009): a made-up
 * ip6.arpa and in-addr.arpa, IANA's lists, and what the pages say.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Example } from "../src/examples.ts";
import { load } from "../src/data.ts";
import { IanaError, parseBlocks, parseRegistry, rirOf } from "../src/iana.ts";
import { lookAll, Prover, RESOLVER } from "../src/proof.ts";
import { answer } from "../src/site.ts";
import { status } from "../src/status.ts";
import { CloudStore } from "../src/store.ts";
import type { TrustAnchor } from "../src/dns/registry.ts";
import { dsFor, genKey, rd, T, world, Zone, type Key } from
    "./dns/world.ts";
import { addresses, database, Fake, iana, manyTlds, MemoryBucket } from
    "./helpers.ts";

const RIPE = "6.0.1.0.0.2.ip6.arpa";
const NAME = `8.c.4.1.c.7.${RIPE}`;
const MINE: Example = { domain: NAME, how: "other",
    owner: { name: "A", credit: true } };
const BLOCKS = (["ipv4", "ipv6"] as const).flatMap((f) =>
    parseBlocks(f, addresses(f)).blocks);
const SERVER = "192.0.2.1";

// Each zone, with the names in it that have DS records of their own.
async function dns(silent = false) {
	const APEXES: [string, string | null][] = [[".", null], ["arpa.", "."],
	    ["ip6.arpa.", "arpa."], ["in-addr.arpa.", "arpa."],
	    [`${RIPE}.`, "ip6.arpa."],
	    // Somebody with addresses from RIPE NCC, and a company's /8.
	    [`1.0.${RIPE}.`, `${RIPE}.`], ["17.in-addr.arpa.", "in-addr.arpa."],
	    ["193.in-addr.arpa.", "in-addr.arpa."]];
	const LEAVES: [string, string, boolean][] = [
	    [`${NAME}.`, `${RIPE}.`, true], [`2.0.${RIPE}.`, `${RIPE}.`, false],
	    [`5.1.0.${RIPE}.`, `1.0.${RIPE}.`, true],
	    ["5.17.in-addr.arpa.", "17.in-addr.arpa.", true],
	    ["5.193.in-addr.arpa.", "193.in-addr.arpa.", true]];
	type R = [string, number, number, Uint8Array];
	const keys = new Map<string, Key>();
	for (const [apex] of APEXES)
		keys.set(apex, await genKey(13));
	const ns = (n: string): R => [n, T.NS, 3600, rd.NS("ns.example.")];
	const a: R = ["ns.example.", T.A, 3600, rd.A(SERVER)];
	const zones = await Promise.all(APEXES.map(async ([apex]) => {
		const below = await Promise.all(APEXES.filter(([, up]) => up === apex)
		    .map(async ([n]): Promise<R[]> => [ns(n), [n, T.DS, 3600,
			await dsFor(n, keys.get(n)!)]]));
		const leaves = LEAVES.filter(([, up]) => up === apex)
		    .map(([n, , signed]): R[] => [ns(n), ...(signed ?
			[[n, T.DS, 3600, Uint8Array.from([0, 1, 14, 2,
			    ...new Array(32).fill(7)])] as R] : [])]);
		const spec = { apex, keys: [keys.get(apex)!], records: [
		    [apex, T.SOA, 3600, rd.SOA("ns.example.", 1)] as R, ns(apex),
		    ...(apex === "." ? [a] : []), ...below.flat(),
		    ...leaves.flat()] };
		return new Zone(spec).sign(spec);
	}));
	const { t } = world({ [SERVER]: { zones: zones.filter((z) =>
	    z.apex.endsWith(".in-addr.arpa.") || z.apex === `${RIPE}.`),
	    silent } }, zones);
	t.tcpMany = (address, port, queries, ms) => Promise.all(queries.map(
	    (q) => t.tcp(address, port, q, ms).catch((e: Error) => e)));
	const root = keys.get(".")!;
	const anchors: TrustAnchor[] = [{ keyTag: root.tag, algorithm: 13,
	    digestType: 2, digest: Buffer.from((await dsFor(".", root)).slice(4))
		.toString("hex"), validFrom: "2020-01-01T00:00:00+00:00" }];
	return { t, anchors, prover: new Prover(t, anchors, BLOCKS) };
}

test("IANA's lists say which RIR has a reverse zone", () => {
	for (const [zone, by] of [[RIPE, "RIPE NCC"],
	    // 2001:600::/23 has 2001:700::/24 in it.
	    ["7.0.1.0.0.2.ip6.arpa", "RIPE NCC"],
	    ["0.8.2.ip6.arpa", "LACNIC"], ["0.c.2.ip6.arpa", "AFRINIC"],
	    ["1.in-addr.arpa", "APNIC"], ["3.in-addr.arpa", "ARIN"],
	    ["17.in-addr.arpa", null], ["2.in-addr.arpa", null],
	    // IANA's, too short to be any one RIR's, and not addresses.
	    ["0.0.1.0.0.2.ip6.arpa", null], ["0.1.0.0.2.ip6.arpa", null],
	    ["in-addr.arpa", null], ["example.ip6.arpa", null],
	    ["001.in-addr.arpa", null], ["0-63.1.in-addr.arpa", null],
	    ["example", null]] as const)
		assert.equal(rirOf(BLOCKS, zone), by, zone);
	const xml = addresses("ipv6");
	for (const broken of [xml.replace("2001:200::/23", "2001:200/23"),
	    xml.replace("LACNIC", "Somebody"), xml.replace(/<updated>.*?<\/updated>/, ""),
	    "<registry>"])
		assert.throws(() => parseBlocks("ipv6", broken), IanaError);
});

test("the zone with the DS record is found in the DNS, with who runs it",
    async () => {
	for (const silent of [false, true]) {
		const { prover } = await dns(silent);
		const look = await prover.look(MINE);
		assert.deepEqual([look.zone, look.runBy, look.pairs, look.verdict],
		    [RIPE, "RIPE NCC", [{ algorithm: 14, digestType: 2 }],
		    "valid"]);
		assert.equal(look.answers[0]!.server, silent ? RESOLVER : SERVER);
		assert.deepEqual(look.answers.slice(1).map((x) => x.question),
		    [RIPE, "ip6.arpa", "arpa"].flatMap((z) => [`${z}. IN DNSKEY`,
			`${z}. IN DS`]).concat(". IN DNSKEY"));
		const four = await prover.look({ ...MINE,
		    domain: "5.193.in-addr.arpa" });
		assert.deepEqual([four.zone, four.runBy], ["193.in-addr.arpa",
		    "RIPE NCC"]);
	}
	// None is an answer too, for a name that is there and one that is not.
	const { prover } = await dns();
	for (const domain of [`2.0.${RIPE}`, `3.0.${RIPE}`]) {
		const none = await prover.look({ ...MINE, domain });
		assert.deepEqual([none.zone, none.runBy, none.pairs],
		    [RIPE, "RIPE NCC", []], domain);
	}
});

test("a DS record that is not in an RIR's own zone is refused", async () => {
	const { prover, t, anchors } = await dns();
	for (const domain of [
	    // In the zone of somebody who got addresses from the RIR.
	    `5.1.0.${RIPE}`,
	    // In a company's own.
	    "5.17.in-addr.arpa",
	    // An RIR's zone itself, whose DS record is in IANA's.
	    RIPE, "193.in-addr.arpa"])
		await assert.rejects(prover.look({ ...MINE, domain }),
		    /not in a zone that an RIR runs/, domain);
	await assert.rejects(new Prover(t, anchors).look(MINE),
	    /do not have IANA's lists/);
});

async function make(examples = [MINE]) {
	const { d1 } = await database();
	const store = new CloudStore(d1,
	    new MemoryBucket() as unknown as R2Bucket);
	for (const which of ["algorithms", "digests"] as const)
		await store.registry(which, "x",
		    parseRegistry(which, iana(which)), 1);
	await store.everyTld("2026-12-26", manyTlds("com", "arpa"));
	const site = { DB: d1, BUCKET: (store as any).bucket as R2Bucket,
	    statements: [], below: [], examples };
	return { d1, store, get: async (path: string) => {
		const r = await answer(new Request(`https://tldparams.org${path}`),
		    site, Date.UTC(2026, 11, 29, 13));
		assert.equal(r.status, 200, path);
		return r.text();
	}, data: (tld?: string) => load(d1, 0, tld, [], [], examples) };
}

test("it is shown under the RIR, and in nothing that is about TLDs",
    async () => {
	const { d1, store, get, data } = await make();
	const { t, anchors } = await dns();
	const bare = await get("/ds/domains");
	assert.match(bare, /A reverse zone\. In some other way\.[^]*Not looked up yet/);
	const before = await get("/");
	// Without IANA's lists it fails, and says so.
	assert.deepEqual(await lookAll(t, store, "2026-12-29", [MINE], () => {},
	    anchors), []);
	assert.match((await status(d1, Date.UTC(2026, 11, 29, 13), [], [],
	    [MINE])).problems.find((p) => p.zone === NAME)!.detail,
	    /do not have IANA's lists of addresses yet/);
	for (const f of ["ipv4", "ipv6"] as const)
		await store.registry(f, addresses(f), parseBlocks(f, addresses(f)), 1);
	assert.deepEqual(await lookAll(t, store, "2026-12-29", [MINE], () => {},
	    anchors), [NAME]);

	const all = (await data())!;
	assert.deepEqual([all.sightings, all.seenInWatched], [[], []]);
	assert.deepEqual(all.seenInReverse.map((s) => [s.tld, s.algorithm]),
	    [[RIPE, 14]]);
	assert.equal(await get("/"), before);
	assert.equal(JSON.parse(await get("/ds.json")).pairs.length, 0);
	for (const form of ["", ".txt", ".json"])
		assert.ok(!(await get(`/ds/tld/arpa${form}`)).includes("ip6"), form);

	const where = `${RIPE}, run by RIPE NCC`;
	assert.ok((await get("/ds/domains")).includes(
	    `<small>${where}. In some other way. Thanks to A.</small>`));
	assert.ok((await get("/ds/domains.txt")).includes(`  ${where}. In some`));
	const [d] = JSON.parse(await get("/ds/domains.json")).domains;
	assert.deepEqual([d.zone, d.runBy, d.pairs.length], [RIPE, "RIPE NCC", 1]);

	const page = await get("/ds/pair/14-2");
	assert.match(page, /<p>Not observed in any TLD\. The/);
	assert.doesNotMatch(page, /Where it is seen/);
	assert.ok(page.includes(`<th scope="row">${RIPE}</th><td>RIPE NCC</td>`));
	assert.ok(page.includes(`href="/ds/domain/${NAME}/14-2">Proof`));
	assert.match(await get("/ds/pair/14-2.txt"),
	    /^Reverse zones$[^]*^6\.0\.1\.0\.0\.2\.ip6\.arpa +RIPE NCC +2026-12-29/m);
	const json = JSON.parse(await get("/ds/pair/14-2.json"));
	assert.deepEqual(json.seen, []);
	assert.deepEqual([json.seenInReverseZones[0].zone,
	    json.seenInReverseZones[0].runBy], [RIPE, "RIPE NCC"]);
	// A pair that no reverse zone has says nothing of them.
	const other = await get("/ds/pair/13-2");
	assert.match(other, /<p>Not observed\. The/);
	assert.doesNotMatch(other, /Reverse zones/);

	assert.match(await get(`/ds/domain/${NAME}/14-2`),
	    /The zone&#39;s own server at 192\.0\.2\.1 said that/);
	const proof = JSON.parse(await get(`/ds/domain/${NAME}/14-2/latest.json`));
	assert.deepEqual([proof.zone, proof.runBy], [RIPE, "RIPE NCC"]);
	await get(`/ds/domain/${NAME}/14-2/first.json`);
});

test("IANA's lists are fetched once a day, if there is a reverse zone",
    async () => {
	const fake = new Fake();
	fake.dns = (await dns()).t;
	const asked = () => fake.registries.splice(0).filter((r) =>
	    r.startsWith("ipv"));
	fake.examples = [{ domain: "one.example", how: "cds", ours: true }];
	await fake.hour();
	assert.deepEqual(asked(), []);
	fake.examples = [MINE];
	fake.later(1);
	await fake.hour();
	assert.deepEqual(asked(), ["ipv4", "ipv6"]);
	fake.later(1);
	await fake.hour();
	assert.deepEqual(asked(), []);
	fake.later(22);
	await fake.hour();
	assert.deepEqual(asked(), ["ipv4", "ipv6"]);
	assert.equal(fake.looks.length > 0, true);
});
