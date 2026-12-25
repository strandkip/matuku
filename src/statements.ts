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
 * What registries say they accept (decision 0005): the list is
 * statements.json, at the top of the repository. Each is a registry's own
 * words, by algorithm or by digest type and never by pair, and is shown
 * apart from what we have seen.
 */

import list from "../statements.json" with { type: "json" };
import type { Which } from "./iana.ts";

export type Values = Record<Which, number[]>;

export interface Statement {
	// "." is the root zone.
	tlds: string[];
	// The registry. Never a person.
	by: string;
	// Its documentation, or a message from someone who speaks for it. One
	// that came by private e-mail is only here if its sender agrees.
	kind: "documentation" | "message";
	title: string;
	section?: string;
	// What it is written in, if that is not English.
	language?: string;
	url: string;
	// When it was written, or came into force, if it says.
	dated?: string;
	// The day on which we last looked.
	checked: string;
	accepts: Values;
	// What it no longer accepts for new keys, and since when if it says.
	refuses?: Values & { since?: string };
	quotation: string;
	// The quotation's language tag, and our translation of it.
	lang?: string;
	translation?: string;
}

export const STATEMENTS = list as Statement[];

// A day that exists, as YYYY-MM-DD: 2026-02-30 would come back as another.
const isDay = (d: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    !Number.isNaN(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;
const TLD = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

// What is wrong with a statement, or null. The tests hold the list to it.
export function wrong(s: Statement): string | null {
	const { accepts, refuses } = s;
	if (s.tlds.length === 0 || !s.tlds.every((t) => t === "." || TLD.test(t)))
		return "it is not about any TLD or the root zone";
	if (s.kind !== "documentation" && s.kind !== "message")
		return "it is neither documentation nor a message";
	if (!s.url.startsWith("https://") || s.by === "" || s.title === "" ||
	    s.quotation === "")
		return "it does not say who says it, and where";
	if (![s.checked, s.dated, refuses?.since]
	    .every((d) => d === undefined || isDay(d)))
		return "a date is not a day, as YYYY-MM-DD";
	if ((s.lang === undefined) !== (s.translation === undefined))
		return "a translation needs a language, and the other way about";
	for (const which of ["algorithms", "digests"] as const) {
		const all = [...accepts[which], ...refuses?.[which] ?? []];
		if (!all.every((v) => Number.isInteger(v) && v >= 0 && v <= 255))
			return "a value is not from 0 to 255";
		if (new Set(all).size !== all.length)
			return "a value is there twice";
	}
	if (accepts.algorithms.length + accepts.digests.length === 0)
		return "it says nothing";
	return null;
}

export type Stand = "accepts" | "refuses";

// What the registries' statements make of each value, TLD by TLD. The first
// statement about a TLD that mentions a value is the one that counts.
export function stands(statements: Statement[]):
    Map<string, Map<string, Stand>> {
	const all = new Map<string, Map<string, Stand>>();
	for (const s of statements)
		for (const tld of s.tlds) {
			const mine = all.get(tld) ?? new Map<string, Stand>();
			all.set(tld, mine);
			for (const stand of ["accepts", "refuses"] as const)
				for (const which of ["algorithms", "digests"] as const)
					for (const v of s[stand]?.[which] ?? [])
						if (!mine.has(which + v))
							mine.set(which + v, stand);
		}
	return all;
}
