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
 * The pages, in HTML. No JavaScript. Everything that is not a constant goes
 * through esc(): names and words from CZDS, IANA and the DNS are not ours.
 */

import { key, type Data, type Pair, type ProofRow, type Sighting, type Tld,
    type Value } from "./data.ts";
import type { Stored } from "./site.ts";
import { ROOT } from "./transfers.ts";
import { allTlds, atTime, count, DRAFT, DRAFT_NAME, fromWhom, inWords, isCurrent,
    levels, LICENCE, many, METHOD, offerOf, offerWords, pairName, POST_QUANTUM,
    PRIVATE_USE, proofPath, PROOFS, readTlds,
    rough, RULES, SEEN, seenIn, share, SOURCE, SOURCES, tally, TERMS,
    why, zoneName, zonePath, zoneState, type Passage, type Tally } from "./words.ts";

export function esc(s: string): string {
	return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const GULL_WORDS = `This <a href="https://strandkip.nl/">strandkip</a> is
dressed as a matuku, the M&#257;ori name for the Australasian bittern: a brown,
streaky bird that stands very still among the reeds and is more often detected
than seen.`;

const gull = (px: number): string => `<img src="/gull.svg" width="${px}"
  height="${px}" alt="A gull dressed as a bittern, hiding badly in the reeds">`;

const LOOKUP = `<form action="/ds/lookup" method="get">
<label>Look up a TLD<input name="tld" required maxlength="254"
  autocapitalize="off" autocomplete="off" spellcheck="false"></label>
<button>Show</button>
</form>`;

interface Page {
	title: string;
	// The page's own address, without the suffix of its twins.
	path: string;
	body: string;
	front?: boolean;
	json?: boolean;
	// Whether it names a domain, so that CC BY does not cover it.
	names?: boolean;
	// In how many seconds the browser is to load it again.
	fresh?: number;
}

function page(p: Page): string {
	const brand = p.front ? `${gull(148)}<div><h1>tldparams</h1>
<p>Which DNSSEC algorithms and digest types can you use in a DS record, and
in which top-level domains?</p></div>` :
	    `${gull(84)}<div><a href="/">tldparams</a></div>`;
	const twins = [`<a href="${p.path}.txt">This page as text</a>`,
	    ...(p.json === false ? [] : [`<a href="${p.path}.json">JSON</a>`]),
	    `<a href="/method">Method</a>`,
	    `<a href="${SOURCE}">Source, problems and suggestions</a>`];
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
${p.fresh === undefined ? "" : `<meta http-equiv="refresh" content="${
	    p.fresh}">
`}<title>${esc(p.title)}</title>
<link rel="icon" type="image/svg+xml" href="/gull.svg">
<link rel="stylesheet" href="/style.css">
<link rel="alternate" type="text/plain" href="${p.path}.txt">
</head>
<body${p.front ? ` class="front"` : ""}>
<header>
<div class="brand">${brand}</div>
${LOOKUP}
</header>
<main>
${p.body}
</main>
<footer>
<p>${twins.join(" &middot; ")}</p>
${p.front ? `<p>${GULL_WORDS}</p>\n` : ""}<p>${p.names ?
	    "This page names a domain, so it may not be used for marketing." :
	    `Visualisations, analysis and totals: <a href="${LICENCE}">CC BY
4.0</a>, crediting tldparams.org.`} The gull is &copy; Joe Abley, all rights
reserved. Written mostly by AI coding agents, with a human herding them.</p>
</footer>
</body>
</html>
`;
}

function fold([title, text]: Passage): string {
	return `<details><summary>${esc(title)}</summary><p>${
	    linked(text)}</p></details>`;
}

// A passage with the draft's name as a link.
const linked = (text: string): string => esc(text).replace(DRAFT_NAME,
    `<a href="${DRAFT}">${DRAFT_NAME}</a>`);

// What the site calls the draft's rules, linked to it.
const RULES_LINK = `<a href="${DRAFT}">proposed rules</a>`;

const valuePath = (v: Value): string =>
    `/ds/${v.which === "algorithms" ? "algorithm" : "digest"}/${v.value}`;
const tldLink = (tld: string): string =>
    `<a href="${esc(zonePath(tld))}">${esc(tld === ROOT ? "Root zone" : tld)}</a>`;

// IANA's levels for a value, with a MUST NOT made plain.
const levelWords = (v: Value): string => levels(v).map(([what, level]) =>
    `${what} ${level === "MUST NOT" ? `<b class="warn">MUST NOT</b>` :
	esc(level ?? "no level")}`).join(", ");

// A long name, with a place to break it.
const breakable = (v: Value): string =>
    esc(v.name).replace(/([a-z]\d+)(SHA\d)/i, "$1<wbr>$2");

// Algorithms down, digest types across: every value that the proposed
// rules would accept, the post-quantum algorithms first and the private-use ones last.
function grid(data: Data, cell: (a: Value, d: Value) => string): string {
	const digests = data.registries.accepted("digests");
	const algorithms = data.registries.accepted("algorithms");
	const head = digests.map((d) => `<th scope="col"><a href="${
	    valuePath(d)}"><strong>${d.value}</strong><br>${
	    esc(d.name)}</a><small>${levelWords(d)}</small></th>`).join("");
	const row = (a: Value) => `<tr><th scope="row"><a class="alg" href="${
	    valuePath(a)}"><strong>${a.value}</strong><span>${breakable(a)}<small>${
	    levelWords(a)}</small></span></a></th>${digests.map((d) =>
		`<td>${cell(a, d)}</td>`).join("")}</tr>`;
	const group = (name: string, list: Value[]) => list.length === 0 ? "" :
	    `<tbody><tr><th scope="rowgroup" colspan="${digests.length + 1}">${
	    name}</th></tr>\n${list.map(row).join("\n")}</tbody>`;
	return `<table class="grid">
<thead><tr><th scope="col">Algorithm, by digest type</th>${head}</tr></thead>
${group("Post-Quantum Algorithms",
    algorithms.filter((a) => POST_QUANTUM.has(a.value)))}
${group("Traditional Algorithms",
    algorithms.filter((a) => !POST_QUANTUM.has(a.value) &&
	!PRIVATE_USE.has(a.value)))}
${group("Private-Use Algorithms",
    algorithms.filter((a) => PRIVATE_USE.has(a.value)))}
</table>`;
}

const NONE = `<div class="cell none">none</div>`;
const NOT_OBSERVED = `<div class="cell none"><span
  class="full">Not observed</span><span class="brief" aria-hidden="true">&#8211;</span></div>`;

function shade(n: number, of: number): string {
	const p = n / of;
	return p < 0.1 ? "s1" : p < 0.25 ? "s2" : p < 0.4 ? "s3" :
	    p < 0.6 ? "s4" : p < 0.9 ? "s5" : "s6";
}

// The style sheet draws <i> in a table of dots as a dot and <b> as a dash.
// With some 18 columns and 1,000 TLDs, the markup of each has to be short.
const DOT = "<i>seen</i>";
const NO_DOT = "<b>not observed</b>";
const DASH = `<span class="dash" role="img" aria-label="not observed"></span>`;
const GAP = `<span class="gap" role="img" aria-label="no zone data"></span>`;

// A row for the root zone, and one for each TLD, with a dot for each value seen in it.
function dots(data: Data, tlds: Tld[]): string {
	const algorithms = data.registries.accepted("algorithms");
	const digests = data.registries.accepted("digests");
	const [pq, others] = [true, false].map((q) => algorithms.filter(
	    (a) => POST_QUANTUM.has(a.value) === q));
	const columns: [Value, string][] = [
	    ...pq!.map((v) => [v, "pq"] as [Value, string]),
	    ...others!.map((v) => [v, ""] as [Value, string]),
	    ...digests.map((v) => [v, "d"] as [Value, string])];
	const seen = new Map<string, Set<string>>();
	const denied = new Map<string, number>();
	for (const s of [...data.root?.sightings ?? [], ...data.sightings]) {
		let set = seen.get(s.tld);
		if (set === undefined)
			seen.set(s.tld, set = new Set());
		set.add(`algorithms${s.algorithm}`);
		set.add(`digests${s.digestType}`);
		if (data.registries.denies(s).length > 0)
			denied.set(s.tld, (denied.get(s.tld) ?? 0) + 1);
	}
	const head = columns.map(([v]) => `<th scope="col" title="${esc(v.name)}">${
	    v.which === "digests" ? esc(short(v)) : v.value}</th>`).join("");
	const root = data.root === null ? [] : [data.root.zone];
	const rows = [...root, ...tlds].map((t) => {
		const set = seen.get(t.tld);
		const empty = t.lastRead === null && set === undefined;
		return `<tr><th scope="row">${tldLink(t.tld)}</th>${columns.map(
		    ([v]) => `<td>${empty ? GAP :
			set?.has(v.which + v.value) ? DOT : NO_DOT}`).join("")
		    }<td>${empty ? "" : denied.get(t.tld) ?? 0}</tr>`;
	}).join("\n");
	return `<div class="wide"><table class="lines dots">
<colgroup><col>${columns.map(([, c]) => c === "" ? "<col>" :
	    `<col class="${c}">`).join("")}<col></colgroup>
<thead><tr><th scope="col">TLD</th>${head}<th scope="col">Would be denied</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<p class="key" aria-hidden="true"><span><i></i>Seen</span>
<span><b></b>Not observed</span>
<span><span class="gap"></span>No zone data</span></p>
<p class="sub">Would be denied: how many of the pairs seen in the TLD the ${
	    RULES_LINK} would have its registry deny.</p>`;
}

// A digest type's name, short enough for a narrow column.
const short = (v: Value): string => v.name.replace(/^GOST R /, "GOST ");

// The pairs seen that the proposed rules would deny, and why.
function denied(data: Data, pairs: Tally[]): string {
	const list = pairs.filter((p) => data.registries.denies(p).length > 0);
	const { registries } = data;
	const body = list.length === 0 ? "<p>None.</p>" :
	    `<p>As the ${RULES_LINK} say in section 5.3, DS data that were accepted in
the past may have values that a registry should now deny. These may be such.</p>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Algorithm and
digest type</th><th scope="col" class="num">TLDs</th><th scope="col">Denied because, in IANA&#8217;s
registries</th></tr></thead><tbody>
${list.map((p) => `<tr><th scope="row">${esc(pairName(
	    registries.value("algorithms", p.algorithm),
	    registries.value("digests", p.digestType)))}</th><td class="num">${count(p.tlds)}</td><td>${
	    esc(why(registries.denies(p)))}</td></tr>`).join("\n")}
</tbody></table></div>`;
	return `<details><summary>Seen, but the proposed rules would deny ${
	    list.length === 1 ? "it" : "them"}: ${many(list.length, "pair")
	    }</summary>${body}</details>`;
}

const MOST_NAMED = 8;

export function front(data: Data): string {
	const read = readTlds(data);
	const there = allTlds(data);
	const of = there ?? read;
	const all = tally(data.sightings);
	const cell = (a: Value, d: Value) => {
		const t = all.get(`${a.value}-${d.value}`);
		return t === undefined ? NONE : `<a class="cell ${
		    shade(t.tlds, of)}" href="${valuePath(a)}" title="${
		    many(t.tlds, "TLD")}, first seen on ${inWords(t.first)}">${
		    esc(share(t.tlds, of))}<small>${count(t.tlds)}</small></a>`;
	};
	const quantum = data.registries.accepted("algorithms")
	    .filter((a) => POST_QUANTUM.has(a.value)).map((a) => {
		const where = seenIn(data.sightings, a);
		const names = where.slice(0, MOST_NAMED).map(([tld, first]) =>
		    `${tldLink(tld)} since ${inWords(first)}`).join(", ");
		return `<li><a href="${valuePath(a)}">${a.value} ${
		    esc(a.description)}</a>: ${where.length === 0 ?
		    "not observed yet." : `seen in ${many(where.length, "TLD")
		    }: ${names}${where.length > MOST_NAMED ? " and more" : ""
		    }.`}</li>`;
	}).join("\n");
	const largest = [...data.tlds].filter((t) => t.lastRead !== null)
	    .sort((a, b) => (b.delegations ?? 0) - (a.delegations ?? 0))
	    .slice(0, 20);
	const pairs = [...all.values()].sort((a, b) => b.tlds - a.tlds ||
	    a.algorithm - b.algorithm || a.digestType - b.digestType);
	const last = data.tlds.reduce<string | null>((m, t) =>
	    t.lastRead !== null && (m === null || t.lastRead > m) ?
	    t.lastRead : m, null);

	return page({ title: "tldparams: DS parameters across the TLDs",
	    path: "/ds", front: true, fresh: data.fresh, body: read === 0 ?
	    `<section><p>No zone has been read yet. The first are read at about
07:17 UTC each day.</p></section>` : `<section>
<h2>Across the TLDs</h2>
<p class="sub">${there === null ? `The share of the ${many(read, "TLD")} whose
zones we have read in which each algorithm and digest type is seen together.` :
	    `The share of all ${many(there, "TLD")} in which we have seen each
algorithm and digest type together. We have read the zones of ${count(read)} of
them, so the true share may be higher.`} Darker is more. Every
value that the ${RULES_LINK} would have registries accept is
here, however rare. Last read on ${inWords(last!)}.</p>
${grid(data, cell)}
</section>
<section>
<h2>Post-quantum algorithms</h2>
<ul>
${quantum}
</ul>
</section>
<section>
<div class="pair"><h2>TLD by TLD</h2><a href="/ds/tlds">All ${
	    count(data.tlds.length)} TLDs, A to Z</a></div>
<p class="sub">The largest first.</p>
${dots(data, largest)}
</section>
<section class="folds">
${denied(data, pairs)}
${[SEEN, RULES, SOURCES, TERMS].map(fold).join("\n")}
</section>` });
}

export function everyTld(data: Data): string {
	return page({ title: "All TLDs on tldparams", path: "/ds/tlds", json: false,
	    fresh: data.fresh, body: `<div class="title"><h1 class="small">All TLDs</h1>
<p>${many(data.tlds.length, "TLD")} whose zones we have been offered, ${
	    count(readTlds(data))} of them read.</p></div>
<section>
${dots(data, data.tlds)}
</section>` });
}

export function oneTld(data: Data, t: Tld, proofs: ProofRow[]): string {
	const found = new Map(data.sightings.map((s) => [key(s), s]));
	const proved = new Map(proofs.map((p) => [key(p), p]));
	const { registries } = data;
	const cell = (a: Value, d: Value) => {
		const k = `${a.value}-${d.value}`;
		const s = found.get(k);
		if (s === undefined)
			return t.lastRead === null ? GAP : NOT_OBSERVED;
		const inside = isCurrent(s, t) ?
		    `Seen<small>${rough(s.delegations)}</small>` :
		    `Seen<small class="full">until ${inWords(s.last)}</small>`;
		return `<a class="cell ${isCurrent(s, t) ? "s6" : "old"}" href="${
		    proved.has(k) ? esc(proofPath(t.tld, k)) : `#p${k}`
		    }" title="${many(s.delegations, "delegation")} on ${
		    inWords(s.last)}">${inside}</a>`;
	};
	const offer = offerOf(t);
	const distinct = (f: (s: Sighting) => number) =>
	    new Set(data.sightings.map(f)).size;
	const evidence = data.sightings.map((s) => {
		const p = proved.get(key(s));
		return `<tr id="p${key(s)}"><th scope="row">${esc(pairName(
		    registries.value("algorithms", s.algorithm),
		    registries.value("digests", s.digestType)))}</th><td>${
		    inWords(s.first)}</td><td>${inWords(s.last)
		    }</td><td class="num">${count(s.delegations)}</td><td>${
		    p === undefined ? "No proof yet" :
		    `<a href="${esc(proofPath(t.tld, key(s)))}">Proof</a> of ${
			inWords(new Date(p.lastAt).toISOString().slice(0, 10))
			}${p.lastVerdict === "valid" ? "" : ", unsupported"}`
		    }</td></tr>`;
	}).join("\n");
	return page({ title: `${zoneName(t.tld)} on tldparams`, path: zonePath(t.tld),
	    fresh: data.fresh, body: `<div class="title"><h1>${esc(zoneName(t.tld))}</h1>
<p>${data.sightings.length === 0 ? "" : `${many(distinct((s) => s.algorithm),
	    "algorithm")} and ${many(distinct((s) => s.digestType),
	    "digest type")} seen. `}${zoneState(t, data.asked).join(" ")}${
	    t.delegations === null ? "" : ` It had ${many(t.delegations,
	    "delegation")}, ${count(t.signed ?? 0)} of them signed.`}</p>${offer === null ? "" : `
<p>${esc(offerWords(offer)).replace(esc(offer.by),
	    `<a href="${esc(offer.offered)}">${esc(offer.by)}</a>`)}</p>`}</div>
<section>
${t.lastRead === null ? "" : `<p class="sub">Numbers are delegations with
each pair when the zone was last read. Follow one to its proof.</p>`}
${grid(data, cell)}
</section>
${data.sightings.length === 0 ? "" : `<section>
<h2>Evidence</h2>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Algorithm and
digest type</th><th scope="col">First seen</th><th scope="col">Last seen</th><th
scope="col" class="num">Delegations then</th><th scope="col">Signed answer from
the DNS</th></tr></thead><tbody>
${evidence}
</tbody></table></div>
</section>`}
<section class="folds">${fold(TERMS)}</section>` });
}

// The TLDs in which one algorithm or one digest type is seen, by the other.
export function oneValue(data: Data, v: Value): string {
	const isAlgorithm = v.which === "algorithms";
	const other = isAlgorithm ? "digests" : "algorithms";
	const mine = data.sightings.filter((s) =>
	    (isAlgorithm ? s.algorithm : s.digestType) === v.value);
	const theirs = (s: Sighting) =>
	    isAlgorithm ? s.digestType : s.algorithm;
	const columns = [...new Set([...data.registries.accepted(other)
	    .map((o) => o.value), ...mine.map(theirs)])]
	    .sort((a, b) => a - b)
	    .filter((o) => mine.some((s) => theirs(s) === o))
	    .map((o) => data.registries.value(other, o));
	const rows = new Map<string, Map<number, Sighting>>();
	for (const s of mine) {
		if (!rows.has(s.tld))
			rows.set(s.tld, new Map());
		rows.get(s.tld)!.set(theirs(s), s);
	}
	const read = readTlds(data);
	const there = allTlds(data);
	const what = isAlgorithm ? "Algorithm" : "Digest type";
	return page({ title: `${what} ${v.value}, ${v.name}, on tldparams`,
	    path: valuePath(v), fresh: data.fresh, body: `<div class="title"><h1 class="small">${what
	    } ${v.value}, ${esc(v.name)}</h1>
<p>Seen in ${count(rows.size)} of ${there === null ?
	    `the ${many(read, "TLD")} read` : `the ${many(there, "TLD")}, of which we
have read ${count(read)}`}. ${
	    v.deny.length === 0 ? `The ${RULES_LINK} would have registries accept it.` :
	    `The ${RULES_LINK} would have registries deny it: ${esc(why([v]))}.`
	    }</p></div>
<section>
<p class="sub">IANA: ${esc(v.description)}; ${levelWords(v)}.</p>
${rows.size === 0 ? "<p>Not observed.</p>" : `<div class="wide"><table
class="lines"><thead><tr><th scope="col">TLD</th>${columns.map((o) =>
	    `<th scope="col">${isAlgorithm ? "With" : "With algorithm"} ${
	    o.value} ${esc(o.name)}</th>`).join("")}</tr></thead><tbody>
${[...rows].map(([tld, seen]) => `<tr><th scope="row">${tldLink(tld)}</th>${
	    columns.map((o) => {
		const s = seen.get(o.value);
		return `<td>${s === undefined ? DASH : `since ${
		    inWords(s.first)}`}</td>`;
	    }).join("")}</tr>`).join("\n")}
</tbody></table></div>`}
</section>` });
}

export function proof(data: Data, tld: string, p: Pair, first: Stored,
    latest: Stored): string {
	const { registries } = data;
	const name = pairName(registries.value("algorithms", p.algorithm),
	    registries.value("digests", p.digestType));
	const path = proofPath(tld, key(p));
	const shown = (s: Stored, title: string, which: string) => `<section>
<div class="pair"><h2>${title}: ${atTime(s.at)}</h2><a
  href="${path}/${which}.json">Every answer, as received</a></div>
<p class="sub">${esc(fromWhom(s.server))} said that ${esc(s.name)} has this DS
record. ${s.verdict === "valid" ? `The answer validated from the root
zone&#8217;s keys.` : `A signature on the way has an algorithm that we cannot
check, so we do not know that the answer is valid.`}</p>
<pre>${esc(s.records.join("\n"))}</pre>
</section>`;
	const same = first.at === latest.at;
	return page({ title: `${zoneName(tld)}: ${name}, on tldparams`, path, names: true,
	    json: false, body: `<div class="title"><h1 class="small">${
	    tldLink(tld)}: ${esc(name)}</h1></div>
<p class="notice">${esc(latest.notice)}</p>
${shown(latest, same ? "Proof" : "Latest proof", "latest")}
${same ? "" : shown(first, "First proof", "first")}
<section class="folds">${fold(PROOFS)}</section>` });
}

export function method(): string {
	return page({ title: "Method of tldparams", path: "/method", json: false,
	    body: `<div class="title"><h1 class="small">Method</h1></div>
<section class="prose">
${METHOD.map(([title, text]) => `<h2>${esc(title)}</h2><p>${linked(text)
	    }</p>`).join("\n")}
</section>` });
}

export function notHere(title: string, text: string): string {
	return page({ title: `${title}: tldparams`, path: "/ds", body:
	    `<div class="title"><h1 class="small">${esc(title)}</h1></div>
<section class="prose"><p>${esc(text)}</p></section>` });
}
