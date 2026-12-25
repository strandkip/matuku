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

import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTHENTICATE, LINKS } from "../src/czds.ts";
import { REGISTRIES } from "../src/iana.ts";
import { parseResults } from "../src/report.ts";
import { due, MAX_VARIABLE, NEW_STATE, variables } from "../src/run.ts";
import { DONE, Fake, link, PASSWORD, report, TOKEN } from "./helpers.ts";

const HOUR = 3_600_000;

// A report whose download began this long after the fake's time.
function at(fake: Fake, zone: string, after = 0,
    changes: Record<string, string> = {}): string {
	return report(zone, { started: String(fake.time / 1000 + after),
	    ...changes });
}

const all = (fake: Fake) => at(fake, "com") + at(fake, "museum") +
    at(fake, "org") + DONE;

test("each day every zone offered is read, and stored as it goes",
    async () => {
	const fake = new Fake();
	await fake.hour();
	assert.deepEqual(fake.started, [{ TOKEN, ZONES_0:
	    ["com", "museum", "org"].map((z) => `${z}@0=${link(z)}`)
		.join(" ") }]);
	assert.deepEqual(fake.offers.map((o) => [o.day,
	    Object.keys(o.offers.zones)]),
	    [["2026-12-26", ["com", "museum", "org"]]]);

	const start = fake.time;
	fake.results = at(fake, "com");
	await fake.minute();
	await fake.minute();
	assert.deepEqual(fake.readings.map((r) => [r.day, r.report.zone]),
	    [["2026-12-26", "com"]]);
	assert.equal(fake.state!.zones.com!.tried, start);
	assert.equal(fake.stops, 0);

	// One zone's report is cut short, and is taken in once it is whole.
	const museum = report("museum");
	fake.results += museum.slice(0, 90);
	await fake.minute();
	assert.equal(fake.readings.length, 1);
	fake.results += museum.slice(90) + report("org") + DONE;
	await fake.minute();
	assert.deepEqual(fake.readings.map((r) => r.report.zone),
	    ["com", "museum", "org"]);
	assert.deepEqual(fake.readings[1]!.report.pairs.length, 2);
	assert.deepEqual(fake.finished, ["2026-12-26"]);
	assert.deepEqual(fake.said("finished").map((l) => [l.read, l.unread]),
	    [[3, 0]]);
	assert.equal(fake.stops, 1);
	assert.equal(fake.state!.run, null);

	// The alarm goes off once more, then no more; and the day is done.
	await fake.minute(15);
	assert.equal(fake.alarm, null);
	fake.later(1);
	await fake.hour();
	assert.equal(fake.started.length, 1);

	fake.later(23);
	await fake.hour();
	assert.equal(fake.started.length, 2);
	assert.equal(fake.offers.length, 2);
});

test("no zone is downloaded twice in 24 hours", () => {
	const now = Date.parse("2026-12-27T07:17:00Z");
	const tried = (hours: number) =>
	    ({ tried: now - hours * HOUR + 1 });
	const state = { ...NEW_STATE, zones: { early: tried(30),
	    late: tried(20), later: tried(19), never: tried(18.9) } };
	const links = new Map(["later", "late", "never", "new", "anew",
	    "early"].map((z) => [z, link(z)]));
	const items = due(state, links, now);
	assert.deepEqual(items.map((i) => i.zone),
	    ["anew", "new", "early", "late"]);
	assert.equal(items[1]!.when, 0);
	assert.equal(items[3]!.when, now / 1000 + 4 * 3600 + 1);
	for (const i of items)
		assert.equal(i.when === 0 || i.when * 1000 >=
		    state.zones[i.zone as "early"].tried + 24 * HOUR, true);
});

test("no variable is too long for Cloudflare", () => {
	const items = Array.from({ length: 1100 }, (_, i) => {
		const zone = `xn--${String(i).padStart(20, "a")}`;
		return { zone, when: 1_766_733_420, url: link(zone) };
	});
	const env = variables(items);
	const names = Object.keys(env);
	assert.deepEqual(names, names.map((_, i) => `ZONES_${i}`));
	assert.equal(names.length > 5, true);
	for (const v of Object.values(env))
		assert.equal(v.length <= MAX_VARIABLE, true);
	assert.deepEqual(Object.values(env).join(" ").split(" "),
	    items.map((i) => `${i.zone}@${i.when}=${i.url}`));
	assert.deepEqual(variables([]), {});
});

test("each day begins with a new token and the list, once", async () => {
	const fake = new Fake();
	fake.results = all(fake);
	await fake.hour();
	await fake.minute();
	fake.later(1);
	await fake.hour();
	assert.deepEqual(fake.asked.map((a) => a.url), [AUTHENTICATE, LINKS]);
	fake.later(23);
	await fake.hour();
	assert.deepEqual(fake.asked.map((a) => a.url),
	    [AUTHENTICATE, LINKS, AUTHENTICATE, LINKS]);
});

test("zones that come and go are logged, but not the first list",
    async () => {
	const fake = new Fake();
	fake.results = all(fake);
	await fake.hour();
	await fake.minute();
	assert.deepEqual(fake.logs[0], { message: "checked in", offered: 3,
	    due: 3 });
	fake.offered = ["com", "museum", "nl"];
	fake.later(24);
	await fake.hour();
	assert.deepEqual(fake.said("checked in")[1], { message: "checked in",
	    offered: 3, due: 3, arrived: ["nl"], left: ["org"] });
	assert.match(fake.started[1]!.ZONES_0!, /^nl@0=/);
});

test("IANA's registries are fetched once a day", async () => {
	const fake = new Fake();
	fake.password = undefined;
	fake.status[REGISTRIES.digests.url] = 503;
	await fake.hour();
	assert.deepEqual(fake.registries, ["algorithms"]);
	assert.equal(fake.said("could not get IANA's registries").length, 1);
	fake.status = {};
	fake.later(1);
	await fake.hour();
	assert.deepEqual(fake.registries,
	    ["algorithms", "algorithms", "digests"]);
	fake.later(1);
	await fake.hour();
	assert.equal(fake.ianaAsked, 4);
	fake.later(24);
	await fake.hour();
	assert.equal(fake.ianaAsked, 6);
});

test("IANA out of reach does not hold up the zones", async () => {
	const fake = new Fake();
	fake.status[REGISTRIES.algorithms.url] = 503;
	await fake.hour();
	assert.equal(fake.started.length, 1);
});

test("nothing is asked of CZDS without the secrets", async () => {
	const fake = new Fake();
	fake.password = undefined;
	await fake.hour();
	assert.equal(fake.asked.length, 0);
	assert.equal(fake.logs.length, 1);
	// Once they are there, the next hour goes ahead.
	fake.password = PASSWORD;
	fake.later(1);
	await fake.hour();
	assert.equal(fake.started.length, 1);
});

test("a check-in that fails is tried three times a day", async () => {
	for (const url of [AUTHENTICATE, LINKS]) {
		const fake = new Fake();
		fake.status[url] = 401;
		for (let i = 0; i < 6; i++) {
			await fake.hour();
			fake.later(1);
		}
		assert.equal(fake.said("check-in failed").length, 3);
		assert.equal(fake.asked.filter(
		    (a) => a.url === AUTHENTICATE).length, 3);
		assert.equal(fake.started.length, 0);
		assert.equal(fake.state!.offers.asked, null);
		fake.status = {};
		fake.later(24);
		await fake.hour();
		assert.equal(fake.started.length, 1);
	}
});

test("a zone not read whole is stored as such, and waits a day",
    async () => {
	for (const changes of [{ curl: "18" }, { last_soa: "0" }] as
	    Record<string, string>[]) {
		const fake = new Fake();
		fake.offered = ["com"];
		await fake.hour();
		fake.results = at(fake, "com", 0, changes) + DONE;
		await fake.minute();
		assert.equal(fake.readings.length, 1);
		assert.deepEqual(fake.said("could not read a zone")
		    .map((l) => l.zone), ["com"]);
		assert.equal(fake.said("finished")[0]!.unread, 1);
		await fake.minute(15);
		fake.later(1);
		await fake.hour();
		assert.equal(fake.started.length, 1);
		fake.later(23);
		await fake.hour();
		assert.equal(fake.started.length, 2);
	}
});

test("the Container is stopped after eight hours", async () => {
	const fake = new Fake();
	await fake.hour();
	fake.results = report("com") + report("museum");
	await fake.minute();
	fake.later(8);
	fake.results = null;
	await fake.minute();
	assert.equal(fake.stops, 1);
	assert.equal(fake.state!.run, null);
	assert.deepEqual(fake.finished, ["2026-12-26"]);
	assert.deepEqual(fake.said("stopped the Container: out of time")
	    .map((l) => l.first), [["org"]]);
	// It may have been downloaded just now, so it waits a day from now.
	assert.equal(fake.state!.zones.org!.tried, fake.time);
});

test("results the store would not take are asked for again", async () => {
	const fake = new Fake();
	await fake.hour();
	fake.results = all(fake);
	fake.broken = true;
	await fake.minute();
	assert.equal(fake.readings.length, 0);
	assert.equal(fake.stops, 0);
	assert.equal(fake.said("finished").length, 0);
	fake.broken = false;
	await fake.minute();
	assert.equal(fake.readings.length, 3);
	assert.equal(fake.said("finished")[0]!.read, 3);
	assert.equal(fake.stops, 1);
});

test("a day's file that could not be written is written later",
    async () => {
	const fake = new Fake();
	await fake.hour();
	fake.results = all(fake);
	const world = fake.world();
	world.store.finish = async () => { throw new Error("R2 is busy"); };
	const { hour, minute } = await import("../src/run.ts");
	fake.time += 60_000;
	await minute(world);
	assert.equal(fake.state!.run, null);
	assert.equal(fake.stops, 1);
	assert.equal(fake.readings.length, 3);
	fake.later(1);
	await hour(world);
	assert.equal(fake.said("could not write the day's file").length, 2);
	assert.deepEqual(fake.finished, []);

	fake.later(1);
	await fake.hour();
	assert.deepEqual(fake.finished, ["2026-12-26"]);
	fake.later(1);
	await fake.hour();
	assert.deepEqual(fake.finished, ["2026-12-26"]);
	assert.equal(fake.started.length, 1);
});

test("a check-in that could not be stored is done again", async () => {
	const fake = new Fake();
	fake.broken = true;
	await assert.rejects(fake.hour());
	assert.equal(fake.started.length, 0);
	fake.broken = false;
	fake.later(1);
	await fake.hour();
	assert.equal(fake.started.length, 1);
});

test("what was read is kept if the Container cannot be stopped",
    async () => {
	const fake = new Fake();
	fake.results = all(fake);
	await fake.hour();
	fake.stuck = true;
	await fake.minute();
	assert.equal(fake.stops, 1);
	assert.equal(fake.state!.run, null);
	assert.equal(fake.readings.length, 3);
	assert.deepEqual(fake.said("the Container did not stop cleanly")
	    .map((l) => l.why), ["Error: Network connection lost."]);

	// It is left alone for long enough to stop by itself, then told
	// again. No new run begins until it has stopped.
	await fake.minute(14);
	assert.equal(fake.stops, 1);
	await fake.minute();
	assert.equal(fake.stops, 2);
	fake.later(24);
	await fake.hour();
	assert.equal(fake.said("checked in").length, 1);
	fake.stuck = false;
	await fake.minute();
	assert.equal(fake.stops, 3);
	assert.equal(fake.running, false);

	// The last alarm finds nothing to do, and sets no other.
	await fake.minute(15);
	assert.equal(fake.stops, 3);
	assert.equal(fake.alarm, null);
	await fake.hour();
	assert.equal(fake.said("checked in").length, 2);
});

test("a Container that does not answer is asked again", async () => {
	const fake = new Fake();
	fake.results = null;
	await fake.hour();
	await fake.minute();
	assert.equal(fake.stops, 0);
	assert.notEqual(fake.alarm, null);
	fake.results = all(fake);
	await fake.minute();
	assert.equal(fake.readings.length, 3);
});

test("a Container that stops by itself loses only what it had not told",
    async () => {
	const fake = new Fake();
	await fake.hour();
	fake.results = report("com");
	await fake.minute();
	fake.running = false;
	await fake.minute();
	assert.equal(fake.state!.run, null);
	assert.deepEqual(fake.said("the Container stopped early")
	    .map((l) => [l.missing, l.first]), [[2, ["museum", "org"]]]);
	assert.deepEqual(fake.finished, ["2026-12-26"]);
	assert.equal(fake.stops, 0);
});

test("a zone is not downloaded twice if the Container cannot start",
    async () => {
	const fake = new Fake();
	const world = fake.world();
	world.container.start = async () => { throw new Error("no room"); };
	const { hour } = await import("../src/run.ts");
	await assert.rejects(hour(world));
	await fake.minute();
	assert.equal(fake.state!.run, null);
	fake.later(1);
	await fake.hour();
	assert.equal(fake.started.length, 0);
});

test("a report on a zone not asked for is ignored", async () => {
	const fake = new Fake();
	fake.offered = ["com"];
	fake.results = report("org") + report("com") + DONE;
	await fake.hour();
	await fake.minute();
	assert.deepEqual(Object.keys(fake.state!.zones), ["com"]);
	assert.equal(fake.readings.length, 1);
});

test("the state left by the trial is understood", async () => {
	const fake = new Fake();
	const tried = fake.time - 20 * HOUR;
	fake.state = { day: "2026-12-25", checkedIn: true, failures: 0,
	    offers: { asked: "2026-12-25", zones: {} }, run: null,
	    zones: { com: { tried, tries: 1, read: true, report: null } },
	} as unknown as typeof fake.state;
	await fake.hour();
	assert.match(fake.started[0]!.ZONES_0!, new RegExp(
	    `com@${(tried + 24.25 * HOUR) / 1000}=`));
});

test("the day of the trial, its results are kept and the rest are read",
    async () => {
	const fake = new Fake();
	const day = "2026-12-26";
	const tried = fake.time - 2 * HOUR;
	const { candidates, ...com } = parseResults(report("com")).reports[0]!;
	delete com.numbers.started;
	const span = [{ from: day, last: day }];
	fake.state = { day, checkedIn: true, failures: 0, run: null,
	    offers: { asked: day, zones: { com: span, museum: span,
		org: span } },
	    zones: { com: { tried, tries: 1, read: true, report: com },
		museum: { tried, tries: 1, read: false, report: com } },
	} as unknown as typeof fake.state;
	await fake.hour();
	assert.deepEqual(fake.readings.map((r) => [r.day, r.report.zone,
	    r.report.numbers.started, r.report.pairs.length]),
	    [[day, "com", tried / 1000, 2]]);
	assert.deepEqual(fake.state!.zones, { com: { tried: tried + HOUR / 4 },
	    museum: { tried: tried + HOUR / 4 } });
	// Neither com nor museum may be downloaded again today.
	assert.deepEqual(fake.started, [{ TOKEN,
	    ZONES_0: `org@0=${link("org")}` }]);

	// Org is not read, but was tried, so there is no third check-in.
	fake.results = at(fake, "org", 0, { gzip: "1" }) + DONE;
	await fake.minute();
	fake.later(1);
	await fake.hour();
	assert.equal(fake.started.length, 1);
	assert.equal(fake.asked.filter((a) => a.url === LINKS).length, 1);
	// Nor are the trial's results stored twice.
	assert.deepEqual(fake.readings.map((r) => r.report.zone), ["com",
	    "org"]);

	// The next day begins as usual.
	fake.time = Date.parse("2026-12-27T07:17:00Z");
	await fake.hour();
	assert.deepEqual(fake.started[1]!.ZONES_0!.match(/[a-z]+(?=@)/g),
	    ["com", "museum", "org"]);
});

test("the log and the storage never hold a secret", async () => {
	const fake = new Fake();
	fake.results = all(fake);
	await fake.hour();
	await fake.minute();
	const kept = JSON.stringify([fake.logs, fake.state, fake.offers,
	    fake.readings]);
	assert.equal(kept.includes(PASSWORD), false);
	assert.equal(kept.includes(TOKEN), false);
});
