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
 * Each day begins with IANA's registries, and then a check-in: a new
 * token, and the list of the zones CZDS offers us. Nothing is downloaded
 * without one. Then the Container reads every zone offered, one at a
 * time, and what it counted is stored as it goes. There is one check-in a
 * day, unless a zone that was offered has never been downloaded: then there
 * is another at the next cron, for every zone that may be read by then.
 */

import { authenticate, CzdsError, offered, USER_AGENT, type Fetch } from
    "./czds.ts";
import { IanaError, parseRegistry, REGISTRIES, type Which } from "./iana.ts";
import { dayOf, isOffered, NO_OFFERS, update, type Offers } from "./offers.ts";
import { proveAll } from "./proof.ts";
import { parseResults, unread, type Report } from "./report.ts";
import type { Transport } from "./dns/query.ts";
import type { Store } from "./store.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// CZDS allows one download of a zone in 24 hours.
export const BETWEEN_DOWNLOADS = 24 * HOUR;
// The Container waits until a zone may be downloaded again, but not for
// longer than this: a zone last tried later in the day than that is left
// out, and is ready when the next day's run begins.
export const MAX_WAIT = 5 * HOUR;
// After telling the Container to stop, look again after this long. It
// is longer than the time after which Cloudflare stops a Container that
// has been left alone (INACTIVE in src/collector.ts), so that asking
// again and again does not keep alive one that will not stop.
export const AFTER_STOP = 15 * MINUTE;
// The Container is stopped after this long, whatever it is doing.
export const MAX_RUN = 8 * HOUR;
// Check-ins that fail in a day before we leave CZDS alone until the
// next, so that a wrong password is not tried again and again.
export const MAX_FAILURES = 3;
// Cloudflare refuses to start a Container with a variable of more than
// 16,000 octets, its name included, so the zones are spread over several.
export const MAX_VARIABLE = 15_000;

const MAX_REGISTRY = 1024 * 1024;

export interface Run {
	// The day it is for.
	day: string;
	started: number;
	zones: string[];
	// The zones reported on, and how many of them were read whole.
	reported: string[];
	read: number;
	// Lines of results already taken in.
	lines: number;
}

export interface State {
	// The last day on which we checked in, or failed to.
	day: string | null;
	checkedIn: boolean;
	failures: number;
	offers: Offers;
	// When each zone's last download began, or, if that is not known,
	// the latest that it can have.
	zones: Record<string, { tried: number }>;
	run: Run | null;
	// The last day on which IANA's registries were fetched.
	registries?: string;
	// Days whose files are still to be written.
	unwritten?: string[];
}

export const NEW_STATE: State = {
	day: null, checkedIn: false, failures: 0, offers: NO_OFFERS, zones: {},
	run: null,
};

export interface World {
	username: string | undefined;
	password: string | undefined;
	fetch: Fetch;
	now(): number;
	load(): Promise<State | undefined>;
	save(state: State): Promise<void>;
	store: Store;
	dns: Transport;
	// Call minute() after this many milliseconds, and not before.
	wake(after: number): Promise<void>;
	log(message: string, details?: Record<string, unknown>): void;
	container: {
		running(): boolean;
		start(env: Record<string, string>): Promise<void>;
		// What it has printed after this many lines.
		results(after: number): Promise<string>;
		stop(): Promise<void>;
	};
}

// A zone to download, not before a time in seconds.
export interface Item {
	zone: string;
	when: number;
	url: string;
}

// The zones to download today, the one that may be first, first.
export function due(state: State, links: Map<string, string>, now: number):
    Item[] {
	return [...links].map(([zone, url]) => {
		const tried = state.zones[zone]?.tried;
		// Rounded up, so never a moment early.
		return { zone, url, when: tried === undefined ? 0 :
		    Math.ceil((tried + BETWEEN_DOWNLOADS) / 1000) };
	}).filter((i) => i.when * 1000 <= now + MAX_WAIT)
	    .sort((a, b) => a.when - b.when || (a.zone < b.zone ? -1 : 1));
}

// The items as the Container takes them: ZONES_0, ZONES_1 and so on.
export function variables(items: Item[]): Record<string, string> {
	const env: Record<string, string> = {};
	let value = "";
	let n = 0;
	for (const { zone, when, url } of items) {
		const item = `${zone}@${when}=${url}`;
		if (value !== "" && value.length + 1 + item.length > MAX_VARIABLE) {
			env[`ZONES_${n++}`] = value;
			value = "";
		}
		value += (value === "" ? "" : " ") + item;
	}
	if (value !== "")
		env[`ZONES_${n}`] = value;
	return env;
}

// Called by the cron, hourly after CZDS's files are ready.
export async function hour(world: World): Promise<void> {
	const state = structuredClone(await world.load() ?? NEW_STATE);
	const now = world.now();
	const day = dayOf(now);

	// A Container that has not stopped still has the last run's results.
	if (state.run !== null || world.container.running())
		return;
	if (state.unwritten?.length) {
		await files(world, state);
		await world.save(state);
	}
	if (state.registries !== day && await registries(world)) {
		state.registries = day;
		await world.save(state);
	}
	if (state.day !== day) {
		state.day = day;
		state.checkedIn = false;
		state.failures = 0;
	}
	await fromTrial(world, state);
	if ((state.checkedIn && !neverTried(state)) ||
	    state.failures >= MAX_FAILURES)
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
	// Before the state: if it fails, the next hour checks in again.
	await world.store.offered(day, now, offers);

	const items = due(state, links, now);
	// On the first day every zone has just arrived, which is no news.
	world.log("checked in", { offered: links.size, due: items.length,
	    ...(first ? {} : change) });
	if (items.length > 0)
		state.run = { day, started: now,
		    zones: items.map((i) => i.zone), reported: [], read: 0,
		    lines: 0 };

	// Saved before the Container starts: were it the other way about, a
	// failure between the two could download a zone twice in a day.
	await world.save(state);
	if (state.run === null)
		return;
	await world.wake(MINUTE);
	await world.container.start({ TOKEN: token, ...variables(items) });
	world.log("started the Container", { zones: items.length });
}

// Whether a zone on CZDS's last list has never been downloaded. After a run
// there are none, since every zone in it counts as tried, read or not.
function neverTried(state: State): boolean {
	return Object.keys(state.offers.zones).some((zone) =>
	    isOffered(state.offers, zone) && state.zones[zone] === undefined);
}

// The trial run of 25 December 2026 kept its reports on com and museum in the
// state, since there was no database yet. Store them, once.
async function fromTrial(world: World, state: State): Promise<void> {
	const zones = state.zones as Record<string,
	    { tried: number; read?: boolean; report?: Report | null }>;
	for (const [name, { tried, read, report }] of Object.entries(zones)) {
		if (read === undefined)
			continue;
		if (read && report)
			await world.store.readings(dayOf(tried), [{ ...report,
			    numbers: { ...report.numbers,
				started: Math.floor(tried / 1000) },
			    candidates: [] }]);
		// The trial noted when it started the Container, which was a
		// little before the download began.
		state.zones[name] = { tried: tried + AFTER_STOP };
		await world.save(state);
	}
}

// Fetch IANA's registries. If that fails, the next hour tries again, and
// the last ones stand.
async function registries(world: World): Promise<boolean> {
	try {
		for (const which of Object.keys(REGISTRIES) as Which[]) {
			const answer = await world.fetch(REGISTRIES[which].url, {
				headers: { "User-Agent": USER_AGENT },
				redirect: "manual",
				signal: AbortSignal.timeout(60_000),
			});
			if (answer.status !== 200) {
				await answer.body?.cancel();
				throw new IanaError(
				    `${which}: HTTP ${answer.status}`);
			}
			const xml = await answer.text();
			if (xml.length > MAX_REGISTRY)
				throw new IanaError(`${which}: too long`);
			await world.store.registry(which, xml,
			    parseRegistry(which, xml), world.now());
		}
		return true;
	} catch (e) {
		world.log("could not get IANA's registries",
		    { why: String(e) });
		return false;
	}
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
			done = await take(world, state, run);
		} catch (e) {
			// The Container may be busy or still starting, or the
			// store may be: ask for the same again in a minute, or
			// stop below if it has had its time.
			world.log("could not take in results", { why: String(e) });
		}
	}

	if (!running || done || late) {
		const reported = new Set(run.reported);
		const missing = run.zones.filter((z) => !reported.has(z));
		// Any of these may have been downloaded without our hearing of
		// it, so none is tried again until a day from now.
		for (const zone of missing)
			state.zones[zone] = { tried: world.now() };
		if (missing.length > 0)
			world.log(late ? "stopped the Container: out of time" :
			    "the Container stopped early",
			    { missing: missing.length,
			    first: missing.slice(0, 10) });
		state.unwritten = [...state.unwritten ?? [], run.day];
		await files(world, state);
		state.run = null;
	}
	// Saved before the Container is stopped: were stopping it to fail,
	// what it read would be forgotten, and downloaded again.
	await world.save(state);
	if (running && state.run === null)
		await stop(world);
}

// Write the files of the days that want them. Those that cannot be written
// are tried again by the next hour().
async function files(world: World, state: State): Promise<void> {
	const left: string[] = [];
	for (const day of state.unwritten ?? []) {
		try {
			await world.store.finish(day);
		} catch (e) {
			world.log("could not write the day's file",
			    { day, why: String(e) });
			left.push(day);
		}
	}
	state.unwritten = left;
}

// Take in what the Container has printed since the last time, and say
// whether it has finished. The state changes only once it is all stored.
async function take(world: World, state: State, run: Run): Promise<boolean> {
	const results = parseResults(await world.container.results(run.lines));
	const wanted = new Set(run.zones);
	const reports = results.reports.filter((r) => wanted.has(r.zone));
	await world.store.readings(run.day, reports);

	run.lines += results.lines;
	for (const report of reports) {
		const why = unread(report);
		const { started } = report.numbers;
		state.zones[report.zone] = { tried: started === undefined ?
		    world.now() : started * 1000 };
		run.reported.push(report.zone);
		if (why === null)
			run.read++;
		else
			world.log("could not read a zone",
			    { zone: report.zone, why });
	}
	// The names to look up are not kept, so it is now or tomorrow. No
	// proof is worth losing a total for.
	try {
		await proveAll(world.dns, world.store, reports, world.log);
	} catch (e) {
		world.log("could not prove anything", { why: String(e) });
	}
	if (results.done)
		world.log("finished", { read: run.read,
		    unread: run.reported.length - run.read, cpu: results.cpu });
	return results.done;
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
