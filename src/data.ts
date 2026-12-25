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

import { ROOT } from "./transfers.ts";
import type { Source } from "./report.ts";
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
	// Everything but the root zone, which is not a TLD, and so is counted
	// with none of them, unless it is the one asked for.
	tlds: Tld[];
	sightings: Sighting[];
	root: { zone: Tld; sightings: Sighting[] } | null;
}

// What there is about all the TLDs, or about one. Null if IANA's registries
// have never been fetched, without which nothing can be said.
export async function load(db: D1Database, tld?: string):
    Promise<Data | null> {
	const [only, args] = tld === undefined ? ["", []] :
	    ["WHERE z.tld = ?", [tld]];
	const [registries, days, tlds, sightings] = await db.batch<any>([
		// SQLite takes parsed from the row that has the maximum.
		db.prepare(`SELECT name, parsed, max(last_seen) FROM registries
		    GROUP BY name`),
		db.prepare("SELECT max(day) AS asked FROM days"),
		db.prepare(`
			SELECT z.tld, min(o.first) AS firstOffered,
			    max(o.last) AS lastOffered,
			    coalesce(t.source, 'czds') AS source,
			    t.first_read AS firstRead, t.last_read AS lastRead,
			    t.delegations, t.signed,
			    t.last_tried AS lastTried, t.why
			FROM (SELECT tld FROM offers UNION SELECT tld FROM tlds)
			    AS z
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
	const root = tld === undefined ? zones.find((t) => t.tld === ROOT) :
	    undefined;
	const counted = <T extends { tld: string }>(list: T[]): T[] =>
	    root === undefined ? list : list.filter((x) => x.tld !== ROOT);
	return {
		registries: new Registries(JSON.parse(parsed.algorithms),
		    JSON.parse(parsed.digests)),
		asked: days!.results[0]?.asked ?? null,
		tlds: counted(zones), sightings: counted(seen),
		root: root === undefined ? null : { zone: root,
		    sightings: seen.filter((s) => s.tld === ROOT) },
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

export const key = (p: Pair): string => `${p.algorithm}-${p.digestType}`;
