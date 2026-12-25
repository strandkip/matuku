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
 * time and once a day, and then those that src/transfers.ts lists, and
 * what it counted is stored as it goes.
 */

import { authenticate, CzdsError, offered, USER_AGENT, type Fetch } from
    "./czds.ts";
import { IanaError, parseRegistry, parseTlds, REGISTRIES, TLD_LIST,
    type Which } from "./iana.ts";
import { dayOf, NO_OFFERS, update, type Offers } from "./offers.ts";
import { proveAll } from "./proof.ts";
import { parseResults, unread } from "./report.ts";
import type { Transport } from "./dns/query.ts";
import type { Store } from "./store.ts";
import { belowVariable } from "./below.ts";
import { TRANSFERS, variable, type Transfer } from "./transfers.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// After telling the Container to stop, look again after this long. It
// is longer than the time after which Cloudflare stops a Container that
// has been left alone (INACTIVE in src/collector.ts), so that asking
// again and again does not keep alive one that will not stop.
export const AFTER_STOP = 15 * MINUTE;
// The Container is stopped after this long, whatever it is doing.
export const MAX_RUN = 8 * HOUR;
// When the first cron of each day is, after midnight UTC, as in
// wrangler.jsonc: a test holds the two to agreeing.
export const FIRST_HOUR = 7 * HOUR + 17 * MINUTE;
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
	run: Run | null;
	// The last day on which IANA's registries were fetched.
	registries?: string;
	// The same for its list of TLDs.
	tlds?: string;
	// The zones that we have begun to transfer since the last check-in.
	transferred?: string[];
	// Days whose files are still to be written.
	unwritten?: string[];
}

export const NEW_STATE: State = {
	day: null, checkedIn: false, failures: 0, offers: NO_OFFERS, run: null,
};

export interface World {
	username: string | undefined;
	password: string | undefined;
	// A secret by its name, for the keys of zone transfers.
	secret(name: string): string | undefined;
	// The zones to transfer, but for the tests.
	transfers?: Transfer[];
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

// The zones and their URLs as the Container takes them: ZONES_0, ZONES_1 and
// so on.
export function variables(links: Iterable<[string, string]>):
    Record<string, string> {
	const env: Record<string, string> = {};
	let value = "";
	let n = 0;
	for (const [zone, url] of links) {
		const item = `${zone}=${url}`;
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
	if (state.tlds !== day && await everyTld(world, day)) {
		state.tlds = day;
		await world.save(state);
	}
	if (state.day !== day) {
		state.day = day;
		state.checkedIn = false;
		state.failures = 0;
	}
	if (state.checkedIn)
		return await latecomers(world, state, day);
	if (state.failures >= MAX_FAILURES)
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

	// On the first day every zone has just arrived, which is no news.
	world.log("checked in", { offered: links.size,
	    ...(first ? {} : change) });

	// CZDS comes first, if it has a zone that can be transferred too.
	const transfers = toTransfer(world, (zone) => !links.has(zone));
	state.transferred = transfers.zones;
	await start(world, state, day, [...links.keys(), ...transfers.zones], {
	    TOKEN: token, ...variables(links),
	    ...(transfers.value === "" ? {} : { TRANSFERS: transfers.value }) });
}

// After the day's run, read the zones to transfer that were not in it: those
// new in transfers.json, and those whose secret has come since.
async function latecomers(world: World, state: State, day: string): Promise<void> {
	const tried = state.transferred ?? [];
	const { value, zones } = toTransfer(world, (zone) =>
	    !tried.includes(zone) &&
	    state.offers.zones[zone]?.at(-1)?.last !== day);
	if (zones.length === 0)
		return;
	state.transferred = [...tried, ...zones];
	await start(world, state, day, zones, { TRANSFERS: value });
}

function toTransfer(world: World, wanted: (zone: string) => boolean):
    { value: string; zones: string[] } {
	const { waiting, refused, ...transfers } = variable(
	    (world.transfers ?? TRANSFERS).filter((t) => wanted(t.zone)),
	    world.secret);
	if (waiting.length > 0)
		world.log("some transfers wait for their secrets",
		    { secrets: waiting });
	if (refused.length > 0)
		world.log("some transfers are not ones that we can use",
		    { refused });
	return transfers;
}

async function start(world: World, state: State, day: string, zones: string[],
    env: Record<string, string>): Promise<void> {
	if (zones.length > 0)
		state.run = { day, started: world.now(), zones,
		    reported: [], read: 0, lines: 0 };

	// Saved before the Container starts: were it the other way about, a
	// failure between the two could download a zone twice in a day.
	await world.save(state);
	if (state.run === null)
		return;
	await world.wake(MINUTE);
	await world.container.start({ ...env, BELOW: belowVariable() });
	world.log("started the Container", { zones: zones.length });
}

// Fetch IANA's registries. If that fails, the next hour tries again, and
// the last ones stand.
async function registries(world: World): Promise<boolean> {
	try {
		for (const which of Object.keys(REGISTRIES) as Which[]) {
			const xml = await fromIana(world, which,
			    REGISTRIES[which].url);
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

// The same for the list of every TLD.
async function everyTld(world: World, day: string): Promise<boolean> {
	try {
		await world.store.everyTld(day,
		    parseTlds(await fromIana(world, "TLDs", TLD_LIST)));
		return true;
	} catch (e) {
		world.log("could not get IANA's list of TLDs",
		    { why: String(e) });
		return false;
	}
}

async function fromIana(world: World, what: string, url: string):
    Promise<string> {
	const answer = await world.fetch(url, {
		headers: { "User-Agent": USER_AGENT },
		redirect: "manual",
		signal: AbortSignal.timeout(60_000),
	});
	if (answer.status !== 200) {
		await answer.body?.cancel();
		throw new IanaError(`${what}: HTTP ${answer.status}`);
	}
	const text = await answer.text();
	if (text.length > MAX_REGISTRY)
		throw new IanaError(`${what}: too long`);
	return text;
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
