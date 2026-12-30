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

import { inTlds, key, tldOf, typeOf, type Data, type Pair, type ProofRow, type Sighting,
    type Tld, type Value, type Watched } from "./data.ts";
import { WAYS } from "./examples.ts";
import type { Which } from "./iana.ts";
import type { Stored } from "./site.ts";
import { headed, stands, type Stand, type Statement } from "./statements.ts";
import { lastList, partName, problemName, summary, type Problem,
    type Status } from "./status.ts";
import { STYLE } from "./style.ts";
import { ICON_LINKS } from "./icons.ts";
import { ROOT } from "./transfers.ts";
import { atTime, CONTACT, CONTRIBUTE, count, credit, DRAFT, DRAFT_NAME, fromWhom, invitation,
    inWords, isBelow, isSum, KINDS, levels, LICENCE, many, METHOD, noData, offerOf,
    offerWords, pairName, pairPath, POST_QUANTUM, PRIVATE_USE, proofIn, proofPath, PROOFS, readTlds,
    rough, said, share, state, ruling, seenWords, SOURCE, speakOf, tally, TERMS,
    WATCHED_PATH, WATCHED_TERMS, WATCHED_WORDS, watchedProof, watchedProofIn,
    REVERSE_WORDS, seenInWords, wayIn, whereIn, whereReverse, whereSaid, whereSeen, why, zoneName, zonePath, type Passage } from "./words.ts";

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
	    `<a href="${WATCHED_PATH}">Domains</a>`,
	    `<a href="/contribute">Contribute</a>`,
	    `<a href="/status">Status</a>`,
	    `<a href="${SOURCE}">Source, problems and suggestions</a>`];
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
${p.fresh === undefined ? "" : `<meta http-equiv="refresh" content="${
	    p.fresh}">
`}<title>${esc(p.title)}</title>
${ICON_LINKS}
<style>${STYLE}</style>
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

// Those of the denied values that are among these sightings. There is no end of
// values never assigned, so one has a place only where it is seen. The digest
// types for private use have one always, as the algorithms do (Joe, 26
// December 2026).
function deniedIn(data: Data, sightings: Sighting[], which: Which): Value[] {
	return [...new Set([...PRIVATE_USE, ...sightings.map((s) =>
	    which === "algorithms" ? s.algorithm : s.digestType)])]
	    .sort((a, b) => a - b).map((n) => data.registries.value(which, n))
	    .filter((v) => v.deny.length > 0);
}

// A digest type's name without what its place and its levels say.
const current = (name: string): string => name.replace(/ \(DEPRECATED\)$/, "")
    .replace(/^Reserved for (?=Private)/, "");

// Algorithms down, digest types across: every value that the proposed
// rules would accept, the post-quantum algorithms first and the private-use
// ones last, and then those seen here that the rules would deny.
function grid(data: Data, cell: (a: Value, d: Value) => string): string {
	const digests = data.registries.accepted("digests");
	const algorithms = data.registries.accepted("algorithms");
	const noDigests = deniedIn(data, data.sightings, "digests");
	const noAlgorithms = deniedIn(data, data.sightings, "algorithms");
	const across = [...digests, ...noDigests];
	const head = across.map((d) => `<th scope="col"><a href="${
	    valuePath(d)}"><strong>${d.value}</strong><br>${
	    esc(current(d.name))}</a><small>${levelWords(d)}</small></th>`).join("");
	const row = (a: Value) => `<tr><th scope="row"><a class="alg" href="${
	    valuePath(a)}"><strong>${a.value}</strong><span>${breakable(a)}<small>${
	    levelWords(a)}</small></span></a></th>${across.map((d) =>
		`<td>${cell(a, d)}</td>`).join("")}</tr>`;
	const group = (name: string, list: Value[], c = "") =>
	    list.length === 0 ? "" :
	    `<tbody${c}><tr><th scope="rowgroup" colspan="${across.length + 1}">${
	    name}</th></tr>\n${list.map(row).join("\n")}</tbody>`;
	const corner = (rows: string) =>
	    `<th scope="col"${rows} class="corner">Algorithm, by digest type</th>`;
	return `<div class="wide"><table class="grid${
	    noDigests.length > 1 ? " broad" : ""}">
<colgroup><col class="name">${"<col>".repeat(across.length)}</colgroup>
<thead>${noDigests.length === 0 ? `<tr>${corner("")}` : `<tr>${
	    corner(` rowspan="2"`)}<th scope="colgroup" colspan="${digests.length
	    }" class="over">Would be accepted</th><th scope="colgroup" colspan="${
	    noDigests.length}" class="over denied">Would be denied</th></tr>
<tr>`}${head}</tr></thead>
${group("Post-Quantum Algorithms",
    algorithms.filter((a) => POST_QUANTUM.has(a.value)))}
${group("Traditional Algorithms",
    algorithms.filter((a) => !POST_QUANTUM.has(a.value) &&
	!PRIVATE_USE.has(a.value)))}
${group("Private-Use Algorithms",
    algorithms.filter((a) => PRIVATE_USE.has(a.value)))}
${group("Would be denied", noAlgorithms, ` class="denied"`)}
</table></div>${noDigests.length + noAlgorithms.length === 0 ? "" : `
<p class="sub after"><span class="amber"></span>The ${RULES_LINK} would have
registries deny these. One that is seen may date from when it was accepted, and
the rules would leave it there (section 5.3).</p>`}`;
}

const isDenied = (...values: Value[]): boolean =>
    values.some((v) => v.deny.length > 0);

const NONE = `<div class="cell none">none</div>`;
const NOT_OBSERVED = `<div class="cell none"><span
  class="full">Not observed</span><span class="brief" aria-hidden="true">&#8211;</span></div>`;

function shade(n: number, of: number): string {
	const p = n / of;
	return p < 0.1 ? "s1" : p < 0.25 ? "s2" : p < 0.4 ? "s3" :
	    p < 0.6 ? "s4" : p < 0.9 ? "s5" : "s6";
}

// The style sheet draws <i> in a table of dots as a dot, <b> as a dash, <u> as
// a ring, <u><i> as a dot in a ring, <s> as a ring struck through, and <s><i> as
// that with a dot in it.
// With some 18 columns and 1,000 TLDs, the markup of each has to be short.
const DOT = "<i>seen</i>";
// And <em> as a diamond, alone or in a ring.
const DIAMOND = "<em>seen in a domain that we watch</em>";
const DIAMOND_RING = "<u><em>seen in a domain that we watch, and the registry " +
    "says so</em></u>";
const DIAMOND_STRUCK = "<s><em>seen in a domain that we watch, but the registry " +
    "says no longer</em></s>";
const NO_DOT = "<b>not observed</b>";
const RING = "<u>the registry says so</u>";
const BOTH = "<u><i>seen, and the registry says so</i></u>";
const STRUCK = "<s>the registry says no longer</s>";
const STILL = "<s><i>seen, but the registry says no longer</i></s>";
const DASH = `<span class="dash" role="img" aria-label="not observed"></span>`;
const GAP = `<span class="gap" role="img" aria-label="no information"></span>`;

const mark = (seen: boolean, stand: Stand | undefined, empty: boolean,
    watched = false) => watched ? (stand === "accepts" ? DIAMOND_RING :
    stand === "refuses" ? DIAMOND_STRUCK : DIAMOND) :
    seen ? (stand === "accepts" ? BOTH : stand === "refuses" ? STILL : DOT) :
    stand === "accepts" ? RING : stand === "refuses" ? STRUCK :
    empty ? GAP : NO_DOT;

// Which TLDs the front page's table shows: all of them, sorted by a column,
// a page at a time. There is no JavaScript, so each heading is a link.
export interface View {
	// "tld", "domains", or a value's column: "a13", "d2".
	sort: string;
	// Not the way in which the column is sorted first: that is A to Z for
	// names, and the largest number, or those seen, for the others.
	other: boolean;
	page: number;
	// Which to show: those of any of these kinds that have any of these.
	type: readonly string[];
	info: readonly string[];
	// What their names include, or an empty string.
	name: string;
}

const PER_PAGE = 25;

// The boxes of the form that chooses which TLDs to show. Each TLD is of one
// kind, and has at least one of the others, so that with every box ticked
// they are all there, and with any box ticked it means "show me these" (Joe,
// 25 December 2026).
const BOXES = {
	type: { cc: "ccTLDs", g: "gTLDs", special: "Special" },
	info: { zone: "Zone data", domain: "A domain that we watch",
	    registry: "Registry information",
	    none: "No information" },
} as const;
const all = (group: keyof typeof BOXES): string[] =>
    Object.keys(BOXES[group]);
export const FIRST_VIEW: View = { sort: "domains", other: false, page: 1,
    type: all("type"), info: all("info"), name: "" };

// The view that a query asks for. What makes no sense is left out.
export function viewOf(query: URLSearchParams): View {
	const m = /^(-?)(tld|domains|[ad]\d{1,3})$/
	    .exec(query.get("by") ?? "");
	const n = /^[1-9]\d{0,4}$/.exec(query.get("page") ?? "");
	// A group that is not there is as at first. The form always sends an
	// empty one too, so that one with nothing ticked is there.
	const ticked = (group: keyof typeof BOXES) => query.has(group) ?
	    all(group).filter((b) => query.getAll(group).includes(b)) :
	    all(group);
	return { ...FIRST_VIEW, ...(m === null ? {} : { sort: m[2]!,
	    other: m[1] !== "" }), page: n === null ? 1 : Number(n[0]),
	    type: ticked("type"), info: ticked("info"),
	    name: nameIn(query.get("name") ?? "") };
}

// Part of a TLD's name, as we have the names: in lower case, with no dots at
// its ends. One in its own script becomes its A-label, so it has to be the
// whole name, since part of one is no part of the other.
function nameIn(typed: string): string {
	const bare = typed.trim().replace(/^\.+|\.+$/g, "").toLowerCase()
	    .slice(0, 63);
	if (!/[^\x00-\x7f]/.test(bare) || /[\s/?#@:\\[\]]/.test(bare))
		return bare;
	try {
		return new URL(`https://a.${bare}/`).hostname.slice(2);
	} catch {
		return bare;
	}
}

// A view as a query, always the same for the same view: src/cache.ts keeps
// pages by it.
export function queryOf(v: View): string {
	const query = new URLSearchParams({ by: (v.other ? "-" : "") + v.sort });
	for (const group of ["type", "info"] as const)
		if (v[group].length < all(group).length)
			for (const b of v[group].length === 0 ? [""] : v[group])
				query.append(group, b);
	if (v.name !== "")
		query.set("name", v.name);
	if (v.page !== 1)
		query.set("page", String(v.page));
	return query.toString();
}

const filtered = (v: View): boolean => v.name !== "" ||
    v.type.length < all("type").length || v.info.length < all("info").length;

// The fragment is the column, so that it is in sight on a narrow screen. Each
// link says what to sort by, even the usual one, and calls it "by" and not
// "sort", since for an hour on 25 December 2026 Cloudflare told browsers to
// keep the wrong pages for four hours, under / and under "sort".
function viewPath(v: View): string {
	return `/?${esc(queryOf(v))}#by-${v.sort}`;
}

// The form that chooses which TLDs the table shows. It keeps the order.
// Reset is a link if there is something to undo. If not, a link would be to
// this same page, which a browser does not load again, so boxes changed but
// not yet sent would stay as they were; a reset button puts them back.
function filter(v: View, watching: boolean): string {
	const boxes = (group: keyof typeof BOXES, legend: string) =>
	    `<fieldset><legend>${legend}</legend>
<input type="hidden" name="${group}" value="">
${Object.entries(BOXES[group]).map(([value, label]) =>
		// Until we watch any domain, its box would find nothing.
		value === "domain" && !watching ?
		(v[group].includes(value) ? `<input type="hidden" name="${
		group}" value="${value}">` : "") :
		`<label><input type="checkbox" name="${group}" value="${value}"${
		v[group].includes(value) ? " checked" : ""}>${label}</label>`)
		.join("\n")}</fieldset>`;
	return `<form class="filter" action="/#tlds" method="get">
<input type="hidden" name="by" value="${v.other ? "-" : ""}${v.sort}">
${boxes("type", "Show")}
${boxes("info", "With")}
<label>Name includes<input name="name" value="${esc(v.name)}" maxlength="63"
  autocapitalize="off" autocomplete="off" spellcheck="false"></label>
<button>Filter</button>
${filtered(v) ? `<a class="button" href="${viewPath({ ...FIRST_VIEW,
	    sort: v.sort, other: v.other }).replace(/#.*/, "#tlds")}">Reset</a>` :
	    `<button type="reset">Reset</button>`}
</form>`;
}

// The columns of a table of dots, with a class for each: every value that the
// proposed rules would accept, how many those are, and then those of these
// sightings that they would deny.
function columnsFor(data: Data, sightings: Sighting[]):
    { columns: [Value, string][]; accepted: number } {
	const algorithms = data.registries.accepted("algorithms");
	const digests = data.registries.accepted("digests");
	const [pq, others] = [true, false].map((q) => algorithms.filter(
	    (a) => POST_QUANTUM.has(a.value) === q));
	const columns: [Value, string][] = [
	    ...pq!.map((v) => [v, "pq"] as [Value, string]),
	    ...others!.map((v) => [v, ""] as [Value, string]),
	    ...digests.map((v) => [v, "d"] as [Value, string])];
	const accepted = columns.length;
	for (const which of ["algorithms", "digests"] as const)
		columns.push(...deniedIn(data, sightings, which)
		    .map((v) => [v, which === "algorithms" ? "denied" :
			short(v) === String(v.value) ? "d bare denied" :
			"d denied"] as [Value, string]));
	return { columns, accepted };
}

// The values seen in each zone or TLD, such as "algorithms13".
function valuesIn(sightings: Sighting[]): Map<string, Set<string>> {
	const seen = new Map<string, Set<string>>();
	for (const s of sightings) {
		let set = seen.get(s.tld);
		if (set === undefined)
			seen.set(s.tld, set = new Set());
		set.add(`algorithms${s.algorithm}`);
		set.add(`digests${s.digestType}`);
	}
	return seen;
}

const valueColumns = (columns: [Value, string][]): string =>
    columns.map(([v, c]) => {
	// Three digits need room for the arrow beside them.
	const all = `${c}${v.value > 99 ? " long" : ""}`.trim();
	return all === "" ? "<col>" : `<col class="${all}">`;
    }).join("");

const overColumns = (all: number, accepted: number, before: number): string =>
    all === accepted ? "" : `<tr class="over">${"<td>".repeat(before)}<th
scope="colgroup" colspan="${accepted}">Would be accepted</th><th scope="colgroup"
colspan="${all - accepted}" class="denied">Would be denied</th></tr>
`;

const valueLabel = (v: Value): string => v.which === "digests" ?
    esc(short(v)).replace(/-/g, "-<wbr>") : String(v.value);

// The zones of a TLD, with a dot for each value seen in each.
function zoneTable(data: Data): string {
	const { columns, accepted } = columnsFor(data, data.byZone);
	const seen = valuesIn(data.byZone);
	const sum = isSum(data);
	return `<section>
<h2>Zone by zone</h2>
<p class="sub">Names are registered in each of these zones, and what is accepted
may differ from one to another.</p>
<div class="wide"><table class="lines dots zones">
<colgroup><col class="name"><col class="size"><col class="day">${
	    valueColumns(columns)}</colgroup>
<thead>${overColumns(columns.length, accepted, 3)}<tr><th scope="col">Zone</th><th
scope="col">Domains</th><th scope="col">Last read</th>${columns.map(([v]) =>
	    `<th scope="col" title="${esc(v.name)}"><a href="${valuePath(v)}"><span>${
	    valueLabel(v)}</span></a></th>`).join("")}</tr></thead>
<tbody>
${data.zones.map((z) => `<tr><th scope="row">${!isBelow(z.tld) ?
	    (sum && seen.has(z.tld) ? `<a href="#evidence">.${esc(z.tld)}</a>` :
	    `.${esc(z.tld)}`) : tldLink(z.tld)}</th><td class="n">${
	    z.delegations === null ? "" : count(z.delegations)}<td>${
	    z.lastRead ?? ""}${columns.map(([v]) =>
	    `<td${isDenied(v) ? ` class="denied"` : ""}>${mark(seen.get(z.tld)
		?.has(v.which + v.value) ?? false, undefined, z.lastRead === null)}`)
	    .join("")}</tr>`).join("\n")}
</tbody></table></div>
<p class="key" aria-hidden="true"><span><i></i>Seen</span>
<span class="denied"><i></i>Seen, but would be denied</span>
<span><b></b>Not observed</span>
<span><span class="gap"></span>No information</span></p>
</section>
`;
}

// A row for the root zone, and one for each TLD on the page, with a dot for
// each value seen in it.
function dots(data: Data, asked: View): string {
	const sightings = [...data.root?.sightings ?? [], ...data.sightings];
	const { columns, accepted } = columnsFor(data, sightings);
	const seen = valuesIn(sightings);
	const zoned = valuesIn(sightings.filter((s) => !s.watched));
	const domains = new Set(inTlds(data.watched)
	    .filter((w) => w.spans.length > 0).map((w) => tldOf(w.zone!)));
	const watching = inTlds(data.watched).length > 0;
	const said = stands(data.statements);
	const id = (v: Value) => `${v.which[0]}${v.value}`;
	// A value with no column is nothing to sort by.
	const view = ["tld", "domains", ...columns.map(([v]) => id(v))]
	    .includes(asked.sort) ? asked :
	    { ...asked, sort: FIRST_VIEW.sort, other: FIRST_VIEW.other };
	const heading = (sort: string, label: string, title = "") => {
		const on = view.sort === sort;
		// Names are sorted upwards first, and everything else downwards.
		const up = (sort === "tld") !== view.other;
		return `<th scope="col" id="by-${sort}"${on ? ` aria-sort="${
		    up ? "ascending" : "descending"}"` : ""}${title === "" ? "" :
		    ` title="${esc(title)}"`}><a href="${viewPath({ ...view, sort,
		    other: on && !view.other, page: 1 })}"><span>${label}</span></a></th>`;
	};
	const head = heading("tld", "TLD") + heading("domains", "Domains") +
	    columns.map(([v]) => heading(id(v), valueLabel(v), v.name))
		.join("");

	// What each TLD is sorted by. Equal ones have the largest first.
	const column = columns.find(([v]) => id(v) === view.sort)?.[0];
	const size = (t: Tld) => t.delegations ?? 0;
	// Those seen come before those that a registry only says it accepts.
	const has = (t: Tld, v: Value) => (seen.get(t.tld)?.has(v.which + v.value) ?
	    2 : 0) + (said.get(t.tld)?.get(v.which + v.value) === "accepts" ? 1 : 0);
	const number = (t: Tld): number => view.sort === "domains" ? size(t) :
	    column === undefined ? 0 : has(t, column);
	const name = (a: Tld, b: Tld) => a.tld < b.tld ? -1 : 1;
	const way = view.other ? -1 : 1;
	// Those that we know nothing of come last, whichever way it is, except
	// that names are in order whatever we know. What a registry says is no
	// help with numbers from its zone.
	const numeric = view.sort === "domains";
	const blank = (t: Tld) => Number(view.sort !== "tld" && t.lastRead === null &&
	    (numeric || !(said.has(t.tld) || seen.has(t.tld))));
	const chosen = (t: Tld) => {
		const has = [...(t.lastRead === null ? [] : ["zone"]),
		    ...(domains.has(t.tld) ? ["domain"] : []),
		    ...(said.has(t.tld) ? ["registry"] : [])];
		return view.type.includes(typeOf(t.tld)) &&
		    (has.length === 0 ? ["none"] : has)
			.some((h) => view.info.includes(h));
	};
	// The root zone is sorted with the rest, though it is no TLD. It has no
	// name to look for.
	const root = view.name === "" && data.root !== null &&
	    chosen(data.root.zone) ? [data.root.zone] : [];
	const wanted = [...root, ...data.tlds.filter((t) => chosen(t) &&
	    t.tld.includes(view.name))];
	const sorted = wanted.sort((a, b) => blank(a) - blank(b) ||
	    way * (view.sort === "tld" ? name(a, b) : number(b) - number(a)) ||
	    size(b) - size(a) || name(a, b));
	const pages = Math.max(1, Math.ceil(sorted.length / PER_PAGE));
	const at = Math.min(view.page, pages);
	const shown = sorted.slice((at - 1) * PER_PAGE, at * PER_PAGE);
	const turn = (to: number, word: string, rel = "") =>
	    to < 1 || to > pages || to === at ? `<span>${word}</span>` :
	    `<a href="${viewPath({ ...view, page: to })}"${rel}>${word}</a>`;

	const rows = shown.map((t) => {
		const set = seen.get(t.tld);
		const empty = t.lastRead === null && !zoned.has(t.tld);
		return `<tr><th scope="row">${tldLink(t.tld)}</th><td class="n">${
		    t.delegations === null ? "" : count(t.delegations)}${columns.map(
		    ([v]) => {
			return `<td${isDenied(v) ? ` class="denied"` : ""}>${
			    mark(set?.has(v.which + v.value) ?? false,
			    said.get(t.tld)?.get(v.which + v.value), empty,
			    set?.has(v.which + v.value) && !zoned.get(t.tld)
				?.has(v.which + v.value))}`;
		    }).join("")}</tr>`;
	}).join("\n");
	if (sorted.length === 0)
		return `${filter(view, watching)}
<p>Nothing matched the filter.${view.name.includes("xn--") ? ` A name in its own
script has to be the whole name.` : ""}</p>`;
	return `${filter(view, watching)}
<div class="wide"><table class="lines dots">
<colgroup><col class="name"><col class="size">${valueColumns(columns)}</colgroup>
<thead>${overColumns(columns.length, accepted, 2)}<tr>${head}</tr></thead>
<tbody>
${rows}
</tbody></table></div>
<nav aria-label="Pages of TLDs">${turn(1, "First")}${turn(at - 1, "Previous",
	    ` rel="prev"`)}<p>${count((at - 1) * PER_PAGE + 1)} to ${
	    count((at - 1) * PER_PAGE + shown.length)} of ${
	    many(sorted.length, root.length === 0 ? "TLD" : "zone")}</p>${
	    turn(at + 1, "Next", ` rel="next"`)}${turn(pages, "Last")}</nav>
<p class="key" aria-hidden="true"><span><i></i>Seen</span>
${watching ? `<span><em></em>Seen in a domain that we watch</span>
` : ""}<span class="denied"><i></i>Seen, but would be denied</span>
<span><u></u>The registry says so</span>
<span><u><i></i></u>Both</span>
<span><s></s>The registry says no longer</span>
<span><s><i></i></s>Seen, but the registry says no longer</span>
<span><b></b>Not observed</span>
<span><span class="gap"></span>No information</span></p>`;
}

// A digest type's name, short enough for a narrow column.
const short = (v: Value): string => 
    v.name === "Unassigned" || PRIVATE_USE.has(v.value) ? String(v.value) :
    current(v.name).replace(/^GOST R /, "GOST ");

export function front(data: Data, view = FIRST_VIEW): string {
	const read = readTlds(data);
	const there = data.there;
	const of = there ?? read;
	const all = tally(data.sightings);
	const cell = (a: Value, d: Value) => {
		const t = all.get(`${a.value}-${d.value}`);
		const no = isDenied(a, d);
		return t === undefined ? NONE : `<a class="cell ${
		    no ? "denied " : ""}${shade(t.tlds, of)}" href="${pairPath(t)}" title="${
		    many(t.tlds, "TLD")}, first seen on ${inWords(t.first)}">${
		    esc(share(t.tlds, of))}<small>${count(t.tlds)}</small></a>`;
	};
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
here, however rare, and so is every other that we have seen. Last read on ${inWords(last!)}.</p>
${grid(data, cell)}
</section>
<section id="tlds">
<h2>TLD by TLD</h2>
<p class="sub">${filtered(view) ? "Only some of the TLDs, as chosen here." :
	    "Every TLD, whether we have its zone or not."} Follow a heading
to sort them by it, and again to turn them round. The list of every TLD is also <a
href="/ds/tlds.txt">in one piece, as text</a>.${data.watched.length === 0 ? "" :
	    ` A diamond is something seen in a <a href="${WATCHED_PATH}">domain that
we watch</a>, and not in the zone.`}</p>
${dots(data, view)}
</section>` });
}

// What a registry says that it accepts, in its own words.
function statement(data: Data, s: Statement): string {
	const chips = (title: string, list: Value[], stand: string) =>
	    list.length === 0 ? "" : `<p class="lab">${title}</p>
<ul class="chips">${list.map((v) => `<li${stand}>${stand === "" ? "<u></u>" :
	    ""}<a href="${valuePath(v)}"><strong>${v.value}</strong> ${
	    esc(v.name)}</a></li>`).join("\n")}</ul>
`;
	return said(data, s).map(({ title, stand, values }) => {
		const c = stand === "accepts" ? "" : stand === "refuses" ?
		    ` class="no"` : ` class="un"`;
		return `<h3>${esc(title)}</h3>
${chips("Algorithms", values.algorithms, c)}${
		    chips("Digest types", values.digests, c)}`;
	}).join("") + `<h3>Source</h3>
<p class="src"><strong>${KINDS[s.kind]}</strong> from ${esc(s.by)}: <a href="${esc(s.url)}">${esc(s.title)
	    }</a>${esc(whereSaid(s))}</p>
<blockquote><p${s.lang === undefined ? "" : ` lang="${esc(s.lang)}"`}>${
	    esc(s.quotation)}</p>${s.translation === undefined ? "" :
	    `<p>${esc(s.translation)} (Our translation.)</p>`}</blockquote>`;
}

// The columns that say when a pair was seen in a zone, and the proof.
const EVIDENCE = `<th scope="col">First seen</th><th scope="col">Last seen</th><th
scope="col" class="num">Delegations then</th><th scope="col">Signed answer from
the DNS</th>`;
const evidenceOf = (s: Sighting, p: ProofRow | undefined, watched?: string):
    string => `<td>${inWords(s.first)}</td><td>${inWords(s.last)
    }</td><td class="num">${s.watched ? `${many(s.delegations, "domain")
	} that we watch` : count(s.delegations)}</td><td>${
    watched !== undefined ? `<a href="${esc(watched)}">Proof</a>` :
    p === undefined ? "No proof yet" :
    `<a href="${esc(proofPath(s.tld, key(s)))}">Proof</a> of ${
	inWords(new Date(p.lastAt).toISOString().slice(0, 10))
	}${p.lastVerdict === "valid" ? "" : ", unsupported"}`}</td>`;

export function oneTld(data: Data, t: Tld, proofs: ProofRow[]): string {
	const found = new Map(data.sightings.map((s) => [key(s), s]));
	const own = data.byZone.filter((s) => s.tld === t.tld);
	const proved = new Map(proofs.filter((p) => p.tld === t.tld)
	    .map((p) => [key(p), p]));
	const summed = isSum(data);
	const { registries } = data;
	const cell = (a: Value, d: Value) => {
		const k = `${a.value}-${d.value}`;
		const s = found.get(k);
		const no = isDenied(a, d);
		if (s === undefined)
			return t.lastRead === null ? GAP : NOT_OBSERVED;
		const p = proofIn(data, proofs, s);
		const inside = s.current ?
		    `Seen<small>${s.watched ? many(s.delegations, "domain") :
			rough(s.delegations)}</small>` :
		    `Seen<small class="full">until ${inWords(s.last)}</small>`;
		return `<a class="cell ${no ? "denied " : ""}${s.current ? "s6" : "old"}" href="${
		    esc(s.watched ? watchedProofIn(data, s) ?? pairPath(s) :
			p !== undefined ? proofPath(p.tld, k) :
			own.some((o) => key(o) === k) ? `#p${k}` : pairPath(s))
		    }" title="${s.watched ? many(s.delegations, "domain") :
			many(s.delegations, "delegation")} on ${
		    inWords(s.last)}">${inside}</a>`;
	};
	const offer = offerOf(t);
	const distinct = (f: (s: Sighting) => number) =>
	    new Set(data.sightings.map(f)).size;
	const evidence = own.map((s) => {
		const p = proved.get(key(s));
		return `<tr id="p${key(s)}"><th scope="row"><a href="${
		    pairPath(s)}">${esc(pairName(
		    registries.value("algorithms", s.algorithm),
		    registries.value("digests", s.digestType)))}</a></th>${
		    evidenceOf(s, p)}</tr>`;
	}).join("\n");
	const stated = data.statements.map((s) => `<section class="said">
<h2>${esc(headed(s)[0])}</h2>
<p class="sub">${esc(headed(s)[1])}</p>
${statement(data, s)}
</section>
`).join("");
	const watched = data.watched.filter((w) => w.spans.length > 0);
	const inDomains = watched.length === 0 ? "" : `<section>
<h2>Seen in ${watched.length === 1 ? "one domain" :
	    `${count(watched.length)} domains`} that we watch</h2>
<p class="sub">${esc(seenInWords(t.tld, watched.length))}</p>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Domain</th><th
scope="col">Algorithm and digest type</th><th scope="col">First seen</th><th
scope="col">Last seen</th><th scope="col">Signed answer from the DNS</th></tr></thead>
<tbody>
${watched.flatMap((w) => w.spans.map((s, i) => `<tr><th scope="row">${i > 0 ? "" :
	    `<a href="${WATCHED_PATH}">${esc(w.domain)}</a>${ours(w)}<small>${
	    esc(WAYS[w.how])}</small>`}</th><td><a href="${pairPath(s)}">${esc(pairName(
	    registries.value("algorithms", s.algorithm),
	    registries.value("digests", s.digestType)))}</a></td><td>${
	    inWords(s.first)}</td><td>${inWords(s.last)}</td><td><a href="${
	    esc(watchedProof(w.domain, s))}">Proof</a></td></tr>`)).join("\n")}
</tbody></table></div>
</section>
`;
	const numbers = `<section>
${t.lastRead === null ? "" : `<p class="sub">Numbers are delegations with
each pair when the ${summed ? `zones were last read, added up. Follow one to a
proof.` : `zone was last read. Follow one to its proof.`}</p>`}
${grid(data, cell)}
</section>
`;
	// All that we have seen, if we have no zone, is above what we ask for.
	const only = noData(t) && data.sightings.length > 0;
	return page({ title: `${zoneName(t.tld)} on tldparams`, path: zonePath(t.tld),
	    names: watched.length > 0,
	    fresh: data.fresh, body: `<div class="title"><h1>${esc(zoneName(t.tld))}</h1>
<p>${isBelow(t.tld) ? `Below <a href="${
	    esc(zonePath(tldOf(t.tld)))}">${esc(zoneName(tldOf(t.tld)))}</a>. ` : ""}${data.sightings.length === 0 ? "" : `${many(distinct((s) => s.algorithm),
	    "algorithm")} and ${many(distinct((s) => s.digestType),
	    "digest type")} seen${data.sightings.every((s) => s.watched) ?
	    `, in ${watched.length === 1 ? "a domain" : "domains"} that we watch` :
	    ""}. `}${esc(state(data).join(" "))}${
	    t.delegations === null ? "" : ` ${summed ? "They" : "It"} had ${many(t.delegations,
	    "delegation")}, ${count(t.signed ?? 0)} of them signed.`}</p>${offer === null ? "" : `
<p>${esc(offerWords(offer)).replace(esc(offer.by),
	    `<a href="${esc(offer.offered)}">${esc(offer.by)}</a>`)}</p>`}</div>
${noData(t) ? `${only ? inDomains + numbers : ""}${stated}<section class="invite">
<h2>Do you run ${esc(zoneName(t.tld))}?</h2>
${invitation(t.tld).map((p) => `<p>${esc(p)}</p>`).join("\n")}
<p><a class="button" href="/contribute">How to contribute</a></p>
<p><a href="mailto:${CONTACT}?subject=${
	    encodeURIComponent(`Zone data for ${zoneName(t.tld)}`)}">Write to Joe</a>
${CONTACT}</p>
</section>
` : ""}${data.zones.length > 1 ? zoneTable(data) : ""}${
	    only || (t.lastRead === null && data.statements.length > 0) ? "" :
	    numbers}${noData(t) ? "" : stated + inDomains}${own.length === 0 ? "" : `<section id="evidence">
<h2>Evidence${summed ? ` in the zone .${esc(t.tld)} itself` : ""}</h2>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Algorithm and
digest type</th>${EVIDENCE}</tr></thead><tbody>
${evidence}
</tbody></table></div>
</section>`}
<section class="folds">${fold(TERMS)}</section>` });
}

// One algorithm with one digest type: where it is seen, and the proof.
export function onePair(data: Data, p: Pair, proofs: Map<string, ProofRow>):
    string {
	const a = data.registries.value("algorithms", p.algorithm);
	const d = data.registries.value("digests", p.digestType);
	const seen = whereSeen(data, p);
	const reverse = whereReverse(data, p);
	const value = (v: Value, what: string) => `<li><a href="${valuePath(v)
	    }">${what} ${v.value}, ${esc(v.name)}</a>: ${levelWords(v)}</li>`;
	return page({ title: `${pairName(a, d)}, on tldparams`,
	    path: pairPath(p), fresh: data.fresh, body: `<div class="title"><h1
class="small">Algorithm ${a.value} with digest type ${d.value}</h1>
<p>${esc(seenWords(data, p))} The ${
	    RULES_LINK} ${esc(ruling(data, p))}</p></div>
<section>
<ul>
${value(a, "Algorithm")}
${value(d, "Digest type")}
</ul>
</section>
${seen.length === 0 ? "" : `<section>
<h2>Where it is seen</h2>
<p class="sub">Each proof is a signed answer from the DNS, with one domain name
that has this pair.</p>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Zone</th>${
	    EVIDENCE}</tr></thead><tbody>
${seen.map((s) => `<tr><th scope="row">${tldLink(s.tld)}</th>${
	    evidenceOf(s, proofs.get(s.tld), !s.watched ? undefined :
		watchedProofIn(data, p, s.tld))}</tr>`).join("\n")}
</tbody></table></div>
</section>`}${reverse.length === 0 ? "" : `<section>
<h2>Reverse zones</h2>
<p class="sub">${esc(REVERSE_WORDS)}</p>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Zone</th><th
scope="col">Run by</th><th scope="col">First seen</th><th scope="col">Last
seen</th><th scope="col">Signed answer from the DNS</th></tr></thead><tbody>
${reverse.map((s) => `<tr><th scope="row">${esc(s.tld)}</th><td>${esc(s.runBy)
	    }</td><td>${inWords(s.first)}</td><td>${inWords(s.last)}</td><td><a
href="${esc(watchedProofIn(data, p, s.tld)!)}">Proof</a></td></tr>`).join("\n")}
</tbody></table></div>
</section>`}` });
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
	const there = data.there;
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
${(["accepts", "refuses"] as const).map((stand) => {
		const tlds = speakOf(data, v, stand);
		return tlds.length === 0 ? "" : `<p class="sub">${
		    stand === "accepts" ? "Registries that say they accept it" :
		    "Registries that say they no longer accept it for new keys"
		    }: ${tlds.map(tldLink).join(", ")}.</p>\n`;
	    }).join("")}${rows.size === 0 ? "<p>Not observed.</p>" : `<div class="wide"><table
class="lines"><thead><tr><th scope="col">TLD</th>${columns.map((o) =>
	    `<th scope="col"><a href="${pairPath(isAlgorithm ?
		{ algorithm: v.value, digestType: o.value } :
		{ algorithm: o.value, digestType: v.value })}">${
	    isAlgorithm ? "With" : "With algorithm"} ${
	    o.value} ${esc(o.name)}</a></th>`).join("")}</tr></thead><tbody>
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
    latest: Stored, watched = false): string {
	const { registries } = data;
	const name = pairName(registries.value("algorithms", p.algorithm),
	    registries.value("digests", p.digestType));
	const path = watched ? watchedProof(tld, p) : proofPath(tld, key(p));
	const what = watched ? tld : zoneName(tld);
	const shown = (s: Stored, title: string, which: string) => `<section>
<div class="pair"><h2>${title}: ${atTime(s.at)}</h2><a
  href="${path}/${which}.json">Every answer, as received</a></div>
<p class="sub">${esc(fromWhom(s.server, s.zone))} said that ${esc(s.name)} has this DS
record. ${s.verdict === "valid" ? `The answer validated from the root
zone&#8217;s keys.` : `A signature on the way has an algorithm that we cannot
check, so we do not know that the answer is valid.`}</p>
<pre>${esc(s.records.join("\n"))}</pre>
</section>`;
	const same = first.at === latest.at;
	return page({ title: `${what}: ${name}, on tldparams`, path, names: true,
	    json: false, body: `<div class="title"><h1 class="small">${
	    watched ? `<a href="${WATCHED_PATH}">${esc(tld)}</a>` : tldLink(tld)}: ${
	    esc(name)}</h1></div>
<p class="notice">${esc(latest.notice)}</p>
${shown(latest, same ? "Proof" : "Latest proof", "latest")}
${same ? "" : shown(first, "First proof", "first")}
<section class="folds">${fold(PROOFS)}</section>` });
}

// Whether a domain that we watch is our own.
const ours = (w: Watched): string => w.ours ?
    ` <span class="ours">ours</span>` : "";

const DAY = 86_400_000;
const LANE = 30;
// Which colour a bar has.
type Kind = "pq18" | "pq19" | "usual" | "no";

// The domains that we watch over time, each with a bar for each pair, as far
// back as we have looked. Widths are shares of the column, and the words in it
// keep their size on a narrow screen.
export function domains(data: Data): string {
	const { registries, watched } = data;
	const at = (day: string) => Date.parse(day) / DAY;
	const looked = watched.filter((w) => w.firstLooked !== null);
	const last = Math.max(...looked.map((w) => at(w.lastLooked!)));
	// At least four weeks, so that a new one does not fill it.
	const first = Math.min(last - 27, ...looked.map((w) => at(w.firstLooked!)));
	const days = last - first + 1;
	const x = (day: number) => `${(100 * (day - first) / days).toFixed(2)}%`;
	const day = (n: number) => inWords(new Date(n * DAY).toISOString()
	    .slice(0, 10));
	const kind = (p: Pair): Kind => registries.denies(p).length > 0 ? "no" :
	    p.algorithm === 18 ? "pq18" : p.algorithm === 19 ? "pq19" : "usual";
	const used = new Set(watched.flatMap((w) => w.spans.map(kind)));
	const name = (n: number) => registries.value("algorithms", n).name;
	const KEY: [Kind, string][] = [["pq18", name(18)], ["pq19", name(19)],
	    ["usual", "Traditional or private-use"], ["no", "Would be denied"]];
	const strip = (w: Watched) => {
		if (w.firstLooked === null)
			return "Not looked up yet.";
		// Each bar goes in the first lane that is free.
		const lanes: number[] = [];
		const bars = w.spans.map((s) => {
			const [a, b] = [at(s.first), at(s.last) + 1];
			let lane = lanes.findIndex((end) => end <= a);
			if (lane < 0)
				lane = lanes.length;
			lanes[lane] = b;
			const y = lane * LANE;
			const title = `${pairName(registries.value("algorithms",
			    s.algorithm), registries.value("digests",
			    s.digestType))}, ${inWords(s.first)} to ${
			    inWords(s.last)}`;
			return `<a href="${esc(watchedProof(w.domain, s))}" aria-label="${
			    esc(title)}"><title>${esc(title)}</title><rect class="${
			    kind(s)}" x="${x(a)}" y="${y + 1}" width="${
			    (100 * (b - a) / days).toFixed(2)}%" height="${LANE - 2
			    }" rx="4"/>${(b - a) / days < 0.1 ? "" :
			    `<text class="on-${kind(s)}" x="${x((a + b) / 2)
			    }" y="${y + 20}">${s.algorithm}/${s.digestType
			    }</text>`}</a>`;
		});
		const h = Math.max(1, lanes.length) * LANE;
		return `<svg width="100%" height="${h}"><line x1="${
		    x(at(w.firstLooked))}" x2="${x(at(w.lastLooked!) + 1)
		    }" y1="${h / 2}" y2="${h / 2}"/>${bars.join("")}</svg>`;
	};
	return page({ title: "Domains that tldparams watches", path: WATCHED_PATH,
	    names: true, fresh: data.fresh, body: `<div class="title"><h1
class="small">Domains we watch</h1><p>${watched.length === 0 ?
	    "There are none yet." : WATCHED_WORDS}</p></div>
${watched.length === 0 ? `<p><a class="button" href="/contribute">How to
contribute</a></p>` : `<section>
<table class="lines watch"><thead><tr><th scope="col">Domain</th><th scope="col">${
	    looked.length === 0 ? "" : `<span>${day(first)}</span><span>${
	    day(last)}</span>`}</th></tr></thead><tbody>
${watched.map((w) => `<tr><th scope="row">${w.source === undefined ? esc(w.domain) :
	    `<a href="${esc(w.source)}">${esc(w.domain)}</a>`}${ours(w)}<small>${
	    w.zone === null || w.runBy !== null ? esc(whereIn(w)) :
	    `<a href="${esc(zonePath(w.zone))}">${esc(whereIn(w))}</a>`}. ${esc(WAYS[w.how])}.${
	    esc(credit(w))}</small></th><td>${strip(w)}</td></tr>`)
	    .join("\n")}
</tbody></table>
<p class="key watch">${KEY.filter(([k]) => used.has(k)).map(([k, words]) =>
	    `<span><svg width="14" height="14"><rect class="${k
	    }" width="14" height="14" rx="3"/></svg>${esc(words)}</span>`).join("\n")}</p>
</section>`}` });
}

// Our own words, so an address in them is one to follow, and marks are marks.
const followed = (text: string): string => esc(text).replace(
    /https:[^ ,]+(?<![.:])/g, (url) => `<a href="${url}">${
    url.split("/").at(-1) || url}</a>`)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

export function contribute(): string {
	return page({ title: "How to contribute to tldparams",
	    path: "/contribute", json: false,
	    body: `<div class="title"><h1 class="small">How to contribute</h1></div>
<section class="prose">
${CONTRIBUTE.map(({ title, parts }) => `<h2>${esc(title)}</h2>${parts.map((p) =>
	    typeof p === "string" ? `<p>${followed(p)}</p>` :
	    `<pre>${esc(p.code)}</pre>`).join("\n")}`).join("\n")}
<h2>Write to us</h2><p><a href="mailto:${CONTACT}">${CONTACT}</a></p>
</section>` });
}

export function status(s: Status): string {
	const link = ({ zone, watched }: Problem, name: string) =>
	    // CZDS has no page here.
	    zone === null ? esc(name) :
	    `<a href="${esc(watched ? WATCHED_PATH : zonePath(zone))}">${esc(name)}</a>`;
	return page({ title: "Status of tldparams", path: "/status",
	    body: `<div class="title"><h1 class="small">Status</h1></div>
<section><p class="sub">${esc(summary(s))} ${esc(lastList(s))}</p>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Zones</th>
<th scope="col" class="num">Expected</th><th scope="col" class="num">Collected</th>
</tr></thead><tbody>${s.parts.map((p) => `<tr><th scope="row">${partName(p)
	    }</th><td class="num">${count(p.expected)}</td><td class="num">${
	    count(p.collected)}</td></tr>`).join("\n")}</tbody></table></div></section>
${s.problems.length === 0 ? "" : `<section><h2>Not working</h2>
<p class="sub">The newest problem is first.</p>
<div class="wide"><table class="lines"><thead><tr><th scope="col">Zone</th>
<th scope="col">Last worked</th><th scope="col">What we know</th></tr></thead>
<tbody>${s.problems.map((p) => `<tr><th scope="row">${
	    link(p, problemName(p, zoneName))}</th><td>${p.worked === null ?
	    "Never" : inWords(p.worked)}</td><td>${esc(p.detail)}</td></tr>`)
	    .join("\n")}</tbody></table></div></section>`}` });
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
