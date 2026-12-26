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
 * The words that the pages and their text twins share: days, shares, what
 * is known of a TLD's zone, why a pair would be denied, and the method.
 */

import { RESOLVER } from "./proof.ts";
import { ROOT, TRANSFERS, type Transfer } from "./transfers.ts";
import type { Data, Pair, Sighting, Tld, Value } from "./data.ts";
import type { Reason, Which } from "./iana.ts";
import type { Stand, Statement } from "./statements.ts";

export const SITE = "https://tldparams.org";
export const SOURCE = "https://github.com/strandkip/matuku";
export const DRAFT_NAME = "draft-jabley-regext-allowable-dnssec-parameters";
export const DRAFT = `https://datatracker.ietf.org/doc/${DRAFT_NAME}/`;
export const LICENCE = "https://creativecommons.org/licenses/by/4.0/";

// The post-quantum algorithms, a term of RFC 9794. IANA's registry does not
// say which they are.
export const POST_QUANTUM = new Set([18, 19]);
// PRIVATEDNS and PRIVATEOID (RFC 4034, appendix A.1.1), which could be of
// either kind. The same two numbers are for private use as digest types (RFC
// 9904).
export const PRIVATE_USE = new Set([253, 254]);

const MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

// A day, YYYY-MM-DD, in words.
export function inWords(day: string): string {
	const [y, m, d] = day.split("-").map(Number);
	return `${d} ${MONTHS[m! - 1]} ${y}`;
}

export function atTime(ms: number): string {
	const s = new Date(ms).toISOString();
	return `${inWords(s.slice(0, 10))}, ${s.slice(11, 16)} UTC`;
}

export function count(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+$)/g, ",");
}

// A number short enough for a small box: 950, 3.1 k, 48 k, 2.1 M.
export function rough(n: number): string {
	for (const [size, unit] of [[1e6, "M"], [1e3, "k"]] as const) {
		// 999,950 and more would be written as 1,000 k.
		if (n < size * (size === 1e6 ? 0.9995 : 1))
			continue;
		const x = n / size;
		return `${x < 9.95 ? x.toFixed(1) : count(Math.round(x))} ${unit}`;
	}
	return String(n);
}

export function many(n: number, one: string, more = `${one}s`): string {
	return `${count(n)} ${n === 1 ? one : more}`;
}

// A share, as a whole per cent. The rarest pairs matter as much as any, and
// one never becomes 0%, nor all but one 100%.
export function share(n: number, of: number): string {
	if (n * 100 < of)
		return "<1%";
	return `${n === of ? 100 : Math.min(99, Math.round(100 * n / of))}%`;
}

export const kindOf = (v: Value): string =>
    v.which === "algorithms" ? "algorithm" : "digest type";

export const pairName = (algorithm: Value, digest: Value): string =>
    `${algorithm.value} ${algorithm.name} with ${digest.name}`;

const REASONS: Record<Reason, (v: Value) => string> = {
	"not-for-zone-signing": (v) =>
	    `${kindOf(v)} ${v.value} is not marked for zone signing`,
	"must-not-validate": (v) =>
	    `${kindOf(v)} ${v.value} MUST NOT be used for validation`,
	"must-not-delegate": (v) =>
	    `${kindOf(v)} ${v.value} MUST NOT be used for delegation`,
	"no-level": (v) =>
	    `${kindOf(v)} ${v.value} has no requirement level`,
};

export function why(denied: Value[]): string {
	return denied.flatMap((v) => v.deny.map((r) => REASONS[r](v)))
	    .join("; ");
}

// What IANA says of a value's use, as facts.
export function levels(v: Value): [string, string | null][] {
	return [[v.which === "algorithms" ? "signing" : "delegation", v.use],
	    ["validation", v.validate]];
}

// Whether we have no way to read a TLD's zone, and never have had.
export const noData = (t: Tld): boolean => t.lastOffered === null &&
    t.lastTried === null;

// What a TLD's page asks of its registry, if we have no zone data.
// Joe chose this address for it (25 December 2026).
export const CONTACT = "jabley@strandkip.nl";
export const invitation = (tld: string): string[] => [
    `If you run .${tld}, please help us to fill in this page. A zone ` +
    "transfer (AXFR) would be ideal, with a TSIG key if you like, so that we " +
    "can read the zone once a day. We keep only totals and, for each pair of " +
    "algorithm and digest type, the name of one domain that proves it.",
    "If you cannot share the zone, we would still like to hear from you: " +
    "how many delegations have each pair, or which ones you accept."];

// What a registry's statement says of the values, as titles and lists. What it
// does not mention, of those that the proposed rules would accept, is a list
// too: we read nothing into it, but it is worth seeing.
export function said(data: Data, s: Statement):
    { title: string; stand: Stand | null; values: Record<Which, Value[]> }[] {
	const { registries } = data;
	const lists = (of: (which: Which) => Value[]) => ({
	    algorithms: of("algorithms"), digests: of("digests") });
	const since = s.refuses?.since;
	return [
		{ title: "Accepted for new keys", stand: "accepts" as const,
		    values: lists((w) => s.accepts[w]
			.map((v) => registries.value(w, v))) },
		{ title: "No longer accepted for new keys" + (since === undefined ?
		    "" : `, since ${inWords(since)}`), stand: "refuses" as const,
		    values: lists((w) => (s.refuses?.[w] ?? [])
			.map((v) => registries.value(w, v))) },
		{ title: "Not mentioned", stand: null,
		    values: lists((w) => registries.accepted(w).filter((v) =>
			!s.accepts[w].includes(v.value) &&
			!s.refuses?.[w].includes(v.value))) },
	].filter((g) => g.values.algorithms.length + g.values.digests.length > 0);
}

// Where a statement is, after its title.
export const whereSaid = (s: Statement): string =>
    [s.section, ...(s.language === undefined ? [] : [`in ${s.language}`])]
	.filter((x) => x !== undefined).map((x) => `, ${x}`).join("") + "." +
    (s.dated === undefined ? "" : ` Dated ${inWords(s.dated)}.`) +
    ` We last checked it on ${inWords(s.checked)}.`;

// Registries that speak of a value, as the TLDs they speak for.
export const speakOf = (data: Data, v: Value, stand: Stand): string[] =>
    [...new Set(data.statements.filter((s) =>
	s[stand]?.[v.which].includes(v.value)).flatMap((s) => s.tlds))].sort();

// What is known of a TLD's zone, in sentences.
export function zoneState(t: Tld, asked: string | null): string[] {
	const said: string[] = [];
	if (noData(t))
		said.push("We have no zone data for it: CZDS has never offered " +
		    "us its zone, and we have no other way to read it.");
	else if (t.lastRead === null)
		said.push("Its zone has not been read yet.");
	else
		said.push(`Zone last read on ${inWords(t.lastRead)}.`);
	if (t.lastTried !== null && t.why !== null)
		said.push(`On ${inWords(t.lastTried)} it could not be read.`);
	if (asked !== null && t.source === "czds" && t.lastOffered !== null &&
	    t.lastOffered < asked)
		said.push("CZDS has not offered it to us since " +
		    `${inWords(t.lastOffered)}.`);
	return said;
}

// The registry's offer of a zone that we read by transfer, whose licence may
// want it to be credited.
export const offerOf = (t: Tld): Transfer | null => t.source !== "axfr" ?
    null : TRANSFERS.find((x) => x.zone === t.tld) ?? null;

export const offerWords = (x: Transfer): string =>
    "We read it by a zone transfer, which " + x.by + " offers" +
    (x.licence === undefined ? "" : `, under ${x.licence}`) + ".";

// What to call a zone, and where its page and its proofs are.
export const zoneName = (tld: string): string =>
    tld === ROOT ? "The root zone" : `.${tld}`;
export const zonePath = (tld: string): string =>
    tld === ROOT ? "/ds/root" : `/ds/tld/${tld}`;
export const pairPath = (p: Pair): string =>
    `/ds/pair/${p.algorithm}-${p.digestType}`;

// Where a pair is seen, those with most of it first. The root zone is there if
// it has it, and is not a TLD.
export const whereSeen = (data: Data, p: Pair): Sighting[] =>
    [...data.root?.sightings ?? [], ...data.sightings]
	.filter((s) => s.algorithm === p.algorithm &&
	    s.digestType === p.digestType)
	.sort((a, b) => b.delegations - a.delegations ||
	    (a.tld < b.tld ? -1 : 1));

// What the proposed rules would have a registry do with a pair.
export const ruling = (data: Data, p: Pair): string => {
	const denied = data.registries.denies(p);
	return denied.length === 0 ? "would have registries accept it." :
	    `would have registries deny it: ${why(denied)}.`;
};

// In how many TLDs a pair is seen.
export function seenWords(data: Data, seen: Sighting[]): string {
	const read = readTlds(data);
	const n = seen.filter((s) => s.tld !== ROOT).length;
	return `Seen in ${count(n)} of ${data.there === null ?
	    `the ${many(read, "TLD")} read` : `the ${many(data.there, "TLD")
	    }, of which we have read ${count(read)}`}${
	    n < seen.length ? ", and in the root zone" : ""}.`;
}

export const proofPath = (tld: string, pair: string): string =>
    tld === ROOT ? `/ds/root/proof/${pair}` : `/ds/proof/${tld}/${pair}`;

// Whether a pair was in the zone when it was last read.
export const isCurrent = (s: Sighting, t: Tld): boolean =>
    s.last === t.lastRead;

export interface Tally extends Pair {
	tlds: number;
	// The first day it was seen anywhere.
	first: string;
}

// In how many TLDs each pair has been seen.
export function tally(sightings: Sighting[]): Map<string, Tally> {
	const all = new Map<string, Tally>();
	for (const s of sightings) {
		const k = `${s.algorithm}-${s.digestType}`;
		const t = all.get(k);
		if (t === undefined)
			all.set(k, { algorithm: s.algorithm,
			    digestType: s.digestType, tlds: 1, first: s.first });
		else {
			t.tlds++;
			if (s.first < t.first)
				t.first = s.first;
		}
	}
	return all;
}

// The TLDs in which a value has been seen, each with the first day.
export function seenIn(sightings: Sighting[], v: Value): [string, string][] {
	const found = new Map<string, string>();
	for (const s of sightings) {
		if ((v.which === "algorithms" ? s.algorithm : s.digestType) !==
		    v.value)
			continue;
		const first = found.get(s.tld);
		if (first === undefined || s.first < first)
			found.set(s.tld, s.first);
	}
	return [...found].sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 :
	    a[0] < b[0] ? -1 : 1);
}

export const readTlds = (data: Data): number =>
    data.tlds.filter((t) => t.lastRead !== null).length;

// Where an answer came from.
export const fromWhom = (server: string): string => server === RESOLVER ?
    `The public resolver ${server}` : `The TLD's own server at ${server}`;

export type Passage = [string, string];

export const SEEN: Passage = ["What \u201cseen\u201d means",
    "A delegation in the TLD\u2019s zone had a DS record with that " +
    "algorithm and digest type, on at least one day that we read it. That " +
    "shows that the registry publishes it, not that it would accept a new " +
    "one today. \u201cNot observed\u201d does not mean \u201cnot " +
    "supported\u201d."];

export const RULES: Passage = ["What the proposed rules would accept and deny",
    `The proposed rules are those of section 5.2 of ${DRAFT_NAME}. By ` +
    "them, a registry should accept an algorithm if the IANA registry shows " +
    "it to be allowed for zone signing and does not say that it MUST NOT be " +
    "used for validation. A registry should accept a digest type if IANA " +
    "gives it a requirement level for both delegation and validation, and " +
    "neither is MUST NOT. Records in the IANA registries are refreshed when " +
    "zone data is retrieved, so what we show should be current guidance."];

export const SOURCES: Passage = ["Where the data comes from",
    "Once a day we read each zone that ICANN\u2019s Centralized Zone Data " +
    "Service (CZDS) offers us, keep the totals, and extract an example " +
    "domain name for each (algorithm, digest type, TLD) that we " +
    "subsequently look up in the DNS for the proof. Our access to zone data " +
    "through CZDS comes and goes over time. A TLD whose zone we have never " +
    "read shows as \u201cno information\u201d, unless its registry has said " +
    "what it accepts. Most country-code TLDs are " +
    "not in CZDS. Some registries offer their zones by zone transfer, and we " +
    "read those once a day too: each one\u2019s page says so. The root zone is " +
    "one of them, but it is not counted as a TLD. IANA\u2019s list says " +
    "which TLDs there are."];

export const STATED: Passage = ["What a registry says",
    "Some registries say which algorithms and digest types they accept, in " +
    "their documentation or in public messages. We show that apart from what " +
    "we have seen, with a link and a quotation, and it is never counted in a " +
    "total or a share. A registry\u2019s list of algorithms and its list of " +
    "digest types say nothing of which pairs it accepts, so neither do we."];

export const PROOFS: Passage = ["What a proof is",
    "For each (algorithm, digest type) pair seen in a TLD, we ask one of " +
    "the TLD\u2019s own servers for the SOA record of one domain name that " +
    "has it, as a resolver might. The server answers with a referral, which " +
    "has the signed DS records, and we validate those from the root " +
    "zone\u2019s keys. A server that also has the domain\u2019s own zone " +
    "gives no referral, so we ask it for the DS records. A Worker at " +
    "Cloudflare cannot reach some servers, and then we ask a public resolver " +
    "for the DS records, and the proof says so. We keep the first proof and " +
    "the latest, each with every answer needed to validate it again, so " +
    "nobody has to trust us or CZDS. A pair has no proof if the DS had gone " +
    "by the time we asked, or if no answer validated. " +
    "\u201cUnsupported\u201d means that a signature on the way has an " +
    "algorithm that we cannot check."];

export const TERMS: Passage = ["Terms",
    "Visualisations, analysis and totals are under CC BY 4.0: credit " +
    "tldparams.org. The proofs are not, since they name domains: they may " +
    "not be used for marketing or solicitation."];

export const METHOD: Passage[] = [SEEN, STATED, RULES, SOURCES, PROOFS,
    TERMS];
