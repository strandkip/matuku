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
 * Where things are kept: D1 has what the pages are made from, and R2 the
 * same totals, a file for each day, from which D1 could be made again,
 * and IANA's registries as received.
 */

import { ADDRESSES, type Block, type Blocks, type Family,
    type Registry, type Which } from "./iana.ts";
import type { Offers } from "./offers.ts";
import type { Look, Proof, Received, Wanted } from "./proof.ts";
import { unread, type Report } from "./report.ts";
import { ROOT } from "./transfers.ts";

export interface Store {
	// A check-in got this list of zones.
	offered(day: string, at: number, offers: Offers): Promise<void>;
	// Zones that were tried. Doing it twice does no harm.
	readings(day: string, reports: Report[]): Promise<void>;
	// Write the day's file.
	finish(day: string): Promise<void>;
	registry(which: Which | Family, xml: string,
	    parsed: Registry | Blocks, at: number): Promise<void>;
	// The addresses that each RIR has, or none if we never got IANA's lists.
	blocks(): Promise<Block[]>;
	// Every TLD in the root zone on a day.
	everyTld(day: string, tlds: string[]): Promise<void>;
	// The names that last proved each pair in these TLDs, by TLD and then
	// by "algorithm/digest type".
	proven(tlds: string[]): Promise<Map<string, Map<string, string>>>;
	proofs(proofs: Proof[]): Promise<void>;
	// The pairs seen on a day whose last proof is from before it, by zone,
	// each with the name that proved it, or none if it never had a proof.
	overdue(day: string): Promise<Wanted[]>;
	// What came of looking up a domain that we watch, or why nothing did.
	looked(day: string, name: string, look: Look | string): Promise<void>;
}

// What every proof carries, since it names a domain (decision 0003).
export const NOTICE = "This names a domain found in a zone that we read. " +
    "It is published only as evidence of what a TLD's registry accepts. " +
    "You may not use it for marketing, to send mail, to make calls or for " +
    "any other kind of solicitation.";

// The same, for a domain that we watch.
export const WATCH_NOTICE = "This names a domain that we watch. " +
    "It is published only as evidence of what a TLD's registry accepts. " +
    "You may not use it for marketing, to send mail, to make calls or for " +
    "any other kind of solicitation.";

// Where in R2 the proofs of a pair are. No TLD is called _root.
export const proofObject = (tld: string, pair: string): string =>
    `proofs/${tld === ROOT ? "_root" : tld}/${pair}`;

// And those of a domain that we watch.
export const watchedObject = (name: string, pair: string): string =>
    `watched/${name}/${pair}`;

const JSON_TYPE = { httpMetadata: { contentType: "application/json" } };

const answersJson = (answers: Received[]) => answers.map((a) => ({
    question: a.question, server: a.server, at: new Date(a.at).toISOString(),
    response: base64(a.response) }));

export class CloudStore implements Store {
	db: D1Database;
	bucket: R2Bucket;

	constructor(db: D1Database, bucket: R2Bucket) {
		this.db = db;
		this.bucket = bucket;
	}

	// Rows go in as one JSON parameter: a row at a time would be a
	// thousand statements.
	async offered(day: string, at: number, offers: Offers): Promise<void> {
		const spans = Object.entries(offers.zones).flatMap(
		    ([tld, list]) => list.slice(-1)
			.filter((s) => s.last === day)
			.map((s) => ({ tld, ...s })));
		await this.db.batch([
			this.db.prepare(`
				INSERT INTO offers (tld, first, last)
				SELECT value ->> 'tld', value ->> 'from',
				    value ->> 'last'
				FROM json_each(?) WHERE true
				ON CONFLICT DO UPDATE SET last = excluded.last`)
			    .bind(JSON.stringify(spans)),
			this.db.prepare(`
				INSERT INTO days (day, asked_at, offered)
				VALUES (?, ?, ?)
				ON CONFLICT DO UPDATE SET
				    asked_at = excluded.asked_at,
				    offered = excluded.offered`)
			    .bind(day, at, spans.length),
		]);
	}

	async readings(day: string, reports: Report[]): Promise<void> {
		if (reports.length === 0)
			return;
		const rows = JSON.stringify(reports.map((r) => ({
			tld: r.zone, why: unread(r), source: r.source,
			started: r.started,
			seconds: (r.finished - r.started) / 1000,
			serial: r.counts?.serial, lines: r.counts?.records,
			odd_lines: r.counts?.unreadable,
			delegations: r.counts?.delegations,
			signed: r.counts?.signed })));
		const pairs = JSON.stringify(reports
		    .filter((r) => unread(r) === null)
		    .flatMap((r) => r.counts!.pairs.map((p) => ({ tld: r.zone, ...p }))));
		await this.db.batch([
			this.db.prepare(`
				INSERT OR REPLACE INTO readings (tld, day,
				    started, why, serial, lines, seconds,
				    odd_lines, delegations, signed, source)
				SELECT value ->> 'tld', ?, value ->> 'started',
				    value ->> 'why', value ->> 'serial',
				    value ->> 'lines', value ->> 'seconds',
				    value ->> 'odd_lines',
				    value ->> 'delegations',
				    value ->> 'signed', value ->> 'source'
				FROM json_each(?)`).bind(day, rows),
			this.db.prepare(`
				INSERT INTO tlds (tld, first_read, last_read,
				    delegations, signed, last_tried, why,
				    source)
				SELECT value ->> 'tld',
				    iif(value ->> 'why' IS NULL, ?1, NULL),
				    iif(value ->> 'why' IS NULL, ?1, NULL),
				    iif(value ->> 'why' IS NULL,
					value ->> 'delegations', NULL),
				    iif(value ->> 'why' IS NULL,
					value ->> 'signed', NULL),
				    ?1, value ->> 'why', value ->> 'source'
				FROM json_each(?2) WHERE true
				ON CONFLICT DO UPDATE SET
				    first_read = coalesce(first_read,
					excluded.first_read),
				    last_read = coalesce(excluded.last_read,
					last_read),
				    delegations = coalesce(excluded.delegations,
					delegations),
				    signed = coalesce(excluded.signed, signed),
				    last_tried = excluded.last_tried,
				    why = excluded.why,
				    source = excluded.source`).bind(day, rows),
			// So that what is stored is the last report, whole.
			this.db.prepare(`
				DELETE FROM totals WHERE day = ? AND tld IN
				    (SELECT value ->> 'tld' FROM json_each(?))`)
			    .bind(day, rows),
			this.db.prepare(`
				INSERT OR REPLACE INTO totals (tld, day,
				    algorithm, digest_type, delegations)
				SELECT value ->> 'tld', ?, value ->> 'algorithm',
				    value ->> 'digestType',
				    value ->> 'delegations'
				FROM json_each(?)`).bind(day, pairs),
			this.db.prepare(`
				INSERT INTO sightings (tld, algorithm,
				    digest_type, first, last, delegations)
				SELECT value ->> 'tld', value ->> 'algorithm',
				    value ->> 'digestType', ?1, ?1,
				    value ->> 'delegations'
				FROM json_each(?2) WHERE true
				ON CONFLICT DO UPDATE SET last = excluded.last,
				    delegations = excluded.delegations`)
			    .bind(day, pairs),
		]);
	}

	async finish(day: string): Promise<void> {
		const all = async (sql: string) =>
		    (await this.db.prepare(sql).bind(day)
			.all<Record<string, unknown>>()).results;
		const offered = await all(`SELECT tld FROM offers
		    WHERE ? BETWEEN first AND last ORDER BY tld`);
		const readings = await all(`SELECT * FROM readings
		    WHERE day = ? ORDER BY tld`);
		const totals = await all(`SELECT tld, algorithm, digest_type,
		    delegations FROM totals WHERE day = ?
		    ORDER BY tld, algorithm, digest_type`);
		const looks = await all(`SELECT name, why FROM watched
		    WHERE last_tried = ? ORDER BY name`);
		const watched = await all(`SELECT name, algorithm, digest_type
		    FROM watched_pairs WHERE ? BETWEEN first AND last
		    ORDER BY name, algorithm, digest_type`);
		await this.bucket.put(
		    `totals/${day.slice(0, 4)}/${day}.json`,
		    JSON.stringify({ day, offered: offered.map((o) => o.tld),
			readings: readings.map(({ day: _, ...r }) => r),
			totals, looks, watched }),
		    JSON_TYPE);
	}

	async blocks(): Promise<Block[]> {
		const { results } = await this.db.prepare(`
			SELECT name, parsed, max(last_seen) FROM registries
			WHERE name IN (SELECT value FROM json_each(?))
			GROUP BY name`).bind(JSON.stringify(Object.keys(ADDRESSES)))
		    .all<{ parsed: string }>();
		return results.flatMap((r) => JSON.parse(r.parsed).blocks);
	}

	async registry(which: Which | Family, xml: string,
	    parsed: Registry | Blocks, at: number): Promise<void> {
		const hash = [...new Uint8Array(await crypto.subtle.digest(
		    "SHA-256", new TextEncoder().encode(xml)))]
		    .map((b) => b.toString(16).padStart(2, "0")).join("");
		const object = `iana/${which}/${parsed.updated}-${hash}.xml`;
		await this.bucket.put(object, xml,
		    { httpMetadata: { contentType: "application/xml" } });
		await this.db.prepare(`
			INSERT INTO registries (name, sha256, updated,
			    first_seen, last_seen, object, parsed)
			VALUES (?, ?, ?, ?4, ?4, ?, ?)
			ON CONFLICT DO UPDATE SET last_seen = excluded.last_seen,
			    parsed = excluded.parsed`)
		    .bind(which, hash, parsed.updated, at, object,
			JSON.stringify(parsed)).run();
	}

	async everyTld(day: string, tlds: string[]): Promise<void> {
		await this.db.prepare(`
			INSERT INTO root_tlds (tld, first, last)
			SELECT value, ?1, ?1 FROM json_each(?2) WHERE true
			ON CONFLICT DO UPDATE SET last = excluded.last`)
		    .bind(day, JSON.stringify(tlds)).run();
	}

	async proven(tlds: string[]):
	    Promise<Map<string, Map<string, string>>> {
		const { results } = await this.db.prepare(`
			SELECT tld, algorithm, digest_type, last_name FROM proofs
			WHERE tld IN (SELECT value FROM json_each(?))`)
		    .bind(JSON.stringify(tlds)).all<{ tld: string;
			algorithm: number; digest_type: number;
			last_name: string }>();
		const found = new Map<string, Map<string, string>>();
		for (const r of results) {
			if (!found.has(r.tld))
				found.set(r.tld, new Map());
			found.get(r.tld)!.set(`${r.algorithm}/${r.digest_type}`,
			    r.last_name);
		}
		return found;
	}

	async overdue(day: string): Promise<Wanted[]> {
		const { results } = await this.db.prepare(`
			SELECT tld, algorithm, digest_type, p.last_name
			FROM sightings AS s LEFT JOIN proofs AS p
			    USING (tld, algorithm, digest_type)
			WHERE s.last = ? AND coalesce(p.last_at, 0) < ?
			ORDER BY tld, algorithm, digest_type`)
		    .bind(day, Date.parse(`${day}T00:00:00Z`)).all<{
			tld: string; algorithm: number; digest_type: number;
			last_name: string | null }>();
		const zones = new Map<string, Wanted>();
		for (const r of results) {
			if (!zones.has(r.tld))
				zones.set(r.tld, { zone: r.tld, candidates: [] });
			zones.get(r.tld)!.candidates.push({
			    algorithm: r.algorithm, digestType: r.digest_type,
			    names: r.last_name === null ? [] : [r.last_name] });
		}
		return [...zones.values()];
	}

	async looked(day: string, name: string, look: Look | string):
	    Promise<void> {
		if (typeof look === "string") {
			await this.db.prepare(`
				INSERT INTO watched (name, last_tried, why)
				VALUES (?, ?, ?)
				ON CONFLICT DO UPDATE SET
				    last_tried = excluded.last_tried,
				    why = excluded.why`)
			    .bind(name, day, look).run();
			return;
		}
		const at = look.answers[0]!;
		for (const { algorithm, digestType } of look.pairs) {
			const pair = `${algorithm}-${digestType}`;
			const object = watchedObject(name, pair);
			const body = JSON.stringify({ notice: WATCH_NOTICE,
			    zone: look.zone, ...(look.runBy === undefined ? {} :
				{ runBy: look.runBy }), algorithm, digestType, name,
			    verdict: look.verdict,
			    answers: answersJson(look.answers) });
			// The first proof is there for good.
			if (await this.bucket.head(`${object}/first.json`) === null)
				await this.bucket.put(`${object}/first.json`,
				    body, JSON_TYPE);
			await this.bucket.put(`${object}/latest.json`, body,
			    JSON_TYPE);
		}
		// A pair that was there the last time we looked goes on, and any
		// other begins today. Days on which we learnt nothing are no gap.
		await this.db.batch([
			this.db.prepare(`
				INSERT INTO watched_pairs (name, algorithm,
				    digest_type, first, last, proved_at, server,
				    verdict)
				SELECT ?1, value ->> 'algorithm',
				    value ->> 'digestType', coalesce((SELECT max(p.first)
					FROM watched_pairs AS p
					JOIN watched AS w USING (name)
					WHERE p.name = ?1 AND
					    p.algorithm = value ->> 'algorithm' AND
					    p.digest_type = value ->> 'digestType' AND
					    p.last = w.last_looked), ?2),
				    ?2, ?4, ?5, ?6
				FROM json_each(?3) WHERE true
				ON CONFLICT DO UPDATE SET last = excluded.last,
				    proved_at = excluded.proved_at,
				    server = excluded.server,
				    verdict = excluded.verdict`)
			    .bind(name, day, JSON.stringify(look.pairs), at.at,
				at.server, look.verdict),
			this.db.prepare(`
				INSERT INTO watched (name, first_looked,
				    last_looked, last_tried, zone, run_by)
				VALUES (?1, ?2, ?2, ?2, ?3, ?4)
				ON CONFLICT DO UPDATE SET
				    first_looked = coalesce(first_looked,
					excluded.first_looked),
				    last_looked = excluded.last_looked,
				    last_tried = excluded.last_tried,
				    zone = excluded.zone,
				    run_by = excluded.run_by,
				    why = NULL`).bind(name, day,
			    look.runBy === undefined ? null : look.zone,
			    look.runBy ?? null),
		]);
	}

	async proofs(proofs: Proof[]): Promise<void> {
		if (proofs.length === 0)
			return;
		const before = (await this.proven([proofs[0]!.tld]))
		    .get(proofs[0]!.tld);
		for (const p of proofs) {
			const pair = `${p.algorithm}/${p.digestType}`;
			const body = JSON.stringify({ notice: NOTICE, tld: p.tld,
			    algorithm: p.algorithm, digestType: p.digestType,
			    name: p.name, verdict: p.verdict,
			    answers: answersJson(p.answers) });
			const at = proofObject(p.tld, pair.replace("/", "-"));
			if (!before?.has(pair))
				await this.bucket.put(`${at}/first.json`, body,
				    JSON_TYPE);
			await this.bucket.put(`${at}/latest.json`, body,
			    JSON_TYPE);
		}
		await this.db.prepare(`
			INSERT INTO proofs (tld, algorithm, digest_type,
			    first_at, first_name, first_server, first_verdict,
			    last_at, last_name, last_server, last_verdict)
			SELECT value ->> 'tld', value ->> 'algorithm',
			    value ->> 'digestType', value ->> 'at',
			    value ->> 'name', value ->> 'server',
			    value ->> 'verdict', value ->> 'at',
			    value ->> 'name', value ->> 'server',
			    value ->> 'verdict'
			FROM json_each(?) WHERE true
			ON CONFLICT DO UPDATE SET last_at = excluded.last_at,
			    last_name = excluded.last_name,
			    last_server = excluded.last_server,
			    last_verdict = excluded.last_verdict`)
		    .bind(JSON.stringify(proofs.map((p) => ({ tld: p.tld,
			algorithm: p.algorithm, digestType: p.digestType,
			at: p.answers[0]!.at, name: p.name,
			server: p.answers[0]!.server, verdict: p.verdict }))))
		    .run();
	}
}

function base64(b: Uint8Array): string {
	return btoa(Array.from(b, (c) => String.fromCharCode(c)).join(""));
}
