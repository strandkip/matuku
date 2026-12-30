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
 * The pages as plain text, and as JSON.
 */

import { key, type Data, type Pair, type ProofRow, type Sighting, type Tld,
    type Value, type Watched } from "./data.ts";
import type { Stored } from "./site.ts";
import { headed } from "./statements.ts";
import { lastList, partName, problemName, summary, type Status } from "./status.ts";
import { atTime, CONTACT, CONTRIBUTE, count, DRAFT, fromWhom, invitation, inWords, kindOf,
    KINDS, levels, LICENCE, many, METHOD, noData, isSum, offerOf, offerWords, pairName, pairPath, PRIVATE_USE,
    proofIn, proofPath, readTlds, state, ruling, said, seenWords, unmarked,
    SITE, speakOf, tally, seenInWords, WATCHED_PATH, WATCHED_TERMS,
    watchedProof, watchedProofIn, wayIn, whereReverse, whereSaid, whereSeen, REVERSE_WORDS, why, zoneName, zonePath } from "./words.ts";

// Columns lined up, the first to the left and the others too, with no
// blanks at the ends of lines.
function table(rows: string[][]): string {
	const widths = rows[0]!.map((_, i) =>
	    Math.max(...rows.map((r) => r[i]!.length)));
	return rows.map((r) => r.map((c, i) => c.padEnd(widths[i]!)).join("  ")
	    .trimEnd()).join("\n") + "\n";
}

function wrap(text: string): string {
	const lines = [""];
	for (const word of text.split(" ")) {
		const line = lines.at(-1)!;
		if (line !== "" && line.length + 1 + word.length > 72)
			lines.push(word);
		else
			lines[lines.length - 1] = line === "" ? word :
			    `${line} ${word}`;
	}
	return lines.join("\n") + "\n";
}

const verdict = (data: Data, p: Pair): string => {
	const denied = data.registries.denies(p);
	return denied.length === 0 ? "accept" : `deny: ${why(denied)}`;
};

const names = (data: Data, p: Pair): string[] => [String(p.algorithm),
    data.registries.value("algorithms", p.algorithm).name,
    String(p.digestType), data.registries.value("digests", p.digestType).name];

const TERMS_LINE = `CC BY 4.0, ${LICENCE}\n`;

export function front(data: Data): string {
	const there = data.there;
	const pairs = [...tally(data.sightings).values()].sort((a, b) =>
	    a.algorithm - b.algorithm || a.digestType - b.digestType);
	return `DS parameters across the TLDs\n${SITE}/\n\n` + wrap(
	    `The ${many(readTlds(data), "TLD")} whose zones we have read` +
	    `${there === null ? "" : `, of ${count(there)}`}, and in ` +
	    "how many of them each pair of algorithm and digest type is seen; " +
	    "and whether the proposed rules would have registries accept it. " +
	    "Method: " +
	    `${SITE}/method.txt`) + "\n" + table([["ALG", "NAME", "DIGEST",
	    "NAME", "TLDS", "FIRST", "PROPOSED"], ...pairs.map((p) =>
		[...names(data, p), String(p.tlds), p.first, verdict(data, p)])]) +
	    "\nTo be accepted, but not observed anywhere:\n" +
	    [...data.registries.accepted("algorithms"),
		...data.registries.accepted("digests")].filter((v) =>
		!data.sightings.some((s) => (v.which === "algorithms" ?
		    s.algorithm : s.digestType) === v.value))
		.map((v) => `  ${kindOf(v)} ${v.value} ${v.name}\n`).join("") +
	    `\nThe proposed rules: ${DRAFT}\n` +
	    `One TLD: ${SITE}/ds/tld/com.txt\n${TERMS_LINE}`;
}

export function everyTld(data: Data): string {
	const list = (s: number[]) => [...new Set(s)].sort((a, b) => a - b)
	    .join(",") || "-";
	const seen = new Map<string, Sighting[]>();
	for (const s of [...data.root?.sightings ?? [], ...data.sightings])
		seen.set(s.tld, [...seen.get(s.tld) ?? [], s]);
	const stated = data.statements.filter((s) => s.kind !== "software");
	return `All TLDs, and what we have seen in each\n\n` + table([["TLD",
	    "LAST READ", "DELEGATIONS", "SIGNED", "ALGORITHMS", "DIGEST TYPES"],
	    ...[...data.root === null ? [] : [data.root.zone],
		...data.tlds].map((t) => {
		const s = seen.get(t.tld) ?? [];
		return [t.tld, t.lastRead ?? "never",
		    String(t.delegations ?? "-"), String(t.signed ?? "-"),
		    list(s.map((x) => x.algorithm)),
		    list(s.map((x) => x.digestType))];
	    })]) + (stated.length === 0 ? "" :
	    "\nWhat registries say they accept for new keys\n\n" +
	    table([["TLD", "ALGORITHMS", "DIGEST TYPES"],
		...stated.flatMap((x) => x.tlds.map((tld) => [tld,
		    list(x.accepts.algorithms), list(x.accepts.digests)]))])) +
	    `\n${TERMS_LINE}`;
}

function statements(data: Data): string {
	return data.statements.map((s) => `${headed(s)[0]}\n\n` +
	    wrap(headed(s)[1]) + said(data, s).map(({ title, values }) =>
	    `\n${title}:\n` + [...values.algorithms, ...values.digests].map((v) =>
		`  ${kindOf(v)} ${v.value} ${v.name}\n`).join("")).join("") +
	    "\n" + wrap(`${KINDS[s.kind]} from ${s.by}: ${s.title}${whereSaid(s)}`) + `${s.url}\n\n` +
	    wrap(`\u201c${s.quotation}\u201d`) + (s.translation === undefined ? "" :
	    wrap(`Our translation: ${s.translation}`)) + "\n").join("");
}

// The domains that we watch, with a line for each time that each had a pair.
const spans = (data: Data): string => table([["DOMAIN", "ALG", "NAME", "DIGEST",
    "NAME", "FIRST", "LAST", "PROOF"], ...data.watched.flatMap((w) =>
    w.spans.map((s) => [w.domain, ...names(data, s), s.first, s.last,
	`${SITE}${watchedProof(w.domain, s)}.txt`]))]);

export function domains(data: Data): string {
	const { watched } = data;
	return `Domains we watch\n${SITE}${WATCHED_PATH}\n\n` +
	    (watched.length === 0 ? "There are none yet.\n" :
	    wrap("Each is looked up in the DNS every day.") + "\n" +
	    watched.map((w) => `${w.domain}${w.ours ? " (ours)" : ""}\n` +
		`  ${wayIn(w)}\n  ${w.lastLooked === null ? "Not looked up yet." :
		    `Looked up from ${w.firstLooked} to ${w.lastLooked}.`}\n` +
		(w.source === undefined ? "" : `  ${w.source}\n`)).join("") +
	    `\n${spans(data)}\n${wrap(WATCHED_TERMS)}`);
}

export function oneTld(data: Data, t: Tld, proofs: ProofRow[]): string {
	const proved = new Map(proofs.map((p) => [`${p.tld} ${key(p)}`, p]));
	const offer = offerOf(t);
	// Which zone each line is about, if it could be more than one.
	const summed = isSum(data);
	const zone = (name: string) => summed ? [name] : [];
	const watched = data.watched.filter((w) => w.spans.length > 0);
	return `${zoneName(t.tld)}\n${SITE}${zonePath(t.tld)}\n\n` +
	    wrap(state(data).join(" ")) + "\n" +
	    (watched.length === 0 ? "" : `Seen in domains that we watch\n\n${
		wrap(seenInWords(t.tld, watched.length))}\n${spans(data)}\n${
		wrap(WATCHED_TERMS)}\n`) +
	    statements(data) +
	    (noData(t) ? invitation(t.tld).map((p) => `${wrap(p)}\n`).join("") +
		`How to contribute: ${SITE}/contribute.txt\n${CONTACT}\n\n` : "") +
	    (offer === null ? "" : `${wrap(offerWords(offer))}${offer.offered}\n\n`) +
	    (data.zones.length < 2 ? "" : table([["ZONE", "LAST READ",
		"DELEGATIONS", "SIGNED"], ...data.zones.map((z) => [z.tld,
		z.lastRead ?? "never", String(z.delegations ?? "-"),
		String(z.signed ?? "-")])]) + "\n") +
	    (data.byZone.length === 0 ? (watched.length > 0 ? "" :
		"Nothing observed.\n") :
	    table([[...zone("ZONE"), "ALG", "NAME", "DIGEST", "NAME", "DELEGATIONS", "FIRST",
		"LAST", "PROOF", "PROPOSED"], ...data.byZone.map((s) => {
		const p = proved.get(`${s.tld} ${key(s)}`);
		return [...zone(s.tld), ...names(data, s), count(s.delegations), s.first, s.last,
		    p === undefined ? "-" :
		    new Date(p.lastAt).toISOString().slice(0, 10),
		    verdict(data, s)];
	    })])) + (data.byZone.length === 0 && watched.length > 0 ? "" :
	    `\nProofs: ${SITE}${proofPath(summed ? "ZONE" : t.tld, "ALG-DIGEST")}.txt\n`) +
	    TERMS_LINE;
}

export function oneValue(data: Data, v: Value): string {
	const mine = data.sightings.filter((s) => (v.which === "algorithms" ?
	    s.algorithm : s.digestType) === v.value);
	return `${kindOf(v)} ${v.value}, ${v.name}\n`.replace(/^./, (c) =>
	    c.toUpperCase()) + "\n" + wrap(`IANA: ${v.description}; ${levels(v)
	    .map(([what, level]) => `${what} ${level ?? "no level"}`)
	    .join(", ")}. ` + (v.deny.length === 0 ?
	    "The proposed rules would have registries accept it." :
	    `The proposed rules would have registries deny it: ${why([v])}.`)) + "\n" +
	    (mine.length === 0 ? "Not observed.\n" : table([["TLD", "ALG", "NAME",
		"DIGEST", "NAME", "FIRST", "LAST"], ...mine.map((s) =>
		[s.tld, ...names(data, s), s.first, s.last])])) +
	    (["accepts", "refuses"] as const).map((stand) => {
		const tlds = speakOf(data, v, stand);
		return tlds.length === 0 ? "" : "\n" + wrap(
		    `Registries that say they ${stand === "accepts" ?
			"accept it" : "no longer accept it for new keys"}: ${
			tlds.map((t) => t === "." ? "the root zone" : t)
			    .join(", ")}.`);
	    }).join("") + `\n${TERMS_LINE}`;
}

export function onePair(data: Data, p: Pair, proofs: Map<string, ProofRow>):
    string {
	const seen = whereSeen(data, p);
	const reverse = whereReverse(data, p);
	return `${pairName(data.registries.value("algorithms", p.algorithm),
	    data.registries.value("digests", p.digestType))}\n${SITE}${
	    pairPath(p)}\n\n` + wrap(`${seenWords(data, p)} The proposed rules ${ruling(data, p)}`) + "\n" +
	    (seen.length === 0 ? "" : table([["ZONE", "DELEGATIONS", "FIRST",
		"LAST", "PROOF"], ...seen.map((s) => {
		const proof = proofs.get(s.tld);
		if (s.watched)
			return [s.tld, "watched", s.first, s.last,
			    `${SITE}${watchedProofIn(data, p, s.tld)}.txt`];
		return [s.tld, count(s.delegations), s.first, s.last,
		    proof === undefined ? "-" :
		    `${SITE}${proofPath(s.tld, key(p))}.txt`];
	    })]) + "\n") +
	    (reverse.length === 0 ? "" : `Reverse zones\n\n${
		wrap(REVERSE_WORDS)}\n` + table([["ZONE", "RUN BY", "FIRST",
		"LAST", "PROOF"], ...reverse.map((s) => [s.tld, s.runBy, s.first,
		s.last, `${SITE}${watchedProofIn(data, p, s.tld)}.txt`])]) +
		"\n") + TERMS_LINE;
}

export function proof(data: Data, tld: string, p: Pair, first: Stored,
    latest: Stored, watched = false): string {
	const { registries } = data;
	const shown = (s: Stored, title: string) => `${title}: ${atTime(s.at)}\n` +
	    `From: ${fromWhom(s.server, s.zone)}\nVerdict: ${s.verdict}\n\n` +
	    `${s.records.join("\n")}\n\n`;
	return `${watched ? tld : zoneName(tld)}: ${pairName(registries.value("algorithms", p.algorithm),
	    registries.value("digests", p.digestType))}\n\n${
	    wrap(latest.notice)}\n${shown(latest, "Latest proof")}${
	    first.at === latest.at ? "" : shown(first, "First proof")
	    }Every answer: ${SITE}${
	    watched ? watchedProof(tld, p) : proofPath(tld, key(p))}/latest.json\n`;
}

export function contribute(): string {
	return "How to contribute\n\n" + CONTRIBUTE.map(({ title, parts }) =>
	    `${title}\n\n${parts.map((p) => typeof p === "string" ? wrap(unmarked(p)) :
		p.code.replace(/^/gm, "    ") + "\n").join("\n")}`)
	    .join("\n") + `\nWrite to us: ${CONTACT}\n`;
}

export function status(s: Status): string {
	return `Status\n\n${wrap(summary(s))}\n` + table([["ZONES", "EXPECTED",
	    "COLLECTED"], ...s.parts.map((p) => [partName(p), String(p.expected),
		String(p.collected)])]) + `\n${wrap(lastList(s))}` +
	    (s.problems.length === 0 ? "" : "\nNot working\n\n" +
	    table([["ZONE", "LAST WORKED", "WHAT WE KNOW"],
		...s.problems.map((p) => [problemName(p, (z) => z),
		    p.worked ?? "never", p.detail])]));
}

export function method(): string {
	return METHOD.map(([title, text]) => `${title}\n\n${wrap(text)}`)
	    .join("\n") + `\nThe proposed rules: ${DRAFT}\n`;
}

// JSON

const about = { source: SITE, licence: LICENCE,
    notObserved: "does not mean not supported" };

const valueJson = (v: Value) => ({ value: v.value, name: v.name,
    description: v.description,
    ...Object.fromEntries(levels(v).map(([w, l]) => [w, l])),
    proposed: v.deny.length === 0 ? "accept" : "deny", because: v.deny });

export const statusJson = (s: Status): unknown => ({ source: SITE,
    licence: LICENCE, ...s });

export function frontJson(data: Data): unknown {
	const { registries } = data;
	const seen = (which: Value["which"]) => {
		const values = new Set([...registries.accepted(which)
		    .map((v) => v.value), ...PRIVATE_USE, ...data.sightings.map((s) =>
			which === "algorithms" ? s.algorithm : s.digestType)]);
		return [...values].sort((a, b) => a - b)
		    .map((v) => valueJson(registries.value(which, v)));
	};
	return { ...about, asked: data.asked, tldsInRootZone: data.there,
	    tldsRead: readTlds(data),
	    iana: { algorithms: registries.algorithms.updated,
		digestTypes: registries.digests.updated },
	    algorithms: seen("algorithms"), digestTypes: seen("digests"),
	    pairs: [...tally(data.sightings).values()].map((p) => ({ ...p,
		proposed: registries.denies(p).length === 0 ? "accept" : "deny" })),
	    tlds: data.tlds.map((t) => ({ tld: t.tld, lastRead: t.lastRead,
		source: t.source, lastOffered: t.lastOffered,
		delegations: t.delegations,
		signed: t.signed })),
	    ...watchedPart(data), statements: data.statements };
}

const watchedJson = (w: Watched) => ({ domain: w.domain, zone: w.zone,
    runBy: w.runBy,
    how: w.how, ours: w.ours ?? false, source: w.source ?? null,
    notes: w.notes ?? null, credit: w.credit,
    firstLooked: w.firstLooked, lastLooked: w.lastLooked,
    pairs: w.spans.map((s) => ({ algorithm: s.algorithm,
	digestType: s.digestType, first: s.first, last: s.last,
	proof: { latest: new Date(s.provedAt).toISOString(), verdict: s.verdict,
	    url: `${SITE}${watchedProof(w.domain, s)}/latest.json` } })) });

// With its own terms, since the licence of the rest is not for names.
const watchedPart = (data: Data) => data.watched.length === 0 ? {} :
    { watched: { terms: WATCHED_TERMS,
	domains: data.watched.map(watchedJson) } };

export const domainsJson = (data: Data): unknown => ({ source: SITE,
    terms: WATCHED_TERMS, domains: data.watched.map(watchedJson) });

const watchedUrl = (path: string | undefined) => path === undefined ? null :
    { url: `${SITE}${path}/latest.json` };
const proofJson = (p: ProofRow | undefined) =>
    p === undefined ? null : { first: new Date(p.firstAt).toISOString(),
	latest: new Date(p.lastAt).toISOString(), verdict: p.lastVerdict,
	url: `${SITE}${proofPath(p.tld, key(p))}/latest.json` };

export function oneTldJson(data: Data, t: Tld, proofs: ProofRow[]): unknown {
	const summed = isSum(data);
	return { ...about, ...t, offer: offerOf(t), statements: data.statements,
	    ...watchedPart(data),
	    ...(data.zones.length < 2 ? {} : { zones: data.zones.map((z) => ({
		zone: z.tld, source: z.source, lastRead: z.lastRead,
		delegations: z.delegations, signed: z.signed,
		...(!summed ? {} : { pairs: data.byZone.filter((s) =>
		    s.tld === z.tld).map(({ tld: _, ...rest }) => rest) }) })) }),
	    pairs: data.sightings.map((s) => {
		const { tld: _, ...rest } = s;
		const p = proofIn(data, proofs, s);
		return { ...rest,
		    proposed: data.registries.denies(s).length === 0 ? "accept" :
			"deny",
		    proof: s.watched ? watchedUrl(watchedProofIn(data, s)) :
			proofJson(p) };
	}) };
}

export function onePairJson(data: Data, p: Pair,
    proofs: Map<string, ProofRow>): unknown {
	return { ...about, algorithm: valueJson(data.registries.value(
	    "algorithms", p.algorithm)), digestType: valueJson(
	    data.registries.value("digests", p.digestType)),
	    proposed: data.registries.denies(p).length === 0 ? "accept" : "deny",
	    seen: whereSeen(data, p).map((s) => ({ tld: s.tld, first: s.first,
		last: s.last, delegations: s.delegations,
		...(s.watched ? { watched: true } : {}),
		proof: s.watched ? watchedUrl(watchedProofIn(data, p, s.tld)) :
		    proofJson(proofs.get(s.tld)) })),
	    seenInReverseZones: whereReverse(data, p).map((s) => ({
		zone: s.tld, runBy: s.runBy, first: s.first, last: s.last,
		domains: s.delegations,
		proof: watchedUrl(watchedProofIn(data, p, s.tld)) })) };
}

export function oneValueJson(data: Data, v: Value): unknown {
	return { ...about, ...valueJson(v),
	    registriesSayAccepted: speakOf(data, v, "accepts"),
	    registriesSayNoLonger: speakOf(data, v, "refuses"), seen: data.sightings.filter((s) =>
	    (v.which === "algorithms" ? s.algorithm : s.digestType) ===
	    v.value) };
}
