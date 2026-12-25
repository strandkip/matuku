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
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { answer } from "../src/page.ts";
import { FILE, render } from "../tools/art.ts";

const ask = (path: string, method = "GET") =>
    answer(new Request(`https://tldparams.org${path}`, { method }));

test("the front page says what is coming, without JavaScript", async () => {
	const page = ask("/");
	const text = await page.text();
	assert.equal(page.status, 200);
	assert.match(page.headers.get("Content-Type")!, /^text\/html/);
	assert.match(page.headers.get("Content-Security-Policy")!,
	    /^default-src 'none'/);
	assert.match(text, /There is nothing to see yet/);
	assert.match(text, /github\.com\/strandkip\/matuku/);
	assert.match(text, /This <a href="https:\/\/strandkip\.nl\/">strandkip<\/a> is dressed\sas a matuku/);
	assert.doesNotMatch(text, /<script/i);
});

test("the gull is served, and is the one in art/", async () => {
	const page = ask("/");
	assert.match(page.headers.get("Content-Security-Policy")!,
	    /; img-src 'self';/);
	const text = await page.text();
	assert.match(text, /<img src="\/gull\.svg"/);
	assert.match(text, /<link rel="icon" [^>]*href="\/gull\.svg"/);
	const gull = ask("/gull.svg");
	assert.equal(gull.status, 200);
	assert.equal(gull.headers.get("Content-Type"), "image/svg+xml");
	assert.match(await gull.text(), /^<svg [^]*<\/svg>\n$/);
	assert.equal(await ask("/gull.svg", "HEAD").text(), "");
	assert.equal(readFileSync(FILE, "utf8"), render(), "run make art");
});

test("HEAD has the page's headers and no body", async () => {
	const page = ask("/", "HEAD");
	assert.equal(page.status, 200);
	assert.match(page.headers.get("Content-Type")!, /^text\/html/);
	assert.equal(await page.text(), "");
});

test("other paths and methods are refused", async () => {
	const lost = ask("/com?x=<script>");
	assert.equal(lost.status, 404);
	assert.equal(await lost.text(), "Not Found\n");
	const post = ask("/", "POST");
	assert.equal(post.status, 405);
	assert.equal(post.headers.get("Allow"), "GET, HEAD");
});
