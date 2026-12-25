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
 * The Durable Object that starts the Container, reads its results each
 * minute, and stops it. There is one, named "czds". What it does is in
 * src/run.ts; this is the part that only runs at Cloudflare, so the
 * tests do not load it.
 */

import { DurableObject } from "cloudflare:workers";
import { hour, minute, type State, type World } from "./run.ts";
import { workersTransport } from "./dns/net.ts";
import { CloudStore } from "./store.ts";

export interface Env {
	COLLECTOR: DurableObjectNamespace<Collector>;
	DB: D1Database;
	BUCKET: R2Bucket;
	// Secrets, entered in the dashboard: docs/setup.md.
	CZDS_USERNAME?: string;
	CZDS_PASSWORD?: string;
	// And TSIG_ ones, whose names are in transfers.json.
}

// The Container stops this long after the last alarm, if alarms stop.
// Keep it shorter than AFTER_STOP in src/run.ts.
const INACTIVE = 10 * 60_000;

export class Collector extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// A new object, after a deploy say, has to set this again.
		const container = ctx.container;
		if (container?.running)
			ctx.blockConcurrencyWhile(() =>
			    container.setInactivityTimeout(INACTIVE));
	}

	async hour(): Promise<void> {
		await hour(this.world());
	}

	override async alarm(): Promise<void> {
		await minute(this.world());
	}

	private world(): World {
		const { storage } = this.ctx;
		const container = this.ctx.container!;
		return {
			username: this.env.CZDS_USERNAME,
			password: this.env.CZDS_PASSWORD,
			// Only names that transfers.json may use, and only strings.
			secret: (name) => {
				const s = (this.env as unknown as
				    Record<string, unknown>)[name];
				return name.startsWith("TSIG_") &&
				    typeof s === "string" ? s : undefined;
			},
			fetch: (url, init) => fetch(url, init),
			now: () => Date.now(),
			load: () => storage.get<State>("collection"),
			save: (state) => storage.put("collection", state),
			store: new CloudStore(this.env.DB, this.env.BUCKET),
			dns: workersTransport,
			wake: (after) => storage.setAlarm(Date.now() + after),
			log: (message, details) =>
			    console.log({ message, ...details }),
			container: {
				running: () => container.running,
				start: async (env) => {
					container.start({
						image: container.images.collector!,
						instance: "basic",
						enableInternet: true,
						env,
					});
					await container.setInactivityTimeout(
					    INACTIVE);
				},
				results: async (after) => {
					const process = await container.exec(
					    ["/usr/local/libexec/matuku/results",
						String(after)],
					    { signal: AbortSignal.timeout(30_000) });
					const output = await process.output();
					if (output.exitCode !== 0)
						throw new Error("results failed");
					return new TextDecoder().decode(
					    output.stdout);
				},
				stop: () => container.destroy(),
			},
		};
	}
}
