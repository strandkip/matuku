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
 * Builds src/art.data.ts from the drawing in art/: `make art`. A test
 * holds the two equal.
 */

import { readFileSync, writeFileSync } from "node:fs";

export const FILE = "src/art.data.ts";

export function render(dir = "art"): string {
	// Served without its comments, which are for its drawers.
	const gull = readFileSync(`${dir}/matuku.svg`, "utf8")
	    .replace(/[ \t]*<!--[\s\S]*?-->\n?/g, "");
	return `/*
 * Copyright (c) 2026 Joe Abley. All rights reserved.
 *
 * The gull, from art/: not under the ISC licence. See LICENCE.artwork.
 *
 * Made by tools/art.ts from art/: do not edit it by hand.
 */

export const GULL = ${JSON.stringify(gull)};
`;
}

if (import.meta.main)
	writeFileSync(FILE, render());
