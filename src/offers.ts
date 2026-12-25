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
 * Which zones CZDS has offered us, and when. TLDs join CZDS and leave
 * it, and approvals expire, so a TLD we have no zone for is not the same
 * as one whose zone shows no DS with some pair. Each zone has the spans of
 * days on which it was offered; a day between two check-ins on which
 * CZDS could not be asked does not end a span.
 */

// Days are YYYY-MM-DD, UTC.
export interface Span {
	from: string;
	last: string;
}

export interface Offers {
	// The day of the last check-in that got a list.
	asked: string | null;
	zones: Record<string, Span[]>;
}

export interface Change {
	arrived: string[];
	left: string[];
}

export const NO_OFFERS: Offers = { asked: null, zones: {} };

export function dayOf(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

// Whether the zone was on the list at the last check-in.
export function isOffered(offers: Offers, zone: string): boolean {
	const last = offers.zones[zone]?.at(-1)?.last;
	return last !== undefined && last === offers.asked;
}

// The offers after a check-in on this day found these zones, and which
// arrived and left since the one before.
export function update(offers: Offers, day: string, found: Iterable<string>):
    { offers: Offers; change: Change } {
	const change: Change = { arrived: [], left: [] };
	const zones: Record<string, Span[]> = {};
	const now = new Set(found);

	for (const [zone, spans] of Object.entries(offers.zones)) {
		zones[zone] = spans;
		if (!now.has(zone) && isOffered(offers, zone))
			change.left.push(zone);
	}
	for (const zone of now) {
		const spans = zones[zone] ?? [];
		if (isOffered(offers, zone)) {
			const { from } = spans.at(-1)!;
			zones[zone] = [...spans.slice(0, -1), { from, last: day }];
		} else {
			zones[zone] = [...spans, { from: day, last: day }];
			change.arrived.push(zone);
		}
	}
	change.arrived.sort();
	change.left.sort();
	return { offers: { asked: day, zones }, change };
}
