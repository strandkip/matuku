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
import type { TrustAnchor } from "../src/dns/registry.ts";
import type { Transport } from "../src/dns/query.ts";
import { decodeMessage } from "../src/dns/wire.ts";
import { proveAll, Prover, RESOLVER } from "../src/proof.ts";
import type { Candidates, Report } from "../src/report.ts";
import { CloudStore } from "../src/store.ts";
import { dsFor, genKey, rd, T, world, Zone, type Key, type Server } from
    "./dns/world.ts";
import { database, MemoryBucket } from "./helpers.ts";

const SERVER = "192.0.2.1";
const ROOT_SERVER = "192.0.2.53";
const hex = (b: Uint8Array) => [...b].map((c) =>
    c.toString(16).padStart(2, "0")).join("").toUpperCase();

// A DS nobody has the key for.
const ds = (algorithm: number, digestType: number, octet = 0) =>
    Uint8Array.from([0, 1, algorithm, digestType, octet,
	...new Array(31).fill(7)]);

// The root zone and a TLD, example, that delegates one, two and new.
async function make(options: { algorithm?: number; wrongKey?: boolean;
    expired?: boolean; server?: Server; both?: boolean;
    root?: boolean } = {}) {
	const rootKey = await genKey(13);
	const key = await genKey(options.algorithm ?? 13);
	const parentHas: Key = options.wrongKey ? await genKey(13) : key;
	const now = Math.floor(Date.now() / 1000);
	const ns = (n: string): [string, number, number, Uint8Array] =>
	    [n, T.NS, 3600, rd.NS("ns.example.")];
	const root = { apex: ".", keys: [rootKey], records: [
		[".", T.SOA, 3600, rd.SOA("a.root.", 1)],
		options.root ? [".", T.NS, 3600, rd.NS("a.root.")] : ns("."),
		["a.root.", T.A, 3600, rd.A(ROOT_SERVER)], ns("example."),
		["example.", T.DS, 3600, await dsFor("example.", parentHas)],
		["ns.example.", T.A, 3600, rd.A(SERVER)],
	] as [string, number, number, Uint8Array][] };
	const tld = { apex: "example.", keys: [key], records: [
		["example.", T.SOA, 3600, rd.SOA("ns.example.", 1)],
		ns("example."), ["ns.example.", T.A, 3600, rd.A(SERVER)],
		ns("one.example."), ["one.example.", T.DS, 3600, ds(8, 2)],
		ns("two.example."), ["two.example.", T.DS, 3600, ds(8, 2, 1)],
		["two.example.", T.DS, 3600, ds(18, 2)],
		ns("bare.example."),
	] as [string, number, number, Uint8Array][],
	...(options.expired ? { inception: now - 7200,
	    expiration: now - 3600 } : {}) };
	const zones = [await new Zone(root).sign(root),
	    await new Zone(tld).sign(tld)];
	// Whether the TLD's server has the zone of one.example too.
	const child = new Zone({ apex: "one.example.", records: [
		["one.example.", T.SOA, 3600, rd.SOA("ns.example.", 1)],
		ns("one.example.")] });
	const server = { zones: options.both ? [zones[1]!, child] : [zones[1]!],
	    ...options.server };
	const { t, sent } = world({ [SERVER]: server,
	    [ROOT_SERVER]: { zones: [zones[0]!] } }, zones);
	t.tcpMany = (address, port, queries, ms) => Promise.all(queries.map(
	    (q) => t.tcp(address, port, q, ms).catch((e: Error) => e)));
	const anchor: TrustAnchor = { keyTag: rootKey.tag, algorithm: 13,
	    digestType: 2, digest: hex((await dsFor(".", rootKey))
		.slice(4)), validFrom: "2020-01-01T00:00:00+00:00" };
	return { t, sent, anchors: [anchor], rootHas: ROOT_SERVER,
	    prover: new Prover(t, [anchor]) };
}

const want = (algorithm: number, digestType: number, ...names: string[]):
    Candidates => ({ algorithm, digestType, names });

const NONE = new Map<string, string>();

test("a pair is proved by the TLD's own server, with its chain",
    async () => {
	const { prover, sent } = await make();
	const { proofs, failed } = await prover.prove("example",
	    [want(8, 2, "ONE.example."), want(18, 2, "two.example.")], NONE);
	assert.deepEqual(failed, []);
	assert.deepEqual(proofs.map((p) => [p.tld, p.algorithm, p.digestType,
	    p.name, p.verdict]), [["example", 8, 2, "one.example", "valid"],
	    ["example", 18, 2, "two.example", "valid"]]);
	assert.deepEqual(proofs[1]!.answers.map((a) => [a.question,
	    a.server]), [["two.example. IN SOA", SERVER],
	    ["example. IN DNSKEY", SERVER], ["example. IN DS", RESOLVER],
	    [". IN DNSKEY", RESOLVER]]);
	// It is a referral.
	const m = decodeMessage(proofs[1]!.answers[0]!.response);
	assert.deepEqual([m.header.aa, m.header.rd, m.answer.length], [false,
	    false, 0]);
	// One query for each pair, and one for the TLD's keys.
	assert.equal(sent.filter((s) => s.how === "tcp").length, 3);
});

test("a server that has the child zone too is asked for the DS", async () => {
	const { prover, sent } = await make({ both: true });
	const { proofs } = await prover.prove("example", [want(8, 2,
	    "one.example"), want(18, 2, "two.example")], NONE);
	assert.deepEqual(proofs.map((p) => [p.name, p.verdict,
	    p.answers[0]!.question]), [
	    ["one.example", "valid", "one.example. IN DS"],
	    ["two.example", "valid", "two.example. IN SOA"]]);
	assert.equal(sent.filter((s) => s.how === "tcp").length, 4);
});

test("the root zone's own delegations are proved, by a root server",
    async () => {
	const { prover, rootHas } = await make({ root: true });
	const { proofs, failed } = await prover.prove(".",
	    [want(13, 2, "example.", ".")], NONE);
	assert.deepEqual(failed, []);
	assert.deepEqual(proofs.map((p) => [p.tld, p.name, p.verdict]),
	    [[".", "example", "valid"]]);
	assert.deepEqual(proofs[0]!.answers.map((a) => [a.question, a.server]),
	    [["example. IN SOA", rootHas], [". IN DNSKEY", RESOLVER]]);
});

test("a name whose DS has gone is passed over", async () => {
	const { prover } = await make();
	const { proofs } = await prover.prove("example", [want(8, 2,
	    "gone.example", "bare.example", "one.example")], NONE);
	assert.deepEqual(proofs.map((p) => p.name), ["one.example"]);
	// A DS, but not with the pair.
	const { failed } = await prover.prove("example",
	    [want(13, 2, "one.example", "two.example")], NONE);
	assert.deepEqual(failed, ["13/2"]);
});

test("the name that proved it last is kept while it can be", async () => {
	const { prover, sent } = await make();
	const names = ["one.example", "two.example"];
	for (const name of names) {
		const { proofs } = await prover.prove("example",
		    [want(8, 2, ...names)], new Map([["8/2", name]]));
		assert.equal(proofs[0]!.name, name);
	}
	const { proofs } = await prover.prove("example",
	    [want(8, 2, ...names)], new Map([["8/2", "gone.example"]]));
	assert.equal(names.includes(proofs[0]!.name), true);
	assert.equal(sent.filter((s) => s.name === "gone.example.").length, 1);
});

test("without a server that answers, the resolver is asked", async () => {
	for (const server of [{ silent: true }, { cancel: true }]) {
		const { prover } = await make({ server: server as Server });
		const { proofs } = await prover.prove("example",
		    [want(8, 2, "one.example")], NONE);
		assert.equal(proofs[0]!.verdict, "valid");
		assert.equal(proofs[0]!.answers[0]!.server, RESOLVER);
		assert.equal(proofs[0]!.answers[0]!.question,
		    "one.example. IN DS");
	}
});

test("what does not validate proves nothing", async () => {
	const spoil = (r: Uint8Array, _: string, type: number) => {
		// The last octet of the DS, which the signature covers.
		const at = r.findIndex((_, i) => type === T.SOA &&
		    r.slice(i, i + 31).every((c) => c === 7));
		if (at >= 0)
			r[at] = 8;
		return r;
	};
	const notAA = (r: Uint8Array, _: string, type: number) => {
		if (type === T.DS)
			r[2]! &= ~4;
		return r;
	};
	for (const options of [{ server: { mangle: spoil } },
	    { both: true, server: { mangle: notAA } }, { wrongKey: true },
	    { expired: true }, { server: { refuse: true } }]) {
		const { prover } = await make(options as object);
		const proved = await prover.prove("example",
		    [want(8, 2, "one.example")], NONE)
		    .then((r) => r.proofs.length, () => 0);
		assert.equal(proved, 0, JSON.stringify(options));
	}
	// The root's key is not one we trust.
	const { t, anchors } = await make();
	await assert.rejects(new Prover(t, [{ ...anchors[0]!,
	    digest: "00".repeat(32) }]).prove("example",
	    [want(8, 2, "one.example")], NONE));
	await assert.rejects(new Prover(t, [{ ...anchors[0]!,
	    validUntil: "2021-01-01T00:00:00+00:00" }]).prove("example",
	    [want(8, 2, "one.example")], NONE));
});

test("a name outside the TLD is never asked about", async () => {
	const { prover, sent } = await make();
	const { proofs } = await prover.prove("example", [want(8, 2,
	    "one.other", "example", "oneexample", "a..example", "")], NONE);
	assert.equal(proofs.length, 0);
	assert.equal(sent.some((s) => s.how === "tcp"), false);
});

const asReport = (zone: string, candidates: Candidates[],
    numbers: Record<string, number> = {}): Report => ({ zone, candidates,
	modified: null, last: null, pairs: [], numbers: { curl: 0, gzip: 0, awk: 0,
	first_soa: 1, last_soa: 1, ...numbers } });

test("the first proof and the latest are kept, and no other name",
    async () => {
	const { t, anchors } = await make();
	const { db, d1 } = await database();
	const bucket = new MemoryBucket();
	const store = new CloudStore(d1, bucket as unknown as R2Bucket);
	const logs: unknown[] = [];
	const run = (...names: string[]) => proveAll(t, store, [
	    asReport("example", [want(8, 2, ...names),
		want(7, 1, "secret.example")]),
	    asReport("cut", [want(8, 2, "one.cut")], { last_soa: 0 })],
	    (...l) => logs.push(l), anchors);
	await run("one.example");
	const first = bucket.objects.get("proofs/example/8-2/first.json");
	await run("two.example", "one.example");
	assert.deepEqual([...bucket.objects.keys()].sort(),
	    ["proofs/example/8-2/first.json",
	    "proofs/example/8-2/latest.json"]);
	assert.equal(bucket.objects.get("proofs/example/8-2/first.json"),
	    first);
	const latest = JSON.parse(
	    bucket.objects.get("proofs/example/8-2/latest.json")!);
	assert.equal(latest.name, "one.example");
	assert.match(latest.notice, /marketing/);
	assert.equal(latest.answers.length, 4);
	const bytes = Uint8Array.from(atob(latest.answers[0].response),
	    (c) => c.charCodeAt(0));
	assert.equal(decodeMessage(bytes).question[0]!.name, "one.example.");

	const rows = db.prepare("SELECT * FROM proofs").all();
	assert.equal(rows.length, 1);
	assert.equal(rows[0].last_name, "one.example");
	assert.equal(rows[0].last_at > rows[0].first_at, true);
	const kept = JSON.stringify([logs, rows, [...bucket.objects]]);
	assert.equal(/secret|two\.example/.test(kept), false);
	assert.deepEqual(logs[0], ["no proof",
	    { zone: "example", pairs: ["7/1"] }]);
});

test("no error's message is logged, since it might quote a name",
    async () => {
	const { t, anchors } = await make();
	const logs: unknown[] = [];
	const run = (t: Transport, proofs: () => Promise<void>) => proveAll(t,
	    { proven: async () => new Map(), proofs } as any,
	    [asReport("example", [want(8, 2, "one.example")])],
	    (...l) => logs.push(l), anchors);
	const fail = async () => { throw new RangeError("other.example"); };
	await run(t, fail);
	await run({ ...t, doh: fail }, async () => {});
	assert.deepEqual(logs, [
	    ["could not keep proofs", { zone: "example", why: "RangeError" }],
	    ["no proof", { zone: "example", why: "RangeError" }]]);
});

test("a TLD's keys come from the resolver if its server fails to give them",
    async () => {
	const { prover, t } = await make();
	const many = t.tcpMany!;
	t.tcpMany = async (a, port, queries, ms) => (await many(a, port,
	    queries, ms)).map((r, i) => decodeMessage(queries[i]!)
		.question[0]!.type === T.DNSKEY ? new Error("late") : r);
	const { proofs } = await prover.prove("example",
	    [want(8, 2, "one.example")], NONE);
	assert.equal(proofs[0]!.verdict, "valid");
	assert.deepEqual(proofs[0]!.answers.slice(0, 2).map((a) => a.server),
	    [SERVER, RESOLVER]);
});

test("TLDs with a pair never proved go first", async () => {
	const { t, anchors } = await make();
	const store = { proven: async () => new Map([
	    ["old", new Map([["8/2", "a.old"]])],
	    ["part", new Map([["8/2", "a.part"]])]]), proofs: async () => {} };
	// Three are proved at once, and time runs out as the first of them
	// is done with. No name here can be proved, so each TLD tried is
	// logged. Which is done with first is a matter of chance.
	const logs: Record<string, unknown>[] = [];
	let late = 0;
	await proveAll({ ...t, now: () => t.now() + late }, store as any,
	    [asReport("old", [want(8, 2, "a.old")]),
	    asReport("part", [want(8, 2, "a.part"), want(13, 2, "b.part")]),
	    asReport("new", [want(8, 2, "a.new")]),
	    asReport("newer", [want(8, 2, "a.newer")])],
	    (_, d) => {
		logs.push(d!);
		late = 86_400_000;
	    }, anchors);
	assert.deepEqual(logs.flatMap((d) => d.zone ?? []).sort(),
	    ["new", "newer", "part"]);
	assert.deepEqual(logs.at(-1), { zones: 1 });
});
