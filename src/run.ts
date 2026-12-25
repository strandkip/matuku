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
 * The collection, apart from Cloudflare: what to do at each cron, and
 * each minute while the Container runs. The Durable Object in
 * src/collector.ts gives it the real Container, storage and network, and
 * the tests give it made-up ones.
 *
 * Each day begins with a check-in: a new token, and the list of the
 * zones CZDS offers us. Nothing is downloaded without one. For now, in
 * the trial run, the only zones then downloaded are those in ZONES,
 * until each has been read once.
 */

import { authenticate, CzdsError, offered, type Fetch } from "./czds.ts";
import { dayOf, NO_OFFERS, update, type Offers } from "./offers.ts";
import { parseResults, unread, type Report } from "./report.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// CZDS allows one download of a zone in 24 hours.
export const BETWEEN_DOWNLOADS = 24 * HOUR;
// After telling the Container to stop, look again after this long. It
// is longer than the time after which Cloudflare stops a Container that
// has been left alone (INACTIVE in src/collector.ts), so that asking
// again and again does not keep alive one that will not stop.
export const AFTER_STOP = 15 * MINUTE;
// The Container is stopped after this long, whatever it is doing.
export const MAX_RUN = 4 * HOUR;
// Check-ins that fail in a day before we leave CZDS alone until the
// next, so that a wrong password is not tried again and again.
export const MAX_FAILURES = 3;
// Times a zone is downloaded, on different days, before the trial gives
// up on it.
export const MAX_TRIES = 3;

export interface Zone {
	// When it was last given to the Container to download.
	tried: number;
	tries: number;
	read: boolean;
	// The last report on it: counts, never names.
	report: Report | null;
}

export interface State {
	// The last day on which we checked in, or failed to.
	day: string | null;
	checkedIn: boolean;
	failures: number;
	offers: Offers;
	zones: Record<string, Zone>;
	run: { started: number; zones: string[]; reported: string[] } | null;
}

export const NEW_STATE: State = {
	day: null, checkedIn: false, failures: 0, offers: NO_OFFERS, zones: {},
	run: null,
};

export interface World {
	username: string | undefined;
	password: string | undefined;
	// The zones to read in the trial, in order.
	wanted: string[];
	fetch: Fetch;
	now(): number;
	load(): Promise<State | undefined>;
	save(state: State): Promise<void>;
	// Call minute() after this many milliseconds, and not before.
	wake(after: number): Promise<void>;
	log(message: string, details?: Record<string, unknown>): void;
	container: {
		running(): boolean;
		start(env: Record<string, string>): Promise<void>;
		results(): Promise<string>;
		stop(): Promise<void>;
	};
}

// The wanted zones that are offered and may be downloaded now.
export function due(state: State, wanted: string[], links: Map<string, string>,
    now: number): string[] {
	return wanted.filter((name) => {
		const zone = state.zones[name];
		return links.has(name) && (zone === undefined || (!zone.read &&
		    zone.tries < MAX_TRIES &&
		    now - zone.tried >= BETWEEN_DOWNLOADS));
	});
}

// Called by the cron, hourly after CZDS's files are ready.
export async function hour(world: World): Promise<void> {
	const state = structuredClone(await world.load() ?? NEW_STATE);
	const now = world.now();
	const day = dayOf(now);

	// A Container that has not stopped still has the last run's results.
	if (state.run !== null || world.container.running())
		return;
	if (state.day !== day) {
		state.day = day;
		state.checkedIn = false;
		state.failures = 0;
	}
	if (state.checkedIn || state.failures >= MAX_FAILURES)
		return;
	if (!world.username || !world.password) {
		world.log("waiting for the secrets CZDS_USERNAME and " +
		    "CZDS_PASSWORD");
		return;
	}

	let token: string;
	let links: Map<string, string>;
	try {
		token = await authenticate(world.fetch, world.username,
		    world.password);
		links = await offered(world.fetch, token);
	} catch (e) {
		if (!(e instanceof CzdsError))
			throw e;
		state.failures++;
		await world.save(state);
		world.log("check-in failed", { why: e.message,
		    failures: state.failures, of: MAX_FAILURES });
		return;
	}

	const first = state.offers.asked === null;
	const { offers, change } = update(state.offers, day, links.keys());
	state.offers = offers;
	state.checkedIn = true;
	// On the first day every zone has just arrived, which is no news.
	world.log("checked in", { offered: links.size,
	    ...(first ? {} : change),
	    wantedButNotOffered: world.wanted.filter((z) => !links.has(z)) });

	const zones = due(state, world.wanted, links, now);
	if (zones.length > 0) {
		for (const name of zones) {
			const zone = state.zones[name];
			state.zones[name] = { tried: now,
			    tries: (zone?.tries ?? 0) + 1, read: false,
			    report: zone?.report ?? null };
		}
		state.run = { started: now, zones, reported: [] };
	}

	// Saved before the Container starts: were it the other way about, a
	// failure between the two could download a zone twice in a day.
	await world.save(state);
	if (state.run === null)
		return;
	await world.wake(MINUTE);
	await world.container.start({ TOKEN: token,
	    ZONES: zones.map((z) => `${z}=${links.get(z)}`).join(" ") });
	world.log("started the Container", { zones });
}

// Called each minute while there is a run, and once after it.
export async function minute(world: World): Promise<void> {
	const state = structuredClone(await world.load() ?? NEW_STATE);
	const run = state.run;
	if (run === null) {
		// It should have stopped with the last run.
		if (world.container.running())
			await stop(world);
		return;
	}
	await world.wake(MINUTE);

	const late = world.now() - run.started >= MAX_RUN;
	const running = world.container.running();
	let done = false;

	if (running) {
		try {
			const results = parseResults(
			    await world.container.results());
			for (const report of results.reports)
				take(world, state, run, report);
			done = results.done;
			if (done)
				world.log("finished", { cpu: results.cpu });
		} catch {
			// It may be busy or still starting: ask again in a
			// minute, or stop below if it has had its time.
			world.log("the Container did not answer");
		}
	}

	if (!running || done || late) {
		const missing = run.zones.filter(
		    (z) => !run.reported.includes(z));
		if (missing.length > 0)
			world.log(late ? "stopped the Container: out of time" :
			    "the Container stopped early", { missing });
		state.run = null;
	}
	// Saved before the Container is stopped: were stopping it to fail,
	// what it read would be forgotten, and downloaded again.
	await world.save(state);
	if (running && state.run === null)
		await stop(world);
}

// Stop the Container. If that fails, minute() tries again later.
async function stop(world: World): Promise<void> {
	await world.wake(AFTER_STOP);
	try {
		await world.container.stop();
	} catch (e) {
		world.log("the Container did not stop cleanly",
		    { why: String(e) });
	}
}

// Take in a zone's report, once.
function take(world: World, state: State, run: NonNullable<State["run"]>,
    report: Report): void {
	const zone = state.zones[report.zone];
	if (zone === undefined || !run.zones.includes(report.zone) ||
	    run.reported.includes(report.zone))
		return;
	run.reported.push(report.zone);
	const why = unread(report);
	zone.read = why === null;
	zone.report = report;
	world.log(why === null ? "read a zone" : "could not read a zone", {
		zone: report.zone, ...(why === null ? {} : { why }),
		...report.numbers, modified: report.modified,
		pairs: Object.fromEntries(report.pairs.map((p) =>
		    [`${p.algorithm}/${p.digestType}`, p.delegations])),
	});
}
