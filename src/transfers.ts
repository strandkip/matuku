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
 * Zones that we read by zone transfer (AXFR), since their registries offer
 * that: the list is transfers.json, at the top of the repository. A key's
 * secret is never there. It is a Worker secret, and "secret" is its name.
 */

import list from "../transfers.json" with { type: "json" };

export interface Transfer {
	// A TLD, or "." for the root zone.
	zone: string;
	// Tried in order, until one gives the whole zone.
	servers: string[];
	// The TSIG key, if the servers want one.
	key?: { name: string; algorithm: string; secret: string };
	// The page that offers it, whose it is, and its licence if it names one.
	offered: string;
	by: string;
	licence?: string;
}

export const ROOT = ".";
export const TRANSFERS: Transfer[] = list;

const ZONE = /^(\.|[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)$/;
const HOST = /^[a-z0-9.:-]+$/;
const KEY_NAME = /^[A-Za-z0-9._-]+$/;
const ALGORITHM = /^hmac-sha(1|224|256|384|512)$/;
const SECRET = /^[A-Za-z0-9+/]+={0,2}$/;

// Why an entry is not one that we can use, or null.
export function wrong(t: Transfer): string | null {
	if (!ZONE.test(t.zone))
		return "the zone is not a TLD or the root";
	if (t.servers.length === 0 || !t.servers.every((s) => HOST.test(s)))
		return "the servers are not a list of names or addresses";
	if (t.key !== undefined && (!KEY_NAME.test(t.key.name) ||
	    !ALGORITHM.test(t.key.algorithm) ||
	    !/^TSIG_[A-Z0-9_]+$/.test(t.key.secret)))
		return "the key is not a name, an algorithm and a TSIG_ secret";
	if (!t.offered.startsWith("https://") || t.by === "")
		return "it does not say who offers it, and where";
	return null;
}

// The TRANSFERS variable for the Container, one ZONE|SERVERS|KEY each, and
// the zones left out: those whose key's secret is missing or is not base64,
// and those that wrong() refuses.
// Nothing here ever says what a secret is.
export function variable(transfers: Transfer[],
    secret: (name: string) => string | undefined):
    { value: string; zones: string[]; waiting: string[];
    refused: { zone: string; why: string }[] } {
	const items: string[] = [];
	const zones: string[] = [];
	const waiting: string[] = [];
	const refused: { zone: string; why: string }[] = [];
	for (const t of transfers) {
		const why = wrong(t);
		if (why !== null) {
			refused.push({ zone: t.zone, why });
			continue;
		}
		let key = "";
		if (t.key !== undefined) {
			const s = secret(t.key.secret)?.trim() ?? "";
			if (!SECRET.test(s)) {
				waiting.push(t.key.secret);
				continue;
			}
			key = `${t.key.algorithm}:${t.key.name}:${s}`;
		}
		zones.push(t.zone);
		items.push(`${t.zone}|${t.servers.join(",")}|${key}`);
	}
	return { value: items.join(" "), zones, waiting, refused };
}
