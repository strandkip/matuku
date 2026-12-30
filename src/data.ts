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
 * What the pages are made from, read from D1: IANA's registries as they
 * are now, what is known of each TLD's zone, and which pairs of algorithm
 * and digest type have been seen where.
 */

import { isReverse, KNOWN_BELOW, zoneFor } from "./below.ts";
import { EXAMPLES, type Example } from "./examples.ts";
import { dayOf } from "./offers.ts";
import { FIRST_HOUR, MAX_RUN } from "./run.ts";
import { TLD_TYPES } from "./tlds.ts";
import { ROOT } from "./transfers.ts";
import type { Source } from "./report.ts";
import { STATEMENTS, type Statement } from "./statements.ts";
import { lookup, type Reason, type Registry, type Which } from "./iana.ts";

// An algorithm or a digest type, by IANA's registry.
export interface Value {
	which: Which;
	value: number;
	name: string;
	description: string;
	use: string | null;
	validate: string | null;
	deny: Reason[];
}

export interface Pair {
	algorithm: number;
	digestType: number;
}

export interface Sighting extends Pair {
	tld: string;
	// Days, the first and last on which it was in the zone, and how many
	// delegations had it on the last.
	first: string;
	last: string;
	delegations: number;
	// Whether it was there when the zone was last read.
	current: boolean;
	// Whether it was seen only in domains that we watch, and not in the zone
	// (decision 0008). Then delegations is how many of those have it.
	watched?: true;
}

// A time during which a domain that we watch had a pair, with its proof.
export interface Span extends Pair {
	first: string;
	last: string;
	provedAt: number;
	server: string;
	verdict: string;
}

export interface Watched extends Omit<Example, "owner"> {
	// Its owner's name, if they want the credit. Nothing else of theirs gets here.
	credit: string | null;
	// The registry's zone that it is in. For a reverse zone it is the one that
	// has its DS records, null until we have found it, and an RIR runs it
	// (decision 0009).
	zone: string | null;
	runBy: string | null;
	// The first and last days on which we learnt what it had, if any.
	firstLooked: string | null;
	lastLooked: string | null;
	// The last day on which we tried and, if that failed, why.
	lastTried: string | null;
	why: string | null;
	// The oldest first.
	spans: Span[];
}

// The TLD that a zone is, or is below.
export const tldOf = (zone: string): string => zone === ROOT ? ROOT :
    zone.slice(zone.lastIndexOf(".") + 1);

// What kind a TLD is, by IANA's root zone database. Special ones are neither
// ccTLDs nor gTLDs: arpa, and the root zone itself. src/tlds.ts has only what
// the names get wrong.
export function typeOf(tld: string): "cc" | "g" | "special" {
	if (tld === ROOT)
		return "special";
	const type = Object.hasOwn(TLD_TYPES, tld) ? TLD_TYPES[tld] :
	    /^[a-z]{2}$/.test(tld) ? "cc" : "generic";
	return type === "cc" ? "cc" : type === "generic" ? "g" : "special";
}

// A TLD, or a zone.
export interface Tld {
	tld: string;
	// By CZDS. Null if it never has been.
	firstOffered: string | null;
	lastOffered: string | null;
	// How it was last read, or tried.
	source: Source;
	// Null if it has never been read whole.
	firstRead: string | null;
	lastRead: string | null;
	delegations: number | null;
	signed: number | null;
	// The last day on which it was tried and, if that failed, why.
	lastTried: string | null;
	why: string | null;
	// How long after the check-in it has been read, on average over the
	// last week, in milliseconds. Null if it has not been.
	after: number | null;
}

export interface ProofRow extends Pair {
	// The zone.
	tld: string;
	firstAt: number;
	firstVerdict: string;
	lastAt: number;
	lastServer: string;
	lastVerdict: string;
}

// IANA's two registries, as last fetched.
export class Registries {
	algorithms: Registry;
	digests: Registry;

	constructor(algorithms: Registry, digests: Registry) {
		this.algorithms = algorithms;
		this.digests = digests;
	}

	value(which: Which, value: number): Value {
		const e = lookup(this[which], value);
		return { which, value, name: e.mnemonic ?? e.description,
		    description: e.description, use: e.use,
		    validate: e.validate, deny: e.deny };
	}

	// Every value that the draft would have registries accept, however
	// rare it is in the zones.
	accepted(which: Which): Value[] {
		return this[which].entries.filter((e) => e.deny.length === 0)
		    .flatMap((e) => Array.from({ length: e.to - e.from + 1 },
			(_, i) => this.value(which, e.from + i)));
	}

	// Why the draft would deny a pair: nothing if it would not.
	denies(p: Pair): Value[] {
		return [this.value("algorithms", p.algorithm),
		    this.value("digests", p.digestType)]
		    .filter((v) => v.deny.length > 0);
	}
}

// Everything but the proofs.
export interface Data {
	registries: Registries;
	// The last day on which CZDS gave us its list.
	asked: string | null;
	// In how many seconds a page of this may have something new.
	fresh: number;
	// How many TLDs the root zone has, or null if we do not know yet.
	there: number | null;
	// Every TLD, whether we have its zone or not. The root zone is not one,
	// and so is counted with none of them, unless it is the one asked for.
	// Each stands for its own zone and those below it in which names are
	// registered: the domains are added up, and a pair is seen if it is in any
	// (decision 0006). Asked for a zone below a TLD, this has that alone.
	tlds: Tld[];
	sightings: Sighting[];
	// The same, zone by zone. A TLD's own comes first, and then the largest.
	// The zones below a TLD that we only know of are there if it is asked for.
	zones: Tld[];
	byZone: Sighting[];
	// The domains that we watch in those zones. What only they show is in
	// sightings too, and here by zone.
	watched: Watched[];
	seenInWatched: Sighting[];
	// The same for reverse zones, which are no part of any TLD.
	seenInReverse: Sighting[];
	root: { zone: Tld; sightings: Sighting[] } | null;
	// What registries say, of all the TLDs or of the one asked for.
	statements: Statement[];
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Browsers may keep a page for five minutes (src/site.ts), so any sooner
// would show them the same one again.
const SOONEST = 5 * MINUTE + 5_000;
// The Worker takes in what has been read once a minute, and then proves it.
const MARGIN = 2 * MINUTE;

// In how many seconds a page about these zones should be loaded again: when
// the next of them is likely to have been read, going by how long after the
// check-in that has been lately. That is today if any is still to be read,
// and otherwise tomorrow.
export function freshIn(zones: Tld[], asked: string | null,
    askedAt: number, now: number): number {
	const read = zones.filter((t) => t.lastOffered === asked ||
	    t.source !== "czds");
	const pending = read.filter((t) => t.lastTried !== asked);
	const first = (list: Tld[]) => MARGIN +
	    list.reduce((m, t) => Math.min(m, t.after ?? 0), MAX_RUN);
	const today = dayOf(now);
	const due = Date.parse(today) + FIRST_HOUR;
	let at: number;
	if (pending.length > 0 && now - askedAt < MAX_RUN)
		at = askedAt + first(pending);
	else if (asked !== today && now >= due)
		// It is late, and is tried again each hour.
		at = now + HOUR;
	else
		at = due + (now < due ? 0 : 24 * HOUR) + first(read);
	return Math.ceil(Math.max(at - now, SOONEST) / 1000);
}

// A zone that we know nothing of.
const unknown = (tld: string): Tld => ({ tld, firstOffered: null,
    lastOffered: null, source: "czds", firstRead: null, lastRead: null,
    delegations: null, signed: null, lastTried: null, why: null, after: null });

// The first and the last of some days.
const least = (days: string[]): string => [...days].sort()[0]!;
const most = (days: string[]): string => [...days].sort().at(-1)!;
const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);

function grouped<T>(list: T[], by: (x: T) => string): T[][] {
	const all = new Map<string, T[]>();
	for (const x of list) {
		const mine = all.get(by(x));
		if (mine === undefined)
			all.set(by(x), [x]);
		else
			mine.push(x);
	}
	return [...all.values()];
}

// One entry for each TLD, from its own zone and those below it. How it is
// offered and read is its own zone's.
export function rollUp(zones: Tld[]): Tld[] {
	return grouped(zones, (z) => tldOf(z.tld)).map((mine) => {
		const tld = tldOf(mine[0]!.tld);
		const own = mine.find((z) => z.tld === tld) ?? unknown(tld);
		const read = mine.filter((z) => z.lastRead !== null);
		return read.length === 0 ? own : { ...own,
		    firstRead: least(read.map((z) => z.firstRead!)),
		    lastRead: most(read.map((z) => z.lastRead!)),
		    delegations: sum(read.map((z) => z.delegations!)),
		    signed: sum(read.map((z) => z.signed ?? 0)) };
	}).sort((a, b) => a.tld < b.tld ? -1 : 1);
}

// The same for what was seen. A pair that is now in some of the zones has only
// those delegations; one that is in none has the last ones there were.
export function rollUpSeen(seen: Sighting[]): Sighting[] {
	return grouped(seen, (s) => `${tldOf(s.tld)} ${key(s)}`).map((mine) => {
		const last = most(mine.map((s) => s.last));
		const current = mine.filter((s) => s.current);
		return { ...mine[0]!, tld: tldOf(mine[0]!.tld),
		    first: least(mine.map((s) => s.first)), last,
		    current: current.length > 0,
		    delegations: sum((current.length > 0 ? current :
			mine.filter((s) => s.last === last))
			.map((s) => s.delegations)) };
	});
}

// Of rows for zones, those of a TLD with the zones below it, or of the one zone
// that is asked for: a condition with one parameter.
const zonesOf = (column: string): string => `(${column} = ?1 OR
    (?1 NOT LIKE '%.%' AND substr(${column}, -length(?1) - 1) = '.' || ?1))`;

// What there is about all the TLDs, or about one, or about a zone below one.
// Null if IANA's registries
// have never been fetched, without which nothing can be said.
export async function load(db: D1Database, now: number, tld?: string,
    statements = STATEMENTS, below = KNOWN_BELOW, examples = EXAMPLES):
    Promise<Data | null> {
	const [only, args] = tld === undefined ? ["", []] :
	    [`WHERE ${zonesOf("z.tld")}`, [tld]];
	const [registries, days, tlds, sightings, looks, spans] = await db.batch<any>([
		// SQLite takes parsed from the row that has the maximum.
		db.prepare(`SELECT name, parsed, max(last_seen) FROM registries
		    WHERE name IN ('algorithms', 'digests') GROUP BY name`),
		db.prepare("SELECT max(day) AS asked, " +
		    "asked_at AS askedAt, (SELECT count(*) FROM root_tlds " +
		    "WHERE last = (SELECT max(last) FROM root_tlds)) AS there " +
		    "FROM days"),
		db.prepare(`
			SELECT z.tld, min(o.first) AS firstOffered,
			    max(o.last) AS lastOffered,
			    coalesce(t.source, 'czds') AS source,
			    t.first_read AS firstRead, t.last_read AS lastRead,
			    t.delegations, t.signed,
			    t.last_tried AS lastTried, t.why,
			    (SELECT avg(max(r.started + 1000 *
				    coalesce(r.seconds, 0) - d.asked_at, 0))
				FROM readings AS r JOIN days AS d
				    ON d.day = r.day
				WHERE r.tld = z.tld AND r.day > (SELECT
				    date(max(day), '-7 days') FROM days))
				AS after
			FROM (SELECT tld FROM offers UNION SELECT tld FROM tlds
			    UNION SELECT tld FROM root_tlds WHERE last =
				(SELECT max(last) FROM root_tlds)) AS z
			LEFT JOIN offers AS o ON o.tld = z.tld
			LEFT JOIN tlds AS t ON t.tld = z.tld
			${only} GROUP BY z.tld ORDER BY z.tld`).bind(...args),
		db.prepare(`
			SELECT tld, algorithm, digest_type AS digestType, first,
			    last, delegations
			FROM sightings AS z ${only}
			ORDER BY tld, algorithm, digest_type`).bind(...args),
		...watchedQueries(db),
	]);
	const parsed = Object.fromEntries(registries!.results.map(
	    (r) => [r.name, r.parsed]));
	if (!parsed.algorithms || !parsed.digests)
		return null;
	const zones: Tld[] = tlds!.results;
	const lastRead = new Map(zones.map((z) => [z.tld, z.lastRead]));
	const seen: Sighting[] = sightings!.results.map(
	    (s: Omit<Sighting, "current">) => ({ ...s,
		current: s.last === lastRead.get(s.tld) }));
	const asked: string | null = days!.results[0]?.asked ?? null;
	const root = tld === undefined ? zones.find((t) => t.tld === ROOT) :
	    undefined;
	const counted = <T extends { tld: string }>(list: T[]): T[] =>
	    list.filter((x) => tld !== undefined || x.tld !== ROOT);
	const byZone = counted(seen);
	const one = tld !== undefined && tldOf(tld) !== tld;
	const known = below.filter((z) => !lastRead.has(z) && (z === tld ||
	    (tldOf(z) === tld && zones.length > 0))).map(unknown);
	const watched = watchedFrom(examples, looks!.results, spans!.results, below)
	    .filter((w) => tld === undefined || (!isReverse(w.domain) &&
		(w.zone === tld || tldOf(w.zone!) === tld)));
	const seenInWatched = seenIn(inTlds(watched), byZone);
	const total = one ? byZone : rollUpSeen(byZone);
	const all = [...counted(zones), ...known].sort((a, b) =>
	    Number(b.tld === tld) - Number(a.tld === tld) ||
	    (b.delegations ?? -1) - (a.delegations ?? -1) ||
	    (a.tld < b.tld ? -1 : 1));
	return {
		registries: new Registries(JSON.parse(parsed.algorithms),
		    JSON.parse(parsed.digests)),
		asked,
		there: days!.results[0]?.there || null,
		fresh: freshIn(zones, asked, days!.results[0]?.askedAt ?? 0,
		    now),
		tlds: one ? all : rollUp(all),
		sightings: [...total, ...(one ? seenInWatched :
		    rollUpSeen(seenInWatched)).filter((s) => !total.some((t) =>
			t.tld === s.tld && key(t) === key(s)))],
		zones: all, byZone, watched, seenInWatched,
		seenInReverse: seenIn(watched.filter((w) =>
		    isReverse(w.domain)), []),
		root: root === undefined ? null : { zone: root,
		    sightings: seen.filter((s) => s.tld === ROOT) },
		statements: statements.filter((s) => tld === undefined ||
		    s.tlds.includes(tld)),
	};
}

const watchedQueries = (db: D1Database): D1PreparedStatement[] => [
    db.prepare(`SELECT name, first_looked AS firstLooked,
	last_looked AS lastLooked, last_tried AS lastTried, why, zone,
	run_by AS runBy FROM watched`),
    db.prepare(`SELECT name, algorithm, digest_type AS digestType, first, last,
	proved_at AS provedAt, server, verdict FROM watched_pairs
	ORDER BY first, algorithm, digest_type`)];

// Only the domains in the list. One taken out of it is not shown again, though
// what we learnt of it is kept.
function watchedFrom(examples: Example[],
    looks: (Omit<Watched, keyof Example | "spans" | "credit"> & { name: string })[],
    spans: (Span & { name: string })[], below = KNOWN_BELOW): Watched[] {
	return examples.map(({ owner, ...e }) => {
		const { name: _, ...look } = looks.find((l) => l.name === e.domain) ??
		    { name: "", firstLooked: null, lastLooked: null,
		    lastTried: null, why: null, zone: null, runBy: null };
		return { ...e, ...look, zone: isReverse(e.domain) ? look.zone :
			zoneFor(e.domain, below),
		    credit: owner?.credit ? owner.name : null,
		    spans: spans.filter((s) =>
		    s.name === e.domain).map(({ name: _, ...s }) => s) };
	});
}

export async function loadWatched(db: D1Database, examples = EXAMPLES):
    Promise<Watched[]> {
	const [looks, spans] = await db.batch<any>(watchedQueries(db));
	return watchedFrom(examples, looks!.results, spans!.results);
}

// Those that say something of a TLD.
export const inTlds = (watched: Watched[]): Watched[] =>
    watched.filter((w) => !isReverse(w.domain));

// What the domains that we watch show of their zones that the zones themselves
// did not, as one sighting for each zone and pair.
function seenIn(watched: Watched[], byZone: Sighting[]): Sighting[] {
	const inZone = new Set(byZone.map((s) => `${s.tld} ${key(s)}`));
	const each = watched.flatMap((w) => grouped(w.spans, key).map(
	    (mine): Sighting => ({ tld: w.zone!, algorithm: mine[0]!.algorithm,
		digestType: mine[0]!.digestType,
		first: least(mine.map((s) => s.first)),
		last: most(mine.map((s) => s.last)), delegations: 1,
		current: mine.some((s) => s.last === w.lastLooked),
		watched: true })));
	return grouped(each, (s) => `${s.tld} ${key(s)}`)
	    .filter((mine) => !inZone.has(`${mine[0]!.tld} ${key(mine[0]!)}`))
	    .map((mine) => {
		const now = mine.filter((s) => s.current);
		return { ...mine[0]!, first: least(mine.map((s) => s.first)),
		    last: most(mine.map((s) => s.last)), current: now.length > 0,
		    delegations: (now.length > 0 ? now : mine).length };
	    });
}

// The proofs of a TLD, with the zones below it, or of one of those.
export async function proofsOf(db: D1Database, tld: string):
    Promise<ProofRow[]> {
	return (await db.prepare(`
		SELECT tld, algorithm, digest_type AS digestType,
		    first_at AS firstAt, first_verdict AS firstVerdict,
		    last_at AS lastAt, last_server AS lastServer,
		    last_verdict AS lastVerdict
		FROM proofs WHERE ${zonesOf("tld")}
		ORDER BY tld, algorithm, digest_type`)
	    .bind(tld).all<ProofRow>()).results;
}

// The proofs of one pair, by zone.
export async function proofsOfPair(db: D1Database, p: Pair):
    Promise<Map<string, ProofRow>> {
	const rows = (await db.prepare(`
		SELECT tld, algorithm, digest_type AS digestType,
		    first_at AS firstAt, first_verdict AS firstVerdict,
		    last_at AS lastAt, last_server AS lastServer,
		    last_verdict AS lastVerdict
		FROM proofs WHERE algorithm = ? AND digest_type = ?`)
	    .bind(p.algorithm, p.digestType)
	    .all<ProofRow>()).results;
	return new Map(rows.map((row) => [row.tld, row]));
}

export const key = (p: Pair): string => `${p.algorithm}-${p.digestType}`;
