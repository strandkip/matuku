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
import { DONE, Fake, link, PASSWORD, report, TOKEN } from "./helpers.ts";

test("the trial reads each wanted zone once, in order", async () => {
	const fake = new Fake();
	await fake.hour();
	assert.deepEqual(fake.started, [{ TOKEN,
	    ZONES: `museum=${link("museum")} com=${link("com")}` }]);

	fake.results = report("museum");
	await fake.minute();
	await fake.minute();
	assert.deepEqual(fake.said("read a zone").map((l) => l.zone),
	    ["museum"]);
	assert.equal(fake.stops, 0);

	fake.results = report("museum") + report("com") + DONE;
	await fake.minute();
	assert.deepEqual(fake.said("read a zone").map((l) => l.zone),
	    ["museum", "com"]);
	assert.deepEqual(fake.said("read a zone")[1]!.pairs,
	    { "8/2": 1, "13/2": 2 });
	assert.equal(fake.stops, 1);
	assert.equal(fake.state!.run, null);

	// The alarm goes off once more, then no more.
	await fake.minute(15);
	assert.equal(fake.alarm, null);

	// The next day it checks in, and downloads nothing.
	fake.later(24);
	await fake.hour();
	assert.equal(fake.said("checked in").length, 2);
	assert.equal(fake.started.length, 1);
});

test("each day begins with a new token and the list, once", async () => {
	const fake = new Fake();
	fake.wanted = [];
	await fake.hour();
	fake.later(1);
	await fake.hour();
	assert.deepEqual(fake.asked.map((a) => a.url), [AUTHENTICATE, LINKS]);
	fake.later(23);
	await fake.hour();
	assert.deepEqual(fake.asked.map((a) => a.url),
	    [AUTHENTICATE, LINKS, AUTHENTICATE, LINKS]);
	assert.equal(fake.started.length, 0);
});

test("zones that come and go are logged, but not the first list",
    async () => {
	const fake = new Fake();
	fake.wanted = [];
	await fake.hour();
	assert.deepEqual(fake.logs, [{ message: "checked in", offered: 3,
	    wantedButNotOffered: [] }]);
	fake.offered = ["com", "museum", "nl"];
	fake.later(24);
	await fake.hour();
	assert.deepEqual(fake.logs[1], { message: "checked in", offered: 3,
	    arrived: ["nl"], left: ["org"], wantedButNotOffered: [] });
});

test("a wanted zone is read once it is offered", async () => {
	const fake = new Fake();
	fake.wanted = ["museum"];
	fake.offered = ["com"];
	await fake.hour();
	assert.equal(fake.started.length, 0);
	assert.deepEqual(fake.said("checked in")[0]!.wantedButNotOffered,
	    ["museum"]);
	fake.offered = ["com", "museum"];
	fake.later(24);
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

test("a zone that failed waits 24 hours, and three times is enough",
    async () => {
	const fake = new Fake();
	fake.wanted = ["com"];
	fake.results = report("com", { curl: "18" }) + DONE;
	await fake.hour();
	await fake.minute();
	assert.equal(fake.said("could not read a zone").length, 1);
	assert.equal(fake.state!.zones.com!.read, false);

	// The next day, but a minute less than 24 hours later.
	fake.time = fake.state!.zones.com!.tried + 24 * 3_600_000 - 60_000;
	await fake.hour();
	assert.equal(fake.started.length, 1);

	for (let i = 0; i < 4; i++) {
		fake.later(25);
		await fake.hour();
		await fake.minute();
		await fake.minute();
	}
	assert.equal(fake.started.length, 3);
});

test("a zone without its last SOA is not read, and waits a day",
    async () => {
	const fake = new Fake();
	fake.wanted = ["com"];
	fake.results = report("com", { last_soa: "0" }) + DONE;
	await fake.hour();
	await fake.minute();
	assert.equal(fake.state!.zones.com!.read, false);
	assert.equal(fake.said("could not read a zone").length, 1);
	fake.later(1);
	await fake.hour();
	assert.equal(fake.started.length, 1);
	fake.later(24);
	await fake.hour();
	assert.equal(fake.started.length, 2);
});

test("the Container is stopped after four hours", async () => {
	const fake = new Fake();
	await fake.hour();
	fake.results = report("museum");
	await fake.minute();
	fake.later(4);
	fake.results = null;
	await fake.minute();
	assert.equal(fake.stops, 1);
	assert.equal(fake.state!.run, null);
	assert.deepEqual(fake.said("stopped the Container: out of time")
	    .map((l) => l.missing), [["com"]]);
});

test("what was read is kept if the Container cannot be stopped",
    async () => {
	const fake = new Fake();
	fake.results = report("museum") + report("com") + DONE;
	await fake.hour();
	fake.stuck = true;
	await fake.minute();
	assert.equal(fake.stops, 1);
	assert.equal(fake.state!.run, null);
	assert.equal(fake.state!.zones.com!.read, true);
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
	assert.equal(fake.said("read a zone").length, 2);
});

test("a Container that does not answer is asked again", async () => {
	const fake = new Fake();
	fake.results = null;
	await fake.hour();
	await fake.minute();
	assert.equal(fake.stops, 0);
	assert.notEqual(fake.alarm, null);
	fake.results = report("museum") + report("com") + DONE;
	await fake.minute();
	assert.equal(fake.said("read a zone").length, 2);
});

test("a Container that stops by itself loses only the zone in hand",
    async () => {
	const fake = new Fake();
	await fake.hour();
	fake.results = report("museum");
	await fake.minute();
	fake.running = false;
	await fake.minute();
	assert.equal(fake.state!.run, null);
	assert.equal(fake.state!.zones.museum!.read, true);
	assert.equal(fake.state!.zones.com!.read, false);
	assert.deepEqual(fake.said("the Container stopped early")
	    .map((l) => l.missing), [["com"]]);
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
	fake.wanted = ["com"];
	fake.results = report("org") + report("com") + DONE;
	await fake.hour();
	await fake.minute();
	assert.deepEqual(Object.keys(fake.state!.zones), ["com"]);
	assert.equal(fake.said("read a zone").length, 1);
});

test("the log and the storage never hold a secret", async () => {
	const fake = new Fake();
	fake.results = report("museum") + report("com") + DONE;
	await fake.hour();
	await fake.minute();
	const kept = JSON.stringify([fake.logs, fake.state]);
	assert.equal(kept.includes(PASSWORD), false);
	assert.equal(kept.includes(TOKEN), false);
});
