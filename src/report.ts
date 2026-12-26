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
 * What the Container's results script prints: for each zone tried, lines
 * of "key<TAB>value" from "zone" to "end", and, once every zone has been
 * tried, "done". container/collect and container/zone.awk write them.
 */

export interface Pair {
	algorithm: number;
	digestType: number;
	delegations: number;
}

// A few names with a DS of a pair, for src/proof.ts to look up. They must
// never be logged, nor stored, except the one that proves the pair.
export interface Candidates {
	algorithm: number;
	digestType: number;
	names: string[];
}

export interface Report {
	zone: string;
	numbers: Record<string, number>;
	modified: string | null;
	// What the last line is, if it is not the zone's SOA: a record's type in
	// capitals, or "empty", "comment" or "odd". Never what the line says.
	last: string | null;
	pairs: Pair[];
	candidates: Candidates[];
}

export interface Results {
	reports: Report[];
	cpu: string | null;
	done: boolean;
	// How many lines the whole reports took up.
	lines: number;
}

const NUMBERS = new Set(["curl", "gzip", "awk", "http", "fetched", "seconds",
    "kdig",
    "lines", "bytes", "odd_lines", "odd_ds", "descents", "first_soa", "started",
    "last_soa", "serial", "delegations", "signed", "soas", "lines_after",
    "last_serial"]);
const LAST = /^(empty|comment|odd|[A-Z0-9]{1,16})$/;

export function parseResults(text: string): Results {
	const results: Results = { reports: [], cpu: null, done: false,
	    lines: 0 };
	let report: Report | null = null;

	for (const [i, line] of text.split("\n").entries()) {
		const [key = "", ...values] = line.split("\t");
		const value = values[0] ?? "";
		if (key === "zone") {
			report = { zone: value, numbers: {}, modified: null,
			    last: null, pairs: [], candidates: [] };
		} else if (key === "done") {
			results.done = true;
		} else if (key === "cpu") {
			results.cpu = value;
		} else if (report === null) {
			continue;
		} else if (key === "end") {
			// A report without its end was cut short: leave it.
			if (value === report.zone)
				results.reports.push(report);
			results.lines = i + 1;
			report = null;
		} else if (key === "modified") {
			report.modified = value === "" ? null : value;
		} else if (key === "last") {
			report.last = LAST.test(value) ? value : null;
		} else if (key === "pair") {
			const [algorithm, digestType, delegations] =
			    values.map(Number);
			report.pairs.push({ algorithm: algorithm!,
			    digestType: digestType!, delegations: delegations! });
		} else if (key === "names") {
			const [algorithm, digestType, ...names] = values;
			report.candidates.push({ algorithm: Number(algorithm),
			    digestType: Number(digestType), names });
		} else if (NUMBERS.has(key) && /^\d+(\.\d+)?$/.test(value)) {
			report.numbers[key] = Number(value);
		}
	}
	for (const r of results.reports)
		r.pairs.sort((a, b) => a.algorithm - b.algorithm ||
		    a.digestType - b.digestType);
	return results;
}

export type Source = "czds" | "axfr";

export const sourceOf = (report: Report): Source =>
    report.numbers.kdig === undefined ? "czds" : "axfr";

/*
 * Why a zone was not read, or null if it was read whole. Only a zone
 * read whole can show that a pair is not in it. The files end with the
 * SOA again, as museum's and com's did in the trial, and so does a zone
 * transfer (RFC 5936), so one that does not was cut short.
 */
export function unread(report: Report): string | null {
	const n = report.numbers;
	if (sourceOf(report) === "axfr" && n.kdig !== 0)
		return `the transfer failed: kdig ${n.kdig}`;
	if (sourceOf(report) === "czds" && n.curl !== 0)
		return `the download failed: curl ${n.curl}, HTTP ${n.http}`;
	if (sourceOf(report) === "czds" && n.gzip !== 0)
		return `the file did not unpack: gzip ${n.gzip}`;
	if (n.awk !== 0)
		return `the file could not be counted: awk ${n.awk}`;
	if (n.first_soa !== 1)
		return "the file does not begin with the zone's SOA";
	if (n.last_soa !== 1)
		return `the file does not end with the zone's SOA${ending(report)}`;
	return null;
}

// How a file ends that does not end as it should, with no name from it: what
// to tell whoever makes it.
function ending({ last, numbers: n }: Report): string {
	const plural = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
	if (last === null || n.lines === 1)
		return "";
	if (n.last_serial !== undefined)
		return `, but with an SOA whose serial is ${n.last_serial
		    } and not ${n.serial}`;
	return `, but with ${last === "empty" ? "an empty line" :
	    last === "comment" ? "a comment" :
	    last === "odd" ? "a line that is not a whole record" :
	    `a record of type ${last}`}: it has ${plural(n.soas ?? 0, "SOA")
	    } in ${plural(n.lines ?? 0, "line")}, the last with ${
	    plural(n.lines_after ?? 0, "line")} after it`;
}
