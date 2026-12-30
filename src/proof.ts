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
 * The proof that a TLD's registry publishes a DS with some pair of
 * algorithm and digest type: the answer to one query, as received, with
 * the answers needed to validate it from the root zone's keys. CZDS says
 * where to look; this is what the DNS itself says (decision 0002).
 *
 * The query goes over TCP to one of the TLD's own servers. It is what a
 * resolver would send: the name's SOA, with RD clear and DO set, which gets
 * a referral with the DS and its signature. Not every server does well with
 * a query for the DS itself, so that is asked only of one that also has the
 * child zone, and so does not refer. If no server can be reached from a
 * Worker, a public resolver is asked for the DS over DoH. The proof says
 * which was asked, and what. A proof is kept only if it validates here, unless
 * its algorithm is one that Workers cannot check, which it says.
 */

import { algorithmKnown, dsMatches, KeyCache, lowerName, ownerOf,
    parseDNSKEY, parseDS, parseRRSIG, sameName, signedData, sigWindow,
    verifySig, type DNSKEY, type Name } from "./dns/dnssec.ts";
import { RESOLVERS, type Transport } from "./dns/query.ts";
import { isCloudflare } from "./dns/reach.ts";
import { TRUST_ANCHORS, type TrustAnchor } from "./dns/registry.ts";
import { decodeMessage, encodeQuery, nameText, parseName, type Message } from
    "./dns/wire.ts";
import { unread, type Candidates, type Report } from "./report.ts";
import { isReverse, zoneFor } from "./below.ts";
import type { Example } from "./examples.ts";
import { rirOf, type Block } from "./iana.ts";
import type { Store } from "./store.ts";

const A = 1, NS = 2, SOA = 6, AAAA = 28, DS = 43, RRSIG = 46, DNSKEY_TYPE = 48;

const TIMEOUT = 10_000;
// A name whose DS has gone since the zone was made is passed over for
// the next, this many times.
const MAX_NAMES = 4;
// Servers of a TLD to try before asking a resolver.
const MAX_SERVERS = 3;

export const RESOLVER = RESOLVERS.cloudflare!;

// An answer as received, and where from: an address, or a DoH URL.
export interface Received {
	question: string;
	server: string;
	at: number;
	response: Uint8Array;
}

export interface Proof {
	// The zone: a TLD, one below a TLD, or the root zone.
	tld: string;
	algorithm: number;
	digestType: number;
	// The name with the DS, without its final dot.
	name: string;
	// "valid", or "unsupported" if a signature on the way has an
	// algorithm that cannot be checked here.
	verdict: Verdict;
	// The one with the DS, then the DNSKEY and DS of the zone, and of each
	// zone above it, and last the root's DNSKEY. A proof from the root zone
	// has only the first and last.
	answers: Received[];
}

// What a registry's zone has for a domain that we watch. There may be no pairs,
// and then the first answer is all there is.
export interface Look {
	name: string;
	zone: string;
	// The RIR that runs it, if it is one for addresses.
	runBy?: string;
	pairs: { algorithm: number; digestType: number }[];
	verdict: Verdict;
	answers: Received[];
}

export type Verdict = "valid" | "unsupported";

// Why a chain or an answer does not prove anything. The message is logged,
// so it is always one of ours, and never has a name or another error's words.
class NoProof extends Error {
}

// Makes proofs, for one run. It holds the root's keys, and those of zones that
// have others below them.
export class Prover {
	t: Transport;
	cache = new KeyCache();
	above = new Map<string, Promise<Keys>>();
	anchors: TrustAnchor[];
	blocks: Block[];

	// The anchors are IANA's, but for the tests. The blocks are only for
	// reverse zones.
	constructor(t: Transport, anchors: TrustAnchor[] = TRUST_ANCHORS,
	    blocks: Block[] = []) {
		this.blocks = blocks;
		this.t = t;
		this.anchors = anchors;
	}

	// A proof for each pair for which one can be had. previous has the
	// name that last proved a pair, by "algorithm/digest type", which is
	// tried first, so that a proof changes only when it has to.
	async prove(tld: string, candidates: Candidates[],
	    previous: Map<string, string>):
	    Promise<{ proofs: Proof[]; failed: string[] }> {
		const zone = lowerName(parseName(tld));
		const wanted = await Promise.all(candidates.map(async (c) => {
			const key = `${c.algorithm}/${c.digestType}`;
			const last = previous.get(key);
			const names = (await shuffled(c.names.map(plain)))
			    .filter((n) => n !== last && isBelow(n, zone));
			return { ...c, key, names: [...(last === undefined ? [] :
			    [last]), ...names].slice(0, MAX_NAMES) };
		}));
		const servers = await this.servers(tld);
		const proofs: Proof[] = [];
		const failed: string[] = [];
		let keys: Keys | null = null;

		let left = wanted.filter((w) => w.names.length > 0);
		for (let i = 0; i < MAX_NAMES && left.length > 0; i++) {
			const asked: [string, number][] = left.map(
			    (w) => [w.names[i]!, SOA]);
			// The root zone's own keys are the ones that all else needs.
			if (zone.length === 0)
				keys ??= await this.trustedRoot();
			if (keys === null)
				asked.unshift([tld, DNSKEY_TYPE]);
			const answers = await this.ask(servers, asked);
			// Without the TLD's keys nothing proves any of its pairs, so
			// a failure here is the whole TLD's.
			if (keys === null) {
				const own = answers.shift()!;
				keys = await this.keys(tld, own instanceof Error ?
				    await this.resolve(tld, DNSKEY_TYPE) : own);
			}
			// A server that has the child zone too answers from it.
			const child = left.map((_, j) => j).filter((j) =>
			    answersItself(answers[j]!));
			if (child.length > 0) {
				const again = await this.ask(servers, child.map(
				    (j) => [left[j]!.names[i]!, DS]));
				for (const [k, j] of child.entries())
					answers[j] = again[k]!;
			}
			const next: typeof left = [];
			for (const [j, w] of left.entries()) {
				try {
					const name = w.names[i]!;
					const verdict = await this.check(answers[j]!,
					    parseName(name), DS, zone, keys, (d) => {
						const ds = parseDS(d);
						return ds?.algorithm === w.algorithm &&
						    ds.digestType === w.digestType;
					});
					proofs.push({ tld, algorithm: w.algorithm,
					    digestType: w.digestType,
					    name, verdict,
					    answers: [answers[j] as Received,
						...keys.answers] });
				} catch (e) {
					if (!(e instanceof NoProof))
						throw e;
					if (i + 1 < w.names.length)
						next.push(w);
					else
						failed.push(w.key);
				}
			}
			left = next;
		}
		return { proofs, failed };
	}

	// Which pairs a domain's DS records have now. They have to be signed by the
	// registry's zone, and to validate, as for any other proof. That there are
	// none is only what the zone's server says, and is not proved.
	async look({ domain: name }: Example): Promise<Look> {
		const { zone, ...by } = isReverse(name) ? await this.reverse(name) :
		    { zone: zoneFor(name) };
		const servers = await this.servers(zone);
		let [answer] = await this.ask(servers, [[name, SOA]]);
		if (answersItself(answer!))
			[answer] = await this.ask(servers, [[name, DS]]);
		const owner = lowerName(parseName(name));
		if (says(answer!, owner, lowerName(parseName(zone))))
			return { name, zone, ...by, pairs: [], verdict: "valid",
			    answers: [answer as Received] };
		const found = rdatas(answer!, owner, DS).map(parseDS)
		    .filter((d) => d !== null);
		const up = lowerName(parseName(zone));
		const keys = await this.keysAbove(up);
		const verdict = await this.check(answer!, owner, DS, up, keys);
		const pairs = new Map(found.map(({ algorithm, digestType }) =>
		    [`${algorithm}/${digestType}`, { algorithm, digestType }]));
		return { name, zone, ...by, pairs: [...pairs.values()], verdict,
		    answers: [answer as Received, ...keys.answers] };
	}

	// The zone that has a reverse zone's DS records, or would have, and the RIR
	// that runs it (decision 0009). It has to be one that IANA delegates, since
	// one further down is run by somebody who got addresses from the RIR.
	private async reverse(name: string):
	    Promise<{ zone: string; runBy: string }> {
		const owner = lowerName(parseName(name));
		const answer = await this.resolve(name, DS);
		const up = parentOf(answer, owner);
		const zone = plain(nameText(up));
		const runBy = rirOf(this.blocks, zone);
		const above = isReverse(zone) ?
		    signerOf(await this.resolve(zone, DS), up) : [];
		if (runBy === null || above.length !== 2)
			throw new NoProof(this.blocks.length === 0 ?
			    "we do not have IANA's lists of addresses yet" :
			    "its DS records are not in a zone that an RIR runs");
		return { zone, runBy };
	}

	// Addresses of the TLD's servers that a Worker can reach.
	private async servers(tld: string): Promise<string[]> {
		// Without an answer there is none, and the resolver will do.
		const lookup = async (name: string, type: number) => {
			try {
				return records(await this.resolve(name, type), type)
				    .map((r) => r.rdata);
			} catch {
				return [];
			}
		};
		const names = (await lookup(tld, NS)).sort()
		    .slice(0, MAX_SERVERS);
		const found = await Promise.all(names.flatMap((n) =>
		    [A, AAAA].map((type) => lookup(n, type))));
		// One address of each server before a second of any.
		const [v4, v6] = [0, 1].map((k) => found.filter(
		    (_, i) => i % 2 === k).map((l) => l[0]));
		return [...v4!, ...v6!].filter((a): a is string =>
		    a !== undefined && !isCloudflare(a)).slice(0, MAX_SERVERS);
	}

	// Ask the first of the servers that answers, or else the resolver, which
	// gives no referrals, so it is asked for the DS where they are asked for
	// the SOA.
	private async ask(servers: string[], questions: [string, number][]):
	    Promise<(Received | Error)[]> {
		while (servers.length > 0) {
			const server = servers[0]!;
			const first = this.t.random16();
			const queries = questions.map(([name, type], i) =>
			    query(name, type, (first + i) & 0xffff, false));
			const answers = await this.t.tcpMany!(server, 53,
			    queries, TIMEOUT);
			if (answers.some((a) => !(a instanceof Error)))
				return answers.map((a, i) => a instanceof Error ? a :
				    { question: text(questions[i]!), server,
				    at: this.t.now(), response: a });
			// Not to be tried again for this TLD.
			servers.shift();
		}
		return Promise.all(questions.map(([name, type]) =>
		    this.resolve(name, type === SOA ? DS : type).catch((e: Error) => e)));
	}

	private async resolve(name: string, type: number): Promise<Received> {
		const response = await this.t.doh(RESOLVER,
		    query(name, type, 0, true), TIMEOUT);
		return { question: text([name, type]), server: RESOLVER,
		    at: this.t.now(), response };
	}

	// A zone's keys, from its DNSKEY answer, once they are proven by its DS
	// in the zone above. That is the root zone for a TLD, but for one below
	// a TLD it need not be at the next label up, so the DS's signer says
	// which it is. A wrong signer proves nothing, since its own keys are
	// proven in the same way.
	private async keys(tld: string, dnskey: Received | Error):
	    Promise<Keys> {
		const zone = lowerName(parseName(tld));
		const ds = await this.resolve(tld, DS);
		const up = signerOf(ds, zone);
		const parent = await this.keysAbove(up);
		const above = await this.check(ds, zone, DS, up, parent);
		const anchors = rdatas(ds, zone, DS).map(parseDS)
		    .filter((d) => d !== null);
		const own = await this.trust(dnskey, zone, async (k) =>
		    (await Promise.all(anchors.map((d) =>
			dsMatches(zone, d, k)))).includes(true));
		return { keys: own.keys, verdict: worse(parent.verdict,
		    worse(above, own.verdict)),
		    answers: [dnskey as Received, ds, ...parent.answers] };
	}

	// The keys of a zone with others below it, which are asked for once.
	private keysAbove(zone: Name): Promise<Keys> {
		if (zone.length === 0)
			return this.trustedRoot();
		const name = nameText(zone);
		return this.once(name, async () => this.keys(name,
		    await this.resolve(name, DNSKEY_TYPE)));
	}

	private once(name: string, get: () => Promise<Keys>): Promise<Keys> {
		let keys = this.above.get(name);
		if (keys === undefined) {
			keys = get().catch((e) => {
				this.above.delete(name);
				throw e;
			});
			this.above.set(name, keys);
		}
		return keys;
	}

	private trustedRoot(): Promise<Keys> {
		return this.once(".", () => this.rootKeys());
	}

	private async rootKeys(): Promise<Keys> {
		const answer = await this.resolve(".", DNSKEY_TYPE);
		const now = this.t.now();
		const anchors = this.anchors.filter((a) =>
		    (a.validFrom === undefined || Date.parse(a.validFrom) <= now) && (a.validUntil === undefined ||
		    now < Date.parse(a.validUntil)));
		const own = await this.trust(answer, [], async (k) =>
		    (await Promise.all(anchors.map((a) => dsMatches([], {
			keyTag: a.keyTag, algorithm: a.algorithm,
			digestType: a.digestType, digest: unhex(a.digest),
		    }, k)))).includes(true));
		return { ...own, answers: [answer] };
	}

	// A zone's keys, if the set is signed by one that is trusted.
	private async trust(answer: Received | Error, zone: Name,
	    trusted: (k: DNSKEY) => Promise<boolean>):
	    Promise<{ keys: DNSKEY[]; verdict: Verdict }> {
		// Protocol 3 and the Zone Key flag: RFC 4034, section 2.1.
		const keys = rdatas(answer, zone, DNSKEY_TYPE).map(parseDNSKEY)
		    .filter((k) => k !== null)
		    .filter((k) => k.protocol === 3 && (k.flags & 0x100) !== 0);
		const entry: DNSKEY[] = [];
		for (const k of keys)
			if (await trusted(k))
				entry.push(k);
		return { keys, verdict: await this.check(answer, zone,
		    DNSKEY_TYPE, zone, { keys: entry, verdict: "valid",
			answers: [] }) };
	}

	// Whether an answer or a referral has an RRset, signed by one of a
	// zone's keys, and holding a record that will do.
	private async check(answer: Received | Error, owner: Name, type: number,
	    zone: Name, keys: Keys, wanted = (_: Uint8Array) => true):
	    Promise<Verdict> {
		const name = lowerName(owner);
		const set = rdatas(answer, name, type);
		if (!set.some(wanted))
			throw new NoProof("the record is not there");
		const message = read(answer);
		if ((answer as Received).server !== RESOLVER &&
		    !isReferral(message) && !message.header.aa)
			throw new NoProof("not an authoritative answer");
		let verdict: Verdict | null = null;
		for (const rr of section(message)) {
			if (rr.type !== RRSIG || rr.wire === undefined ||
			    !sameName(ownerOf(rr), name))
				continue;
			const sig = parseRRSIG(rr.wire);
			const left = sig === null ? null :
			    sigWindow(sig, this.t.now());
			// None of these names is made from a wildcard.
			if (sig === null || left === null || left < 0 ||
			    sig.typeCovered !== type || !sameName(sig.signer, zone) ||
			    sig.labels !== name.length)
				continue;
			const data = signedData(sig, name, type, 1, set);
			for (const k of keys.keys) {
				if (k.tag !== sig.keyTag ||
				    k.algorithm !== sig.algorithm)
					continue;
				const v = algorithmKnown(k.algorithm) ?
				    await verifySig(this.cache, k, sig, data) :
				    "unsupported";
				if (v === "valid")
					return keys.verdict;
				if (v === "unsupported")
					verdict = v;
			}
		}
		if (verdict === null)
			throw new NoProof("no signature is valid");
		return verdict;
	}
}

// How many TLDs to prove at once, and for how long to go on beginning
// more. A Worker may have six connections open at a time.
const AT_ONCE = 3;
const LONGEST = 5 * 60_000;

// Prove what these reports found, and keep the proofs. A pair for which
// there is none today keeps the ones it had.
export async function proveAll(t: Transport, store: Store,
    reports: Report[], log: (message: string,
	details?: Record<string, unknown>) => void,
    anchors = TRUST_ANCHORS): Promise<void> {
	await proveZones(t, store, reports.filter((r) => unread(r) === null)
	    .map((r) => ({ zone: r.zone, candidates: r.counts!.candidates }))
	    .filter((r) => r.candidates.length > 0), log, anchors);
}

export interface Wanted {
	zone: string;
	candidates: Candidates[];
}

// The same for these zones and names. It returns how many zones there was no
// time for.
export async function proveZones(t: Transport, store: Store,
    zones: Wanted[], log: (message: string,
	details?: Record<string, unknown>) => void,
    anchors = TRUST_ANCHORS): Promise<number> {
	const queue = [...zones];
	if (queue.length === 0)
		return 0;
	const end = t.now() + LONGEST;
	const prover = new Prover(t, anchors);
	const previous = await store.proven(queue.map((r) => r.zone));
	// Those with a pair never proved go first, so that if time runs out,
	// it is not always on the same ones.
	const unproved = (r: typeof queue[number]) => r.candidates.some((c) =>
	    !previous.get(r.zone)?.has(`${c.algorithm}/${c.digestType}`));
	queue.sort((a, b) => Number(unproved(b)) - Number(unproved(a)));
	const worker = async () => {
		while (queue.length > 0 && t.now() < end) {
			const { zone, candidates } = queue.shift()!;
			try {
				const { proofs, failed } = await prover.prove(zone,
				    candidates, previous.get(zone) ?? new Map());
				try {
					await store.proofs(proofs);
				} catch (e) {
					// They are lost, and made again later.
					log("could not keep proofs",
					    { zone, why: kind(e) });
				}
				if (failed.length > 0)
					log("no proof", { zone, pairs: failed });
			} catch (e) {
				log("no proof", { zone, why:
				    e instanceof NoProof ? e.message : kind(e) });
			}
		}
	};
	await Promise.all(Array.from({ length: AT_ONCE }, worker));
	if (queue.length > 0)
		log("no time for proofs", { zones: queue.length });
	return queue.length;
}

// Look up domains that we watch, and keep what is found. It returns the names of
// those that it learnt something of. These names are public, so they may be
// logged.
export async function lookAll(t: Transport, store: Store, day: string,
    examples: Example[], log: (message: string,
	details?: Record<string, unknown>) => void,
    anchors = TRUST_ANCHORS): Promise<string[]> {
	const end = t.now() + LONGEST;
	const prover = new Prover(t, anchors, examples.some((e) =>
	    isReverse(e.domain)) ? await store.blocks() : []);
	const done: string[] = [];
	for (const e of examples) {
		if (t.now() >= end) {
			log("no time for every domain that we watch",
			    { left: examples.slice(examples.indexOf(e)).length });
			break;
		}
		let look: Look | null = null;
		let why = "";
		try {
			look = await prover.look(e);
		} catch (x) {
			why = x instanceof NoProof ? x.message : kind(x);
			log("could not look up a domain that we watch",
			    { name: e.domain, why });
		}
		await store.looked(day, e.domain, look ?? why);
		if (look !== null)
			done.push(e.domain);
	}
	return done;
}

// What sort of error it is, since its message might quote a name.
function kind(e: unknown): string {
	return e instanceof Error ? e.constructor.name : typeof e;
}

interface Keys {
	keys: DNSKEY[];
	verdict: Verdict;
	answers: Received[];
}

const worse = (a: Verdict, b: Verdict): Verdict =>
    a === "valid" ? b : a;

function query(name: string, type: number, id: number, rd: boolean):
    Uint8Array {
	return encodeQuery({ id, name: parseName(name), type, class: 1, rd,
	    cd: false, ad: false, edns: true, do: true, udpSize: 1232,
	    nsid: false });
}

const TYPES: Record<number, string> = { [A]: "A", [NS]: "NS",
    [SOA]: "SOA", [AAAA]: "AAAA", [DS]: "DS", [DNSKEY_TYPE]: "DNSKEY" };

function text([name, type]: [string, number]): string {
	return `${name.replace(/\.?$/, ".")} IN ${TYPES[type]}`;
}

function read(answer: Received | Error): Message {
	if (answer instanceof Error)
		throw new NoProof("no answer");
	try {
		return decodeMessage(answer.response);
	} catch {
		throw new NoProof("an answer that cannot be read");
	}
}

// A referral, which is what a query for the SOA is sent to get.
const isReferral = (m: Message): boolean =>
    m.question[0]?.type === SOA && !m.header.aa && m.answer.length === 0;

// Where a message has the records that it was asked for.
const section = (m: Message): Message["answer"] =>
    isReferral(m) ? m.authority : m.answer;

// Whether a server asked for the SOA has the zone, and so does not refer.
function answersItself(answer: Received | Error): boolean {
	try {
		const m = read(answer);
		return m.question[0]?.type === SOA && m.header.aa &&
		    m.rcode === 0;
	} catch {
		return false;
	}
}

// Whether an answer says that a name has no DS records: a referral without them,
// or an authoritative answer that has none or that the name is not there. The
// resolver's word is enough if it validated it.
function says(answer: Received | Error, name: Name, zone: Name): boolean {
	const m = read(answer);
	if ((m.rcode !== 0 && m.rcode !== 3) || m.header.tc ||
	    section(m).some((r) => r.type === DS || r.type === RRSIG &&
		r.rdata.startsWith("DS ")))
		return false;
	if ((answer as Received).server === RESOLVER)
		return m.header.ad;
	// A referral has to be for the name, and not to the zone that we asked or
	// one above it, as from a server that no longer has it.
	return isReferral(m) && m.rcode === 0 ? m.authority.some((r) => r.type === NS &&
	    sameName(ownerOf(r), name)) : m.header.aa &&
	    (m.rcode === 3 || m.question[0]?.type === DS) &&
	    m.answer.length === 0 && m.authority.some((r) => r.type === SOA &&
		sameName(ownerOf(r), zone));
}

function records(answer: Received, type: number): Message["answer"] {
	const m = read(answer);
	if (m.rcode !== 0)
		throw new NoProof(`RCODE ${m.rcode}`);
	return section(m).filter((r) => r.type === type && r.class === 1 &&
	    r.malformed === undefined);
}

// The RDATA of the records of a type at a name, in canonical form.
function rdatas(answer: Received | Error, name: Name, type: number):
    Uint8Array[] {
	if (answer instanceof Error)
		throw new NoProof("no answer");
	return records(answer, type).filter((r) => r.wire !== undefined &&
	    sameName(ownerOf(r), name)).map((r) => r.wire!);
}

// The zone that signed a name's DS records, which has to be above the name.
function signerOf(answer: Received, name: Name): Name {
	for (const rr of records(answer, RRSIG)) {
		const sig = rr.wire === undefined || !sameName(ownerOf(rr), name) ?
		    null : parseRRSIG(rr.wire);
		if (sig?.typeCovered === DS && sig.signer.length < name.length &&
		    sameName(name.slice(name.length - sig.signer.length),
			sig.signer))
			return lowerName(sig.signer);
	}
	throw new NoProof("no signature on the zone's DS");
}

// The zone that has a name's DS records or, if there are none, would.
function parentOf(answer: Received, name: Name): Name {
	const m = read(answer);
	if (m.answer.length > 0)
		return signerOf(answer, name);
	const soa = m.authority.find((r) => r.type === SOA);
	const zone = soa === undefined ? null : lowerName(ownerOf(soa));
	if (zone === null || !isBelow(nameText(name), zone))
		throw new NoProof("no zone above it");
	return zone;
}

// The names in an order that has nothing to do with the alphabet, and is
// the same each time: lowest SHA-256 first.
async function shuffled(names: string[]): Promise<string[]> {
	const hashed = await Promise.all(names.map(async (n) =>
	    [[...new Uint8Array(await crypto.subtle.digest("SHA-256",
		new TextEncoder().encode(n)))].map((b) =>
		String.fromCharCode(b)).join(""), n] as const));
	return hashed.sort((a, b) => a[0] < b[0] ? -1 : 1).map((h) => h[1]);
}

// As names are kept: lower case, no final dot.
function plain(name: string): string {
	return name.toLowerCase().replace(/\.$/, "");
}

function isBelow(name: string, zone: Name): boolean {
	try {
		const n = lowerName(parseName(name));
		return n.length > zone.length &&
		    sameName(n.slice(n.length - zone.length), zone);
	} catch {
		return false;
	}
}

function unhex(s: string): Uint8Array {
	return Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
}
