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
}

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
	tlds: Tld[];
	sightings: Sighting[];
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

// What there is about all the TLDs, or about one. Null if IANA's registries
// have never been fetched, without which nothing can be said.
export async function load(db: D1Database, now: number, tld?: string,
    statements = STATEMENTS): Promise<Data | null> {
	const [only, args] = tld === undefined ? ["", []] :
	    ["WHERE z.tld = ?", [tld]];
	const [registries, days, tlds, sightings] = await db.batch<any>([
		// SQLite takes parsed from the row that has the maximum.
		db.prepare(`SELECT name, parsed, max(last_seen) FROM registries
		    GROUP BY name`),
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
	]);
	const parsed = Object.fromEntries(registries!.results.map(
	    (r) => [r.name, r.parsed]));
	if (!parsed.algorithms || !parsed.digests)
		return null;
	const zones: Tld[] = tlds!.results;
	const seen: Sighting[] = sightings!.results;
	const asked: string | null = days!.results[0]?.asked ?? null;
	const root = tld === undefined ? zones.find((t) => t.tld === ROOT) :
	    undefined;
	const counted = <T extends { tld: string }>(list: T[]): T[] =>
	    root === undefined ? list : list.filter((x) => x.tld !== ROOT);
	return {
		registries: new Registries(JSON.parse(parsed.algorithms),
		    JSON.parse(parsed.digests)),
		asked,
		there: days!.results[0]?.there || null,
		fresh: freshIn(zones, asked, days!.results[0]?.askedAt ?? 0,
		    now),
		tlds: counted(zones), sightings: counted(seen),
		root: root === undefined ? null : { zone: root,
		    sightings: seen.filter((s) => s.tld === ROOT) },
		statements: statements.filter((s) => tld === undefined ||
		    s.tlds.includes(tld)),
	};
}

export async function proofsOf(db: D1Database, tld: string):
    Promise<ProofRow[]> {
	return (await db.prepare(`
		SELECT algorithm, digest_type AS digestType,
		    first_at AS firstAt, first_verdict AS firstVerdict,
		    last_at AS lastAt, last_server AS lastServer,
		    last_verdict AS lastVerdict
		FROM proofs WHERE tld = ? ORDER BY algorithm, digest_type`)
	    .bind(tld).all<ProofRow>()).results;
}

// The proofs of one pair, by TLD.
export async function proofsOfPair(db: D1Database, p: Pair):
    Promise<Map<string, ProofRow>> {
	const rows = (await db.prepare(`
		SELECT tld, algorithm, digest_type AS digestType,
		    first_at AS firstAt, first_verdict AS firstVerdict,
		    last_at AS lastAt, last_server AS lastServer,
		    last_verdict AS lastVerdict
		FROM proofs WHERE algorithm = ? AND digest_type = ?`)
	    .bind(p.algorithm, p.digestType)
	    .all<ProofRow & { tld: string }>()).results;
	return new Map(rows.map(({ tld, ...row }) => [tld, row]));
}

export const key = (p: Pair): string => `${p.algorithm}-${p.digestType}`;
