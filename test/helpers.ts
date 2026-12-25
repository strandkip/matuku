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
 * A made-up CZDS and a made-up Container, for the tests.
 */

import { AUTHENTICATE, LINKS } from "../src/czds.ts";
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
	    modified: "Fri, 25 Dec 2026 00:10:00 GMT", lines: "17",
	    bytes: "878", odd_lines: "0", odd_ds: "0", descents: "0",
	    first_soa: "1", last_soa: "1", serial: "2026122500",
	    delegations: "4", signed: "3", ...changes };
	return [`zone\t${zone}`,
	    ...Object.entries(lines).map(([k, v]) => `${k}\t${v}`),
	    "pair\t13\t2\t2", "pair\t8\t2\t1", `end\t${zone}`, ""].join("\n");
}

export const DONE = "cpu\t0m1.500000s 0m0.250000s\ndone\n";

export class Fake {
	time = Date.parse("2026-12-26T07:17:00Z");
	offered = ["com", "museum", "org"];
	username: string | undefined = USERNAME;
	password: string | undefined = PASSWORD;
	wanted = ["museum", "com"];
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
	asked: { url: string; init: RequestInit }[] = [];
	logs: { message: string; [key: string]: unknown }[] = [];

	world(): World {
		return {
			username: this.username,
			password: this.password,
			wanted: this.wanted,
			fetch: (url, init) => this.answer(url, init),
			now: () => this.time,
			load: async () => this.state,
			save: async (state) => {
				this.state = structuredClone(state);
			},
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
				results: async () => {
					if (this.results === null)
						throw new Error("busy");
					return this.results;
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

	async answer(url: string, init: RequestInit): Promise<Response> {
		this.asked.push({ url, init });
		const status = this.status[url] ?? 200;
		if (status !== 200)
			return new Response(null, { status });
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
