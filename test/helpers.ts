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
 * A made-up CZDS, IANA and Container, for the tests, and D1 and R2 in
 * memory.
 */

import { readdirSync, readFileSync } from "node:fs";
import { AUTHENTICATE, LINKS } from "../src/czds.ts";
import { REGISTRIES, TLD_LIST, type Which } from "../src/iana.ts";
import type { Offers } from "../src/offers.ts";
import type { Report } from "../src/report.ts";
import type { Transfer } from "../src/transfers.ts";
import { hour, minute, type State, type World } from "../src/run.ts";

export const TOKEN = "eyJ.made-up_token";
export const USERNAME = "someone@example.org";
export const PASSWORD = "correct horse";

export function link(zone: string): string {
	return `https://czds-download-api.icann.org/czds/downloads/${zone}.zone`;
}

// What container/results prints for a zone read whole.
export function report(zone: string, changes: Record<string, string> = {}):
    string {
	const lines = { curl: "0", gzip: "0", awk: "0", http: "200",
	    fetched: "123", seconds: "1.5",
	    started: "1766733420", modified: "Fri, 25 Dec 2026 00:10:00 GMT", lines: "17",
	    bytes: "878", odd_lines: "0", odd_ds: "0", descents: "0",
	    first_soa: "1", last_soa: "1", serial: "2026122500",
	    delegations: "4", signed: "3", ...changes };
	return [`zone\t${zone}`,
	    ...Object.entries(lines).map(([k, v]) => `${k}\t${v}`),
	    "pair\t13\t2\t2", "pair\t8\t2\t1", `end\t${zone}`, ""].join("\n");
}

export const DONE = "cpu\t0m1.500000s 0m0.250000s\ndone\n";

// The smallest registry that src/iana.ts accepts.
export function iana(which: Which): string {
	const tag = which === "algorithms" ? "number" : "value";
	return `<registry><updated>2026-12-03</updated>` +
	    `<registry id="${REGISTRIES[which].table}"><record>` +
	    `<${tag}>0-255</${tag}><description>Unassigned</description>` +
	    `</record></registry></registry>`;
}

// A list of TLDs like IANA's: these, and enough others to be believed.
export const manyTlds = (...tlds: string[]): string[] => [...tlds,
    ...Array.from({ length: 1000 }, (_, i) => `t${i}`)];
export const tldList = (tlds: string[]): string =>
    "# Version 2026122500, Last Updated Fri Dec 25 07:07:01 2026 UTC\n" +
    tlds.map((t) => `${t.toUpperCase()}\n`).join("");

export class Fake {
	time = Date.parse("2026-12-26T07:17:00Z");
	offered = ["com", "museum", "org"];
	username: string | undefined = USERNAME;
	password: string | undefined = PASSWORD;
	secrets: Record<string, string> = {};
	transfers: Transfer[] = [];
	// The status CZDS answers each of its addresses with.
	status: Record<string, number> = {};
	state: State | undefined;
	// When the alarm goes off, if it is set.
	alarm: number | null = null;
	// The environment of each Container started, and what it says.
	started: Record<string, string>[] = [];
	running = false;
	stops = 0;
	// Whether stopping it fails, and leaves it running.
	stuck = false;
	results: string | null = "";
	// What the store was given.
	offers: { day: string; at: number; offers: Offers }[] = [];
	readings: { day: string; report: Report }[] = [];
	finished: string[] = [];
	registries: Which[] = [];
	lists: { day: string; tlds: string[] }[] = [];
	// Whether the store is out of order.
	broken = false;
	// Requests to CZDS, and how many to IANA.
	asked: { url: string; init: RequestInit }[] = [];
	ianaAsked = 0;
	logs: { message: string; [key: string]: unknown }[] = [];

	world(): World {
		return {
			username: this.username,
			password: this.password,
			secret: (name) => this.secrets[name],
			transfers: this.transfers,
			fetch: (url, init) => this.answer(url, init),
			now: () => this.time,
			load: async () => this.state,
			save: async (state) => {
				this.state = structuredClone(state);
			},
			store: {
				offered: async (day, at, offers) => {
					this.works();
					this.offers.push({ day, at, offers });
				},
				readings: async (day, reports) => {
					this.works();
					for (const report of reports)
						this.readings.push({ day, report });
				},
				finish: async (day) => {
					this.works();
					this.finished.push(day);
				},
				everyTld: async (day, tlds) => {
					this.works();
					this.lists.push({ day, tlds });
				},
				proven: async () => new Map(),
				proofs: async () => {},
				registry: async (which) => {
					this.works();
					this.registries.push(which);
				},
			},
			// No report here has a name to look up; test/proof.test.ts
			// has those.
			dns: undefined as unknown as World["dns"],
			wake: async (after) => {
				this.alarm = this.time + after;
			},
			log: (message, details) => {
				this.logs.push({ message, ...details });
			},
			container: {
				running: () => this.running,
				start: async (env) => {
					this.started.push(env);
					this.running = true;
				},
				results: async (after) => {
					if (this.results === null)
						throw new Error("busy");
					return this.results.split("\n").slice(after)
					    .join("\n");
				},
				stop: async () => {
					this.stops++;
					if (this.stuck)
						throw new Error(
						    "Network connection lost.");
					this.running = false;
				},
			},
		};
	}

	works(): void {
		if (this.broken)
			throw new Error("the store is broken");
	}

	async answer(url: string, init: RequestInit): Promise<Response> {
		const which = (Object.keys(REGISTRIES) as Which[]).find(
		    (w) => REGISTRIES[w].url === url);
		if (which === undefined && url !== TLD_LIST)
			this.asked.push({ url, init });
		else if (which !== undefined)
			this.ianaAsked++;
		const status = this.status[url] ?? 200;
		if (status !== 200)
			return new Response(null, { status });
		if (which !== undefined)
			return new Response(iana(which));
		if (url === TLD_LIST)
			return new Response(tldList(manyTlds("com", "nl")));
		if (url === AUTHENTICATE)
			return Response.json({ accessToken: TOKEN,
			    message: "Authentication Successful" });
		if (url === LINKS)
			return Response.json(this.offered.map(link));
		return new Response("", { status: 404 });
	}

	async hour(): Promise<void> {
		await hour(this.world());
	}

	// Some minutes go by, and the alarm goes off if it is time.
	async minute(minutes = 1): Promise<void> {
		this.time += minutes * 60_000;
		if (this.alarm !== null && this.alarm <= this.time) {
			this.alarm = null;
			await minute(this.world());
		}
	}

	later(hours: number): void {
		this.time += hours * 3_600_000;
	}

	said(message: string): { message: string; [key: string]: unknown }[] {
		return this.logs.filter((l) => l.message === message);
	}
}

// D1, as far as the code uses it, on SQLite with the schema of
// migrations/.
export async function database(): Promise<{ db: any; d1: D1Database }> {
	const { DatabaseSync } = await import("node:sqlite");
	const db = new DatabaseSync(":memory:");
	for (const f of readdirSync("migrations").sort())
		db.exec(readFileSync(`migrations/${f}`, "utf8"));
	const statement = (sql: string, args: any[]): any => ({
		bind: (...a: any[]) => statement(sql, a),
		all: async () => ({ results: db.prepare(sql).all(...args) }),
		first: async () => db.prepare(sql).get(...args) ?? null,
		run: async () => db.prepare(sql).run(...args),
		// D1 answers a batch with the rows of each statement.
		any: async () => ({ results: db.prepare(sql).all(...args) }),
	});
	return { db, d1: {
		prepare: (sql: string) => statement(sql, []),
		batch: async (list: any[]) => {
			const done = [];
			for (const s of list)
				done.push(await s.any());
			return done;
		},
	} as unknown as D1Database };
}

export class MemoryBucket {
	objects = new Map<string, string>();

	async put(key: string, body: string): Promise<void> {
		this.objects.set(key, body);
	}

	async get(key: string): Promise<{ text(): Promise<string> } | null> {
		const body = this.objects.get(key);
		return body === undefined ? null : { text: async () => body };
	}
}
