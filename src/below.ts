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
 * Zones below a TLD in which names are registered, like co.uk: the list is
 * zones.json, at the top of the repository (decision 0006). The NS and DS
 * records that a TLD's zone has for one of them are a registry's doing, and
 * no sign of what it accepts from others, so the Container leaves them out.
 */

import list from "../zones.json" with { type: "json" };
import { REPORTERS } from "./reporters.ts";

export interface Below {
	tld: string;
	zones: string[];
	// Who registers names in them.
	by: string;
}

export const BELOW: Below[] = list;

const LABEL = "[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?";
const NAME = new RegExp(`^${LABEL}\\.${LABEL}$`);

// Every zone below a TLD that we know of: those, and any that a registry may
// report on. We may have no data for them.
export const KNOWN_BELOW: string[] = [...new Set([
    ...BELOW.flatMap((b) => b.zones),
    ...REPORTERS.flatMap((r) => r.zones).filter((z) => z.includes("."))])];

// Whether a name is one for addresses. They are nobody's to register, and the
// zone that has their DS records is found in the DNS (decision 0009).
export const isReverse = (name: string): boolean =>
    /\.(in-addr|ip6)\.arpa$/.test(name);

// The registry's zone that a domain is in, or would be: the longest one that we
// know of, or else its TLD. It is not for reverse zones.
export const zoneFor = (domain: string, below = KNOWN_BELOW): string =>
    below.filter((z) => domain.endsWith(`.${z}`))
	.sort((a, b) => b.length - a.length)[0] ??
    domain.slice(domain.lastIndexOf(".") + 1);

// Why an entry is not one that we can use, or null.
export function wrongBelow(b: Below): string | null {
	if (b.zones.length === 0)
		return "it has no zones";
	if (!b.zones.every((z) => NAME.test(z) && z.endsWith(`.${b.tld}`)))
		return "a zone is not a name directly below the TLD";
	return b.by === "" ? "it does not say who registers names there" : null;
}

// The BELOW variable for the Container: every zone, with spaces between.
export const belowVariable = (all: Below[] = BELOW): string =>
    all.filter((b) => wrongBelow(b) === null).flatMap((b) => b.zones)
	.join(" ");
