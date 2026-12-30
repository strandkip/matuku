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
import { ADDRESSES, REGISTRIES, TLD_LIST, type Family, type Which } from "../src/iana.ts";
import type { Offers } from "../src/offers.ts";
import { parseReport, type Report, type Source } from "../src/report.ts";
import type { Reporter } from "../src/reporters.ts";
import type { Example } from "../src/examples.ts";
import type { Look, Wanted } from "../src/proof.ts";
import type { Transfer } from "../src/transfers.ts";
import { hashOf } from "../src/reporters.ts";
import { hour, minute, receive, type State, type World } from "../src/run.ts";
import type { Answer } from "../src/receive.ts";

export const TOKEN = "eyJ.made-up_token";
export const USERNAME = "someone@example.org";
export const PASSWORD = "correct horse";

export function link(zone: string): string {
	return `https://czds-download-api.icann.org/czds/downloads/${zone}.zone`;
}

// What ds-report.py posts of a zone read whole, but for these changes. "pairs"
// is short for ds: "algorithm/digest type=delegations", separated by blanks.
export function posted(zone: string, { pairs = "8/2=1 13/2=2", ...changes }:
    Record<string, unknown> & { pairs?: string } = {}): string {
	const dot = zone === "." ? "." : `${zone}.`;
	return JSON.stringify({ version: 1, ok: true,
	    started: "2026-12-26T07:17:00Z", finished: "2026-12-26T07:17:02Z",
	    zone: dot, serial: 2026122500, records: 17, unreadable: 0, soas: 2,
	    last_type: "SOA", delegations: 4, signed: 3,
	    ds: pairs.split(" ").filter((p) => p !== "").map((p) => {
		const [algorithm, digest_type, delegations] =
		    p.split(/[/=]/).map(Number);
		return { algorithm, digest_type, delegations };
	    }), ...changes });
}

// And of one that could not be read.
export const failed = (zone: string, error = "the zone transfer failed"):
    string => JSON.stringify({ version: 1, ok: false,
    started: "2026-12-26T07:17:00Z", finished: "2026-12-26T07:17:02Z",
    zone: zone === "." ? "." : `${zone}.`, error });

// The same, as src/report.ts reads them.
export const report = (zone: string, changes = {}, source: Source = "czds"):
    Report => parseReport(posted(zone, changes), source);
export const unreadReport = (zone: string, error?: string,
    source: Source = "czds"): Report =>
    parseReport(failed(zone, error), source);

// The smallest registry that src/iana.ts accepts.
export function iana(which: Which): string {
	const tag = which === "algorithms" ? "number" : "value";
	return `<registry><updated>2026-12-03</updated>` +
	    `<registry id="${REGISTRIES[which].table}"><record>` +
	    `<${tag}>0-255</${tag}><description>Unassigned</description>` +
	    `</record></registry></registry>`;
}

// IANA's lists of addresses, with something for each RIR.
export function addresses(family: Family): string {
	const { who } = ADDRESSES[family];
	const has: [string, string][] = family === "ipv4" ?
	    [["001/8", "APNIC"], ["003/8", "Administered by ARIN"],
	    ["017/8", "Apple Computer Inc."], ["041/8", "AFRINIC"],
	    ["193/8", "RIPE NCC"], ["200/8", "LACNIC"]] :
	    [["2001::/23", "IANA"], ["2001:200::/23", "APNIC"],
	    ["2001:400::/23", "ARIN"], ["2001:600::/23", "RIPE NCC"],
	    ["2800::/12", "LACNIC"], ["2c00::/12", "AFRINIC"]];
	return `<registry><updated>2025-10-10</updated>${has.map(([p, w]) =>
	    `<record><prefix>${p}</prefix><${who}>${w}</${who}></record>`)
	    .join("")}</registry>`;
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
	reporters: Reporter[] = [];
	unproved: Report[] = [];
	// Until when that memory is kept.
	stays = 0;
	overdue: Wanted[] = [];
	examples: Example[] = [];
	looks: { day: string; name: string; look: Look | string }[] = [];
	dns: World["dns"] | undefined;
	running = false;
	stops = 0;
	// Whether stopping it fails, and leaves it running.
	stuck = false;
	// What the store was given.
	offers: { day: string; at: number; offers: Offers }[] = [];
	readings: { day: string; report: Report }[] = [];
	finished: string[] = [];
	registries: (Which | Family)[] = [];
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
			reporters: this.reporters,
			unproved: this.unproved,
			stay: (time) => {
				this.stays = this.time + time;
			},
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
				looked: async (day, name, look) => {
					this.works();
					this.looks.push({ day, name, look });
				},
				overdue: async () => {
					this.works();
					return this.overdue;
				},
				blocks: async () => [],
				registry: async (which) => {
					this.works();
					this.registries.push(which);
				},
			},
			// No report here has a name to look up; test/proof.test.ts
			// has those.
			dns: this.dns as World["dns"],
			examples: this.examples,
			wake: async (after) => {
				this.alarm = this.time + after;
			},
			log: (message, details) => {
				this.logs.push({ message, ...details });
			},
			error: (message, details) => {
				this.logs.push({ message, error: true, ...details });
			},
			container: {
				running: () => this.running,
				start: async (env) => {
					this.started.push(env);
					this.running = true;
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
		const family = (Object.keys(ADDRESSES) as Family[]).find(
		    (f) => ADDRESSES[f].url === url);
		if (which === undefined && family === undefined && url !== TLD_LIST)
			this.asked.push({ url, init });
		else if (which !== undefined)
			this.ianaAsked++;
		const status = this.status[url] ?? 200;
		if (status !== 200)
			return new Response(null, { status });
		if (which !== undefined)
			return new Response(iana(which));
		if (family !== undefined)
			return new Response(addresses(family));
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

	// The Container posts these, with the token of the last run.
	async posts(...bodies: string[]): Promise<number[]> {
		const token = this.started.at(-1)!.REPORT_TOKEN!;
		const answers = [];
		for (const body of bodies)
			answers.push((await this.post(token, body)).status);
		return answers;
	}

	async post(token: string, body: string): Promise<Answer> {
		return await receive(this.world(), await hashOf(token), body);
	}

	// It posts these, stops by itself, and the alarm goes off.
	async run(...bodies: string[]): Promise<void> {
		await this.posts(...bodies);
		this.running = false;
		await this.minute();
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

	async head(key: string): Promise<object | null> {
		return this.objects.has(key) ? {} : null;
	}

	async get(key: string): Promise<{ text(): Promise<string> } | null> {
		const body = this.objects.get(key);
		return body === undefined ? null : { text: async () => body };
	}
}
