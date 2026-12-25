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
import { REGISTRIES, TLD_LIST } from "../src/iana.ts";
import { belowVariable } from "../src/below.ts";
import { MAX_VARIABLE, variables } from "../src/run.ts";
import { DONE, Fake, link, PASSWORD, report, TOKEN } from "./helpers.ts";

const ALL = report("com") + report("museum") + report("org") + DONE;

test("each day every zone offered is read, and stored as it goes",
    async () => {
	const fake = new Fake();
	await fake.hour();
	assert.deepEqual(fake.started, [{ TOKEN, ZONES_0:
	    ["com", "museum", "org"].map((z) => `${z}=${link(z)}`)
		.join(" "), BELOW: belowVariable() }]);
	assert.deepEqual(fake.offers.map((o) => [o.day,
	    Object.keys(o.offers.zones)]),
	    [["2026-12-26", ["com", "museum", "org"]]]);

	fake.results = report("com");
	await fake.minute();
	await fake.minute();
	assert.deepEqual(fake.readings.map((r) => [r.day, r.report.zone]),
	    [["2026-12-26", "com"]]);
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

test("zones to transfer are read after CZDS's, if their secrets are there",
    async () => {
	const fake = new Fake();
	const t = { servers: ["192.0.2.1"], offered: "https://example.org/",
	    by: "Someone" };
	const key = { name: "k", algorithm: "hmac-sha256" };
	fake.transfers = [{ ...t, zone: "." }, { ...t, zone: "com" },
	    { ...t, zone: "ch", key: { ...key, secret: "TSIG_CH" } },
	    { ...t, zone: "li", key: { ...key, secret: "TSIG_LI" } },
	    { ...t, zone: "co.uk" }];
	fake.secrets = { TSIG_CH: "c2VjcmV0" };
	await fake.hour();
	// CZDS has com, so that is not transferred too.
	assert.equal(fake.started[0]!.TRANSFERS,
	    ".|192.0.2.1| ch|192.0.2.1|hmac-sha256:k:c2VjcmV0");
	assert.deepEqual(fake.said("some transfers wait for their secrets")
	    .map((l) => l.secrets), [["TSIG_LI"]]);
	assert.equal(fake.said("some transfers are not ones that we can use")
	    .length, 1);
	assert.doesNotMatch(JSON.stringify([fake.logs, fake.state]), /c2Vjcm/);
	assert.deepEqual(Object.keys(fake.offers[0]!.offers.zones),
	    ["com", "museum", "org"]);
	fake.results = ALL.replace(DONE, "") + report(".") + report("ch") + DONE;
	await fake.minute();
	assert.deepEqual(fake.readings.map((r) => r.report.zone),
	    ["com", "museum", "org", ".", "ch"]);
});

test("a zone to transfer that is new is read the same day, once",
    async () => {
	const fake = new Fake();
	const t = { servers: ["192.0.2.1"], offered: "https://example.org/",
	    by: "Someone" };
	const ch = { ...t, zone: "ch", key: { name: "k",
	    algorithm: "hmac-sha256", secret: "TSIG_CH" } };
	fake.transfers = [{ ...t, zone: "se" }, ch];
	fake.results = ALL.replace(DONE, "") + report("se") + DONE;
	const hour = async (results: string) => {
		fake.later(1);
		await fake.hour();
		fake.results = results;
		await fake.minute();
		await fake.minute(15);
	};
	await fake.hour();
	await fake.minute();
	await fake.minute(15);
	await hour("");
	assert.equal(fake.started.length, 1);

	// CZDS offers com, so that is not to be transferred.
	fake.transfers.push({ ...t, zone: "." }, { ...t, zone: "com" });
	await hour(report(".") + DONE);
	assert.deepEqual(fake.started[1], { TRANSFERS: ".|192.0.2.1|",
	    BELOW: belowVariable() });
	// Each hour says that ch still waits.
	assert.equal(fake.said("some transfers wait for their secrets").length,
	    3);
	fake.secrets = { TSIG_CH: "c2VjcmV0" };
	await hour(report("ch", { kdig: "1" }) + DONE);
	assert.deepEqual(fake.started[2],
	    { TRANSFERS: "ch|192.0.2.1|hmac-sha256:k:c2VjcmV0",
	    BELOW: belowVariable() });
	await hour("");
	assert.equal(fake.started.length, 3);
	assert.deepEqual(fake.readings.map((r) => [r.day, r.report.zone]),
	    ["com", "museum", "org", "se", ".", "ch"]
	    .map((z) => ["2026-12-26", z]));
	assert.equal(fake.finished.length, 3);

	// The next day they are all read in the one run.
	fake.later(24);
	await fake.hour();
	assert.equal(fake.started.length, 4);
	assert.equal(fake.started[3]!.TRANSFERS!.split(" ").length, 3);
});

test("nothing is transferred on a day without a check-in", async () => {
	const fake = new Fake();
	fake.transfers = [{ zone: "se", servers: ["192.0.2.1"],
	    offered: "https://example.org/", by: "Someone" }];
	fake.status = { [AUTHENTICATE]: 500 };
	for (let i = 0; i < 5; i++, fake.later(1))
		await fake.hour();
	assert.equal(fake.started.length, 0);
});

test("no variable is too long for Cloudflare", () => {
	const items = Array.from({ length: 1100 }, (_, i) => {
		const zone = `xn--${String(i).padStart(20, "a")}`;
		return [zone, link(zone)] as [string, string];
	});
	const env = variables(items);
	const names = Object.keys(env);
	assert.deepEqual(names, names.map((_, i) => `ZONES_${i}`));
	assert.equal(names.length > 5, true);
	for (const v of Object.values(env))
		assert.equal(v.length <= MAX_VARIABLE, true);
	assert.deepEqual(Object.values(env).join(" ").split(" "),
	    items.map(([zone, url]) => `${zone}=${url}`));
	assert.deepEqual(variables([]), {});
});

test("each day begins with a new token and the list, once", async () => {
	const fake = new Fake();
	fake.results = ALL;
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
	fake.results = ALL;
	await fake.hour();
	await fake.minute();
	assert.deepEqual(fake.logs[0], { message: "checked in", offered: 3 });
	fake.offered = ["com", "museum", "nl"];
	fake.later(24);
	await fake.hour();
	assert.deepEqual(fake.said("checked in")[1], { message: "checked in",
	    offered: 3, arrived: ["nl"], left: ["org"] });
	assert.match(fake.started[1]!.ZONES_0!, / nl=/);
});

test("IANA's list of TLDs is fetched once a day", async () => {
	const fake = new Fake();
	fake.status[TLD_LIST] = 503;
	await fake.hour();
	assert.equal(fake.said("could not get IANA's list of TLDs").length, 1);
	// It does not hold up the zones.
	assert.equal(fake.started.length, 1);
	fake.status = {};
	fake.running = false;
	fake.state!.run = null;
	for (const hours of [1, 1, 24]) {
		fake.later(hours);
		await fake.hour();
		fake.running = false;
		fake.state!.run = null;
	}
	assert.deepEqual(fake.lists.map((l) => [l.day, l.tlds.length,
	    l.tlds[1]]), [["2026-12-26", 1002, "nl"], ["2026-12-27", 1002,
	    "nl"]]);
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

test("a zone not read whole is stored as such, and waits for the next",
    async () => {
	for (const changes of [{ curl: "18" }, { last_soa: "0" }] as
	    Record<string, string>[]) {
		const fake = new Fake();
		fake.offered = ["com"];
		await fake.hour();
		fake.results = report("com", changes) + DONE;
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
});

test("results the store would not take are asked for again", async () => {
	const fake = new Fake();
	await fake.hour();
	fake.results = ALL;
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
	fake.results = ALL;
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
	fake.results = ALL;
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
	fake.results = ALL;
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

test("no zone is downloaded twice in a day if the Container cannot start",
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
	assert.deepEqual(fake.readings.map((r) => r.report.zone), ["com"]);
});

test("the log and the storage never hold a secret", async () => {
	const fake = new Fake();
	fake.results = ALL;
	await fake.hour();
	await fake.minute();
	const kept = JSON.stringify([fake.logs, fake.state, fake.offers,
	    fake.readings]);
	assert.equal(kept.includes(PASSWORD), false);
	assert.equal(kept.includes(TOKEN), false);
});
