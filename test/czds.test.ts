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
import { AUTHENTICATE, authenticate, CzdsError, LINKS, offered, zoneOf,
    type Fetch } from "../src/czds.ts";
import { Fake, link, PASSWORD, TOKEN, USERNAME } from "./helpers.ts";

const answering = (body: string, status = 200): Fetch =>
    async () => new Response(body, { status });

test("authenticating sends the credentials once, and gives the token",
    async () => {
	const fake = new Fake();
	const token = await authenticate((u, i) => fake.answer(u, i), USERNAME,
	    PASSWORD);
	assert.equal(token, TOKEN);
	assert.equal(fake.asked.length, 1);
	const { url, init } = fake.asked[0]!;
	assert.equal(url, AUTHENTICATE);
	assert.equal(init.method, "POST");
	assert.equal(init.redirect, "manual");
	assert.deepEqual(JSON.parse(init.body as string),
	    { username: USERNAME, password: PASSWORD });
	assert.match(new Headers(init.headers).get("User-Agent")!,
	    /^matuku\/[0-9.]+ \(.*\)$/);
});

test("the list of zones is asked for with the token", async () => {
	const fake = new Fake();
	const zones = await offered((u, i) => fake.answer(u, i), TOKEN);
	assert.deepEqual([...zones], [["com", link("com")],
	    ["museum", link("museum")], ["org", link("org")]]);
	const { url, init } = fake.asked[0]!;
	assert.equal(url, LINKS);
	assert.equal(new Headers(init.headers).get("Authorization"),
	    `Bearer ${TOKEN}`);
});

test("answers that are not what CZDS says it gives are refused", async () => {
	for (const body of ["", "<html>", "null", "[]", "{}",
	    '{"accessToken":""}', '{"accessToken":"a\\nb"}',
	    '{"accessToken":"a\\" url"}', '{"accessToken":7}'])
		await assert.rejects(
		    authenticate(answering(body), USERNAME, PASSWORD),
		    CzdsError, body);
	for (const body of ["", "null", "{}", "[]", "[7]", '["x"]',
	    JSON.stringify([link("com"), "https://example.org/com.zone"])])
		await assert.rejects(offered(answering(body), TOKEN), CzdsError,
		    body);
	await assert.rejects(
	    offered(answering(" ".repeat(1024 * 1024 + 1)), TOKEN),
	    /too long/);
});

test("a redirect is refused, not followed", async () => {
	await assert.rejects(offered(async () => new Response(null,
	    { status: 302, headers: { Location: "https://example.org/" } }),
	    TOKEN), /HTTP 302/);
});

test("errors never say what was sent or received", async () => {
	const failing: Fetch = async () => {
		throw new Error(`could not send ${PASSWORD} ${TOKEN}`);
	};
	for (const fetch of [failing, answering(PASSWORD + TOKEN),
	    answering(PASSWORD + TOKEN, 401)])
		for (const ask of [authenticate(fetch, USERNAME, PASSWORD),
		    offered(fetch, TOKEN)])
			await assert.rejects(ask, (e: Error) =>
			    e instanceof CzdsError &&
			    !e.message.includes(PASSWORD) &&
			    !e.message.includes(TOKEN));
});

test("only links to zones on ICANN's servers are taken", () => {
	assert.equal(zoneOf(link("com")), "com");
	assert.equal(zoneOf(link("xn--p1ai")), "xn--p1ai");
	for (const bad of [
	    "http://czds-download-api.icann.org/czds/downloads/com.zone",
	    "https://icann.org.example.org/czds/downloads/com.zone",
	    "https://example.org/icann.org/com.zone",
	    "https://noticann.org/czds/downloads/com.zone",
	    "https://user@api.icann.org/czds/downloads/com.zone",
	    "https://api.icann.org:8080/czds/downloads/com.zone",
	    "https://api.icann.org/czds/downloads/com.zone?x",
	    "https://api.icann.org/czds/downloads/co m.zone",
	    "https://api.icann.org/czds/downloads/com.zone\n",
	    "https://api.icann.org/czds/downloads/../com.zone",
	    "https://api.icann.org/czds/downloads/.zone"])
		assert.equal(zoneOf(bad), null, bad);
});
